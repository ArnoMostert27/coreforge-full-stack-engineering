// src/context/NotificationContext.jsx
// One live notification hub for the whole app. It stays mounted while you
// move between pages, so nothing is missed. It drives:
//   • the bell badge (activity: tasks, kanban, comms, meetings, calendar, ideas…)
//   • the Chat badge + per-chat unread counts (direct messages and groups)
//   • pop-up toasts for anything new, with a short description
//   • a short chime (can be muted) and the browser tab title, e.g. "(3) CoreForge"
//   • optional desktop alerts when the CoreForge tab is in the background
//
// Dec 2026: chat is direct messages + admin-run groups (services/chatService).
// "Read" is stored on each chat (readAt), so badges match across devices.

import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { useAuth } from "./AuthContext";
import {
  subscribeActivity,
  markActivityRead,
  markAllActivityRead,
} from "../services/activityService";
import { subscribeMyChats, subscribeMessages, lastReadMillis } from "../services/chatService";
import { emailKey } from "../utils/people";

const NotificationContext = createContext(null);

const CHAT_WINDOW = 30; // latest messages per chat used for unread counts
const TOAST_MS = 9000;
const MAX_TOASTS = 4;
const BASE_TITLE = "CoreForge";

function readPref(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}

function writePref(key, on) {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    /* storage unavailable */
  }
}

// Short two-note chime, generated (no audio file needed).
function playChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.12;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
    setTimeout(() => ctx.close(), 800);
  } catch {
    /* audio blocked until the user has clicked something — ignore */
  }
}

function desktopSupported() {
  return typeof window !== "undefined" && "Notification" in window;
}

