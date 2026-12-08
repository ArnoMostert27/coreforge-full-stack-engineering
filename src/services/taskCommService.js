// src/services/taskCommService.js
// Ticket-style communication log per task (collection "taskComms").
// Entries are append-only: no edits. Author or admin may delete an entry.
//
// Shape: { taskId, taskTitle, kind, message, authorEmail, authorName, createdAt }
// kind: update | question | blocker | resolution | system

import {
  collection,
  doc,
  addDoc,
  getDocs,
  deleteDoc,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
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

// All comms, for per-task counts on the Tasks list.
export async function countCommsByTask() {
  const snap = await getDocs(commsRef);
  const counts = {};
  snap.docs.forEach((d) => {
    const { taskId, kind } = d.data();
    if (!taskId || kind === "system") return;
    counts[taskId] = (counts[taskId] || 0) + 1;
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
