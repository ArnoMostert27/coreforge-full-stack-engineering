// src/services/chatService.js
// In-house team chat. Channels only — no direct/personal messages.
//
// chatChannels/{channelId}
//   { name, description, archived, createdByEmail, createdAt,
//     lastMessageAt, lastMessageAuthorEmail }
// chatChannels/{channelId}/messages/{messageId}
//   { text, authorEmail, authorName, mentions: [emails], mentionsAll, createdAt }
//
// Messages live in a subcollection so "latest 300, ordered by time" needs only
// Firestore's automatic single-field index (no composite index to deploy).

import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limitToLast,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase";
import { emailKey } from "../utils/people";

const channelsRef = collection(db, "chatChannels");
const MESSAGE_WINDOW = 150;

export const DEFAULT_CHANNELS = [
  { name: "general", description: "Company-wide conversation" },
  { name: "coreforge", description: "The CoreForge platform itself" },
  { name: "medicomfort", description: "MediComfort client project" },
  { name: "ai-training-platform", description: "AI training platform project" },
  { name: "react-softball-management-app", description: "Softball management app" },
  { name: "siteflow-construction-project", description: "SiteFlow construction project" },
  { name: "pcep-python-exam", description: "PCEP Python exam prep" },
  { name: "possible-jobs", description: "Leads and possible jobs" },
  { name: "inhouse-projects-adult-os", description: "In-house projects" },
  { name: "random-general-chat", description: "Off-topic and banter" },
];

export function slugChannel(name) {
  return String(name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40);
}

function toMillis(ts) {
  return ts?.toMillis ? ts.toMillis() : 0;
}

export function subscribeChannels(cb, onError) {
  const q = query(channelsRef, orderBy("name"));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data({ serverTimestamps: "estimate" });
          return { id: d.id, ...data, lastMillis: toMillis(data.lastMessageAt) };
        })
        .filter((c) => !c.archived);
      cb(list);
    },
    (err) => {
      console.error("Channels feed failed:", err);
      if (onError) onError(err);
    }
  );
}

// windowSize: how many recent messages to keep live. The chat page uses the
// full window; background unread counting only needs a few (saves Firestore reads).
export function subscribeMessages(channelId, cb, onError, windowSize = MESSAGE_WINDOW) {
  const q = query(
    collection(db, "chatChannels", channelId, "messages"),
    orderBy("createdAt"),
    limitToLast(windowSize)
  );
  return onSnapshot(
    q,
    (snap) => {
      cb(
        snap.docs.map((d) => {
          const data = d.data({ serverTimestamps: "estimate" });
          return {
            id: d.id,
            ...data,
            date: data.createdAt?.toDate ? data.createdAt.toDate() : new Date(),
            pending: d.metadata.hasPendingWrites,
          };
        })
      );
    },
    (err) => {
      console.error("Messages feed failed:", err);
      if (onError) onError(err);
    }
  );
}

export async function createChannel({ name, description }, actor) {
  const slug = slugChannel(name);
  if (!slug) throw new Error("Channel name is required.");
  const ref = await addDoc(channelsRef, {
    name: slug,
    description: String(description || "").trim(),
    archived: false,
    createdByEmail: emailKey(actor?.email),
    createdAt: serverTimestamp(),
    lastMessageAt: null,
    lastMessageAuthorEmail: null,
  });
  return ref.id;
}

export async function seedDefaultChannels(actor, existingNames = []) {
  const batch = writeBatch(db);
  DEFAULT_CHANNELS.filter((c) => !existingNames.includes(c.name)).forEach((c) => {
    batch.set(doc(channelsRef), {
      name: c.name,
      description: c.description,
      archived: false,
      createdByEmail: emailKey(actor?.email),
      createdAt: serverTimestamp(),
      lastMessageAt: null,
      lastMessageAuthorEmail: null,
    });
  });
  await batch.commit();
}

export async function archiveChannel(channelId) {
  await updateDoc(doc(db, "chatChannels", channelId), { archived: true });
}

export async function sendMessage(channelId, { text, mentions, mentionsAll }, actor) {
  const clean = String(text || "").trim();
  if (!clean) return;
  await addDoc(collection(db, "chatChannels", channelId, "messages"), {
    text: clean,
    authorEmail: emailKey(actor?.email),
    authorName: actor?.name || "Someone",
    mentions: mentions || [],
    mentionsAll: Boolean(mentionsAll),
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(db, "chatChannels", channelId), {
    lastMessageAt: serverTimestamp(),
    lastMessageAuthorEmail: emailKey(actor?.email),
  });
}

export async function deleteMessage(channelId, messageId) {
  await deleteDoc(doc(db, "chatChannels", channelId, "messages", messageId));
}

// ---- @mentions ----

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Find which directory members are @mentioned in a message.
export function parseMentions(text, directory) {
  const lower = String(text || "").toLowerCase();
  const mentionsAll = /(^|\s)@everyone\b/.test(lower);
  const mentions = (directory || [])
    .filter((p) => {
      const re = new RegExp("(^|\\s)@" + escapeRegex(p.name.toLowerCase()) + "(?![\\w])");
      return re.test(lower);
    })
    .map((p) => p.email);
  return { mentions, mentionsAll };
}

// Split text into [{ text, mention: null | "everyone" | email }] for rendering.
export function splitMentions(text, directory) {
  const names = (directory || [])
    .map((p) => p.name)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegex);
  const pattern = ["everyone", ...names].join("|");
  const re = new RegExp("@(" + pattern + ")(?![\\w])", "gi");

  const parts = [];
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), mention: null });
    const raw = m[1].toLowerCase();
    const person = (directory || []).find((p) => p.name.toLowerCase() === raw);
    parts.push({ text: m[0], mention: raw === "everyone" ? "everyone" : person ? person.email : null });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), mention: null });
  return parts;
}

// ---- unread tracking (per browser) ----

function seenKey(email) {
  return "cf-chat-seen-" + emailKey(email);
}

export function loadSeen(email) {
  try {
    return JSON.parse(localStorage.getItem(seenKey(email)) || "{}");
  } catch {
    return {};
  }
}

export function markSeen(email, channelId, millis) {
  try {
    const seen = loadSeen(email);
    seen[channelId] = Math.max(seen[channelId] || 0, millis || Date.now());
    localStorage.setItem(seenKey(email), JSON.stringify(seen));
    window.dispatchEvent(new Event("cf-chat-seen"));
    return seen;
  } catch {
    return {};
  }
}
