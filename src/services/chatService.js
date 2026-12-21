// src/services/chatService.js
// In-house chat (Dec 2026 redesign): direct messages + admin-run group chats.
//
// chats/{chatId}
//   type          "direct" | "group"
//   members       [lower-cased emails]  — only members can read the chat
//   name, description            (groups only)
//   archived      groups only; hidden from everyone, messages kept
//   createdByEmail, createdAt
//   lastMessageAt, lastMessageText (preview), lastMessageAuthorEmail, lastMessageAuthorName
//   readAt        { <readKey(email)>: Timestamp }  — when each member last read it
//
// chats/{chatId}/messages/{messageId}
//   { text, authorEmail, authorName, createdAt }
//
// Direct chats use a fixed id ("dm_" + both emails, sorted), so two people
// always share exactly one conversation.
//
// Privacy (enforced in firestore.rules): only members read a chat and its
// messages. Admins can't read direct messages. Admins see every group's
// details (to manage members) but read its messages only if they're a member.
//
// The old team channels (chatChannels) are no longer shown. Their messages
// stay in Firestore untouched.

import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  query,
  where,
  orderBy,
  limitToLast,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase";
import { emailKey } from "../utils/people";

const chatsRef = collection(db, "chats");
const MESSAGE_WINDOW = 150;
export const MAX_MESSAGE_LENGTH = 4000;

// Firestore field paths split on dots, so emails are stored with dots swapped.
export function readKey(email) {
  return emailKey(email).replace(/\./g, ",");
}

export function directChatId(a, b) {
  return "dm_" + [emailKey(a), emailKey(b)].sort().join("_");
}

function millis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  return 0;
}

function mapChat(d) {
  const data = d.data({ serverTimestamps: "estimate" });
  return { id: d.id, ...data, lastMillis: millis(data.lastMessageAt) || millis(data.createdAt) };
}

export function lastReadMillis(chat, email) {
  return millis(chat?.readAt?.[readKey(email)]);
}

// ---------------- Chat lists ----------------

// Every chat I'm a member of (archived groups left out), newest activity first.
export function subscribeMyChats(email, cb, onError) {
  const q = query(chatsRef, where("members", "array-contains", emailKey(email)));
  return onSnapshot(
    q,
    (snap) => {
      cb(
        snap.docs
          .map(mapChat)
          .filter((c) => !c.archived)
          .sort((a, b) => b.lastMillis - a.lastMillis)
      );
    },
    (err) => {
      console.error("Chats feed failed:", err);
      if (onError) onError(err);
    }
  );
}

// Admins: every group, including ones they're not in (to manage members).
export function subscribeAllGroups(cb, onError) {
  const q = query(chatsRef, where("type", "==", "group"));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map(mapChat).sort((a, b) => String(a.name).localeCompare(String(b.name)))),
    (err) => {
      console.error("Groups feed failed:", err);
      if (onError) onError(err);
    }
  );
}

// ---------------- Messages ----------------

export function subscribeMessages(chatId, cb, onError, windowSize = MESSAGE_WINDOW) {
  const q = query(collection(db, "chats", chatId, "messages"), orderBy("createdAt"), limitToLast(windowSize));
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

export async function sendMessage(chatId, text, actor) {
  const clean = String(text || "").trim().slice(0, MAX_MESSAGE_LENGTH);
  if (!clean) return;
  const me = emailKey(actor?.email);
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "chats", chatId, "messages")), {
    text: clean,
    authorEmail: me,
    authorName: actor?.name || "Someone",
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, "chats", chatId), {
    lastMessageAt: serverTimestamp(),
    lastMessageText: clean.slice(0, 120),
    lastMessageAuthorEmail: me,
    lastMessageAuthorName: actor?.name || "Someone",
    ["readAt." + readKey(me)]: serverTimestamp(),
  });
  await batch.commit();
}

export async function deleteMessage(chatId, messageId) {
  await deleteDoc(doc(db, "chats", chatId, "messages", messageId));
}

export async function markChatRead(chatId, email) {
  await updateDoc(doc(db, "chats", chatId), { ["readAt." + readKey(email)]: serverTimestamp() });
}

// ---------------- Direct chats ----------------

// Opens the one direct chat between two people, creating it the first time.
export async function getOrCreateDirectChat(myEmail, otherEmail) {
  const me = emailKey(myEmail);
  const other = emailKey(otherEmail);
  if (!me || !other || me === other) throw new Error("Pick someone else to chat with.");
  const id = directChatId(me, other);
  const ref = doc(db, "chats", id);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, {
      type: "direct",
      members: [me, other].sort(),
      createdByEmail: me,
      createdAt: serverTimestamp(),
      lastMessageAt: null,
      lastMessageText: "",
      lastMessageAuthorEmail: null,
      lastMessageAuthorName: null,
      readAt: {},
    });
  }
  return id;
}

// ---------------- Groups (admins only — enforced in the rules) ----------------

function cleanMembers(list) {
  return Array.from(new Set((list || []).map(emailKey).filter(Boolean))).sort();
}

export async function createGroup({ name, description, members }, actor) {
  const title = String(name || "").trim();
  if (!title) throw new Error("Group name is required.");
  const list = cleanMembers(members);
  if (list.length < 2) throw new Error("A group needs at least two members.");
  const ref = await addDoc(chatsRef, {
    type: "group",
    name: title.slice(0, 60),
    description: String(description || "").trim().slice(0, 200),
    members: list,
    archived: false,
    createdByEmail: emailKey(actor?.email),
    createdAt: serverTimestamp(),
    lastMessageAt: null,
    lastMessageText: "",
    lastMessageAuthorEmail: null,
    lastMessageAuthorName: null,
    readAt: {},
  });
  return ref.id;
}

export async function updateGroup(chatId, { name, description, members }) {
  const title = String(name || "").trim();
  if (!title) throw new Error("Group name is required.");
  const list = cleanMembers(members);
  if (list.length < 2) throw new Error("A group needs at least two members.");
  await updateDoc(doc(db, "chats", chatId), {
    name: title.slice(0, 60),
    description: String(description || "").trim().slice(0, 200),
    members: list,
  });
}

export async function archiveGroup(chatId) {
  await updateDoc(doc(db, "chats", chatId), { archived: true });
}
