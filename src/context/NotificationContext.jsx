// src/context/NotificationContext.jsx
// One live notification hub for the whole app. It stays mounted while you
// move between pages, so nothing is missed. It drives:
//   • the bell badge (activity: tasks, kanban, comms, meetings, calendar, ideas…)
//   • the Chat badge + per-channel unread counts (every chat message, WhatsApp-style)
//   • pop-up toasts for anything new, with a short description
//   • a short chime (can be muted) and the browser tab title, e.g. "(3) CoreForge"
//   • optional desktop alerts when the CoreForge tab is in the background

import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { useAuth } from "./AuthContext";
import {
  subscribeActivity,
  markActivityRead,
  markAllActivityRead,
} from "../services/activityService";
import { subscribeChannels, subscribeMessages, loadSeen } from "../services/chatService";
import { emailKey } from "../utils/people";

const NotificationContext = createContext(null);

const CHAT_WINDOW = 30; // latest messages per channel used for unread counts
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

// Is the person currently looking at this chat channel?
function viewingChannel(channelId) {
  if (document.hidden) return false;
  const { pathname, search } = window.location;
  if (pathname !== "/chat") return false;
  const open = new URLSearchParams(search).get("c");
  return open === channelId || (!open && channelId === "__default__");
}

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const me = emailKey(user?.email);

  const [activity, setActivity] = useState([]);
  const [activityError, setActivityError] = useState("");
  const [activityLoaded, setActivityLoaded] = useState(false);
  const [channels, setChannels] = useState([]);
  const [chatFeeds, setChatFeeds] = useState({}); // channelId -> latest messages
  const [seen, setSeen] = useState({});
  const [toasts, setToasts] = useState([]);
  const [soundOn, setSoundOnState] = useState(() => readPref("cf-notify-sound", true));
  const [desktopPerm, setDesktopPerm] = useState(() => (desktopSupported() ? Notification.permission : "unsupported"));

  const knownActivity = useRef(null); // Set of ids seen so far (null until baseline)
  const knownMessages = useRef({}); // channelId -> Set of message ids (baseline per channel)
  const soundRef = useRef(soundOn);
  const channelsRef = useRef([]);
  useEffect(() => {
    soundRef.current = soundOn;
  }, [soundOn]);
  useEffect(() => {
    channelsRef.current = channels;
  }, [channels]);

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

  // ---- chat: channels ----
  useEffect(() => {
    if (!me) return undefined;
    knownMessages.current = {};
    const refresh = () => setSeen(loadSeen(me));
    refresh();
    window.addEventListener("cf-chat-seen", refresh);
    window.addEventListener("storage", refresh);
    const unsub = subscribeChannels(setChannels, () => setChannels([]));
    return () => {
      unsub();
      window.removeEventListener("cf-chat-seen", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [me]);

  // ---- chat: latest messages per channel ----
  const channelKey = channels.map((c) => c.id).join(",");
  useEffect(() => {
    if (!me || !channelKey) return undefined;
    const ids = channelKey.split(",");
    const generalId = channelsRef.current.find((c) => c.name === "general")?.id || ids[0];
    const unsubs = ids.map((channelId) =>
      subscribeMessages(
        channelId,
        (list) => {
          const recent = list.slice(-CHAT_WINDOW);
          setChatFeeds((prev) => ({ ...prev, [channelId]: recent }));

          const known = knownMessages.current[channelId];
          if (!known) {
            knownMessages.current[channelId] = new Set(recent.map((m) => m.id));
            return;
          }
          recent.forEach((m) => {
            if (known.has(m.id)) return;
            known.add(m.id);
            if (m.authorEmail === me) return;
            const isOpen = viewingChannel(channelId) || (channelId === generalId && viewingChannel("__default__"));
            if (isOpen) return;
            const channel = channelsRef.current.find((c) => c.id === channelId);
            const mentioned = m.mentionsAll || (m.mentions || []).includes(me);
            pushAlert({
              id: "m-" + m.id,
              kind: "chat",
              who: m.authorName,
              title: (mentioned ? "@ " : "") + m.authorName + " in #" + (channel?.name || "chat"),
              body: m.text,
              link: "/chat?c=" + channelId,
              mention: mentioned,
            });
          });
        },
        () => {},
        CHAT_WINDOW
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [me, channelKey, pushAlert]);

  // ---- counts ----
  const unreadActivity = activity.filter((n) => !n.read).length;

  const chatUnreadByChannel = {};
  Object.entries(chatFeeds).forEach(([channelId, list]) => {
    const since = seen[channelId] || 0;
    chatUnreadByChannel[channelId] = list.filter(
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
