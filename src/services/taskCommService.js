// src/services/taskCommService.js
// Ticket-style communication log per task (collection "taskComms").
// Entries are append-only: no edits. Author or admin may delete an entry.
//
// Shape: { taskId, taskTitle, kind, message, authorEmail, authorName, createdAt }
// kind: update | question | blocker | resolution | system
//
// Dec 2026 — read tracking: each person has taskCommReads/{uid}
//   { since: Timestamp, reads: { <taskId>: Timestamp } }
// A comm is "new" for you if someone else posted it after you last opened that
// task's thread (and after "since", when read tracking started for you, so
// older comms don't all show as new). Opening a thread marks it read; nothing
// has to be deleted to clear it.

import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "../firebase";
import { emailKey } from "../utils/people";

const commsRef = collection(db, "taskComms");

export const COMM_KINDS = [
  { value: "update", label: "Update" },
  { value: "question", label: "Question" },
  { value: "blocker", label: "Blocker" },
  { value: "resolution", label: "Resolution" },
];

function byOldest(a, b) {
  const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
  const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
  return ta - tb;
}

export async function listTaskComms(taskId) {
  const snap = await getDocs(query(commsRef, where("taskId", "==", taskId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byOldest);
}

function millis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  return 0;
}

// ---------------- Read tracking ----------------

function readsDoc() {
  const uid = auth.currentUser?.uid;
  return uid ? doc(db, "taskCommReads", uid) : null;
}

// { since: ms, reads: { taskId: ms } }. Creates the record on first use.
export async function getMyCommReads() {
  const ref = readsDoc();
  if (!ref) return { since: Date.now(), reads: {} };
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, { since: serverTimestamp(), reads: {} });
    return { since: Date.now(), reads: {} };
  }
  const data = snap.data();
  const reads = {};
  Object.entries(data.reads || {}).forEach(([taskId, ts]) => {
    reads[taskId] = millis(ts);
  });
  return { since: millis(data.since), reads };
}

function announceRead() {
  try {
    window.dispatchEvent(new Event("cf-comms-read"));
  } catch {
    /* no window */
  }
}

export async function markThreadRead(taskId) {
  const ref = readsDoc();
  if (!ref || !taskId) return;
  await setDoc(ref, { reads: { [taskId]: serverTimestamp() } }, { merge: true });
  announceRead();
}

export async function markAllThreadsRead(taskIds) {
  const ref = readsDoc();
  if (!ref || !taskIds || taskIds.length === 0) return;
  const reads = {};
  taskIds.forEach((id) => {
    reads[id] = serverTimestamp();
  });
  await setDoc(ref, { reads }, { merge: true });
  announceRead();
}

// Is this comm new for me?
export function isUnreadComm(c, me, readState) {
  if (!c || c.kind === "system" || c.authorEmail === me) return false;
  const seen = Math.max(readState?.since || 0, readState?.reads?.[c.taskId] || 0);
  return millis(c.createdAt) > seen;
}

// Per-task counts for the Tasks list and Kanban: { taskId: { total, unread } }.
export async function countCommsByTask(me, readState) {
  const snap = await getDocs(commsRef);
  const counts = {};
  snap.docs.forEach((d) => {
    const c = d.data();
    if (!c.taskId || c.kind === "system") return;
    const entry = (counts[c.taskId] = counts[c.taskId] || { total: 0, unread: 0 });
    entry.total += 1;
    if (readState && isUnreadComm(c, emailKey(me), readState)) entry.unread += 1;
  });
  return counts;
}

export async function addTaskComm(task, { kind, message }, actor) {
  const ref = await addDoc(commsRef, {
    taskId: task.id,
    taskTitle: task.title || "",
    kind: kind || "update",
    message: String(message || "").trim(),
    authorEmail: emailKey(actor?.email),
    authorName: actor?.name || "Someone",
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

// Automatic log line when a task changes status (Tasks edit or Kanban move).
export async function logStatusChange(task, fromLabel, toLabel, actor) {
  try {
    await addDoc(commsRef, {
      taskId: task.id,
      taskTitle: task.title || "",
      kind: "system",
      message: `Status changed: ${fromLabel} → ${toLabel}`,
      authorEmail: emailKey(actor?.email),
      authorName: actor?.name || "Someone",
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.error("Status log failed:", err);
  }
}

export async function deleteTaskComm(id) {
  await deleteDoc(doc(db, "taskComms", id));
}

// "blocked" if a blocker was raised after the last resolution, else "open"/"clear".
export function threadState(comms) {
  let state = "clear";
  comms.forEach((c) => {
    if (c.kind === "blocker") state = "blocked";
    if (c.kind === "resolution") state = "clear";
  });
  return state;
}

// Remove a task's whole thread (called when the task itself is deleted).
export async function deleteCommsForTask(taskId) {
  const snap = await getDocs(query(commsRef, where("taskId", "==", taskId)));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
}

// Every comm entry (used by the Daily Briefing to find new activity and blockers).
export async function listAllComms() {
  const snap = await getDocs(commsRef);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byOldest);
}