// Is the person currently looking at this chat?
function viewingChat(chatId) {
  if (document.hidden) return false;
  const { pathname, search } = window.location;
  if (pathname !== "/chat") return false;
  return new URLSearchParams(search).get("c") === chatId;
}

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const me = emailKey(user?.email);

  const [activity, setActivity] = useState([]);
  const [activityError, setActivityError] = useState("");
  const [activityLoaded, setActivityLoaded] = useState(false);
  const [chats, setChats] = useState([]);
  const [chatFeeds, setChatFeeds] = useState({}); // chatId -> latest messages
  const [toasts, setToasts] = useState([]);
  const [soundOn, setSoundOnState] = useState(() => readPref("cf-notify-sound", true));
  const [desktopPerm, setDesktopPerm] = useState(() => (desktopSupported() ? Notification.permission : "unsupported"));

  const knownActivity = useRef(null); // Set of ids seen so far (null until baseline)
  const knownMessages = useRef({}); // chatId -> Set of message ids (baseline per chat)
  const soundRef = useRef(soundOn);
  const chatsRef = useRef([]);
  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);
  useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);

  // ---- toasts ----
  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushAlert = useCallback(
    (toast) => {
      setToasts((prev) => [toast, ...prev.filter((t) => t.id !== toast.id)].slice(0, MAX_TOASTS));
      setTimeout(() => dismissToast(toast.id), TOAST_MS);
      if (soundRef.current) playChime();
      if (document.hidden && desktopSupported() && Notification.permission === "granted") {
        // Installed app / Android: notifications must go through the service worker.
        const viaWorker = navigator.serviceWorker?.controller
          ? navigator.serviceWorker.ready.then((reg) => reg.showNotification(toast.title, { body: toast.body, tag: toast.id, icon: "/icon-192.png", badge: "/icon-192.png", data: { link: toast.link } }))
          : Promise.reject(new Error("no service worker"));
        viaWorker.catch(() => {
          try {
            const n = new Notification(toast.title, { body: toast.body, tag: toast.id, icon: "/icon-192.png" });
            n.onclick = () => {
              window.focus();
              window.location.assign(toast.link);
            };
          } catch {
            /* some browsers block constructor-based notifications */
          }
        });
      }
    },
    [dismissToast]
  );

  // ---- activity feed ----
  useEffect(() => {
    if (!me) return undefined;
    knownActivity.current = null;
    const unsub = subscribeActivity(
      me,
      (items) => {
        setActivity(items);
        setActivityLoaded(true);
        setActivityError("");
        if (knownActivity.current === null) {
          knownActivity.current = new Set(items.map((n) => n.id));
          return;
        }
        items.forEach((n) => {
          if (knownActivity.current.has(n.id)) return;
          knownActivity.current.add(n.id);
          // Chat messages get their own WhatsApp-style alert below.
          if (n.mine || n.read || n.type === "chat") return;
          pushAlert({
            id: "a-" + n.id,
            kind: n.type,
            who: n.actorName,
            title: n.title,
            body: n.description,
            link: n.link || "/notifications",
            activityId: n.id,
          });
        });
      },
      () => {
        setActivityLoaded(true);
        setActivityError("Could not load activity. Check the Firestore rules for the activity collection.");
      }
    );
    return unsub;
  }, [me, pushAlert]);

  // ---- chat: my chats ----
  useEffect(() => {
    if (!me) return undefined;
    knownMessages.current = {};
    return subscribeMyChats(me, setChats, () => setChats([]));
  }, [me]);

  // ---- chat: latest messages per chat ----
  const chatKey = chats.map((c) => c.id).join(",");
  useEffect(() => {
    if (!me || !chatKey) return undefined;
    const ids = chatKey.split(",");
    const unsubs = ids.map((chatId) =>
      subscribeMessages(
        chatId,
        (list) => {
          const recent = list.slice(-CHAT_WINDOW);
          setChatFeeds((prev) => ({ ...prev, [chatId]: recent }));

          const known = knownMessages.current[chatId];
          if (!known) {
            knownMessages.current[chatId] = new Set(recent.map((m) => m.id));
            return;
          }
          recent.forEach((m) => {
            if (known.has(m.id)) return;
            known.add(m.id);
            if (m.authorEmail === me || viewingChat(chatId)) return;
            const chat = chatsRef.current.find((c) => c.id === chatId);
            const isGroup = chat?.type === "group";
            pushAlert({
              id: "m-" + m.id,
              kind: "chat",
              who: m.authorName,
              title: isGroup ? m.authorName + " in " + (chat?.name || "a group") : m.authorName,
              body: m.text,
              link: "/chat?c=" + chatId,
            });
          });
        },
        () => {},
        CHAT_WINDOW
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [me, chatKey, pushAlert]);

  // ---- counts ----
  const unreadActivity = activity.filter((n) => !n.read).length;

  const chatUnreadByChannel = {};
  chats.forEach((chat) => {
    const since = lastReadMillis(chat, me);
    const list = chatFeeds[chat.id] || [];
    chatUnreadByChannel[chat.id] = list.filter(
      (m) => m.authorEmail !== me && !m.pending && m.date && m.date.getTime() > since
    ).length;
  });
  const chatUnread = Object.values(chatUnreadByChannel).reduce((a, b) => a + b, 0);
  const total = unreadActivity + chatUnread;

  // Browser tab title, e.g. "(3) CoreForge".
  useEffect(() => {
    document.title = total > 0 ? `(${total > 99 ? "99+" : total}) ${BASE_TITLE}` : BASE_TITLE;
  }, [total]);

  // ---- actions ----
  const markRead = useCallback((id) => markActivityRead(id, me), [me]);
  const markAllRead = useCallback(
    () => markAllActivityRead(activity.filter((n) => !n.read).map((n) => n.id), me),
    [activity, me]
  );

  const setSoundOn = useCallback((on) => {
    writePref("cf-notify-sound", on);
    setSoundOnState(on);
    if (on) playChime();
  }, []);

  const enableDesktop = useCallback(async () => {
    if (!desktopSupported()) return;
    const result = await Notification.requestPermission();
    setDesktopPerm(result);
  }, []);

  const value = {
    activity,
    activityError,
    activityLoaded,
    unreadActivity,
    chats,
    chatUnread,
    chatUnreadByChannel,
    total,
    toasts,
    dismissToast,
    markRead,
    markAllRead,
    soundOn,
    setSoundOn,
    desktopPerm,
    enableDesktop,
  };

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useNotifications() {
  return useContext(NotificationContext);
}
