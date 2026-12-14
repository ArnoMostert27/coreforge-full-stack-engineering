// src/services/taskService.js
// Firestore operations for the Tasks module.
// Due dates are stored as Firestore Timestamps (via the dates utility).
// Recurring tasks regenerate a new record only when completed.
//
// Done-task retention: when a task moves to "done" it gets a completedAt
// timestamp. 30 days later it is deleted for good (task + its Comms thread).
// There is no server (no Cloud Functions), so the clean-up runs in the browser
// of a signed-in admin, at most once a day (see runDailyDoneTaskCleanup).
//
// Assignment (Dec 2026): a task can have several assignees.
// assigneeIds / assigneeNames are the source of truth (users/{id} doc ids and
// matching names). assigneeId / assigneeName hold the FIRST assignee for older
// code and older tasks. Read assignees through utils/taskPeople.js.

import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { inputValueToTimestamp, nextRecurrence } from "../utils/dates";
import { deleteCommsForTask } from "./taskCommService";
import { auditLog } from "./auditService";
import { clearReadCache } from "../utils/readCache";
import { assigneeFields, taskAssigneeIds, taskAssigneeNames } from "../utils/taskPeople";

// Form data → assignee fields. Accepts the new lists or the old single fields.
function assigneesFrom(data) {
  if (Array.isArray(data.assigneeIds)) return assigneeFields(data.assigneeIds, data.assigneeNames);
  return assigneeFields(data.assigneeId ? [data.assigneeId] : [], data.assigneeName ? [data.assigneeName] : []);
}

const tasksRef = collection(db, "tasks");

export const DONE_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function toMillis(v) {
  if (!v) return null;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return null;
}

// Days until a done task is deleted (0 = due today). null if not done.
// A task moved to done a moment ago (timestamp not back from the server yet)
// counts as the full 30 days.
export function doneDaysLeft(task) {
  if (!task || task.status !== "done") return null;
  const at = toMillis(task.completedAt);
  if (at === null) return DONE_RETENTION_DAYS;
  const left = Math.ceil((at + DONE_RETENTION_DAYS * DAY_MS - Date.now()) / DAY_MS);
  return Math.max(0, left);
}

// dueDate arrives as an <input type="date"> string; convert to Timestamp.
export async function createTask(data, createdBy) {
  const { title, description, projectId, status, priority, dueDate, recurrence } = data;
  const docRef = await addDoc(tasksRef, {
    title: title.trim(),
    description: description.trim(),
    projectId: projectId || null,
    status: status || "todo",
    priority: priority || "medium",
    dueDate: inputValueToTimestamp(dueDate),
    recurrence: recurrence || "none",
    ...assigneesFrom(data),
    createdBy: createdBy || null,
    createdAt: serverTimestamp(),
    completedAt: status === "done" ? serverTimestamp() : null,
  });

  return docRef.id;
}

export async function listTasks() {
  const q = query(tasksRef, orderBy("createdAt", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Regular edit — never regenerates a recurring task.
export async function updateTask(id, data) {
  const { title, description, projectId, status, priority, dueDate, recurrence } = data;
  const ref = doc(db, "tasks", id);

  // Start the 30-day clock only when the task first becomes done; keep it if
  // it was already done; clear it if the task is moved out of done.
  let completedAt = null;
  if (status === "done") {
    const current = await getDoc(ref);
    const prev = current.exists() ? current.data() : {};
    completedAt = prev.status === "done" && prev.completedAt ? prev.completedAt : serverTimestamp();
  }

  await updateDoc(ref, {
    title: title.trim(),
    description: description.trim(),
    projectId: projectId || null,
    status,
    priority,
    dueDate: inputValueToTimestamp(dueDate),
    recurrence: recurrence || "none",
    ...assigneesFrom(data),
    completedAt,
    updatedAt: serverTimestamp(),
  });
}

// Reassign a task without touching anything else. Pass empty lists to unassign.
export async function assignTask(id, assigneeIds, assigneeNames) {
  const ref = doc(db, "tasks", id);
  await updateDoc(ref, {
    ...assigneeFields(assigneeIds || [], assigneeNames || []),
    updatedAt: serverTimestamp(),
  });
}

// Status-only update (used by Kanban and Tasks status changes).
// If the task becomes "done" and is recurring, spawn the next occurrence.
// `task` is the full current task object (with its stored dueDate value).
export async function updateTaskStatus(task, newStatus) {
  const ref = doc(db, "tasks", task.id);

  const changes = { status: newStatus, updatedAt: serverTimestamp() };
  if (newStatus === "done" && task.status !== "done") changes.completedAt = serverTimestamp();
  if (newStatus !== "done") changes.completedAt = null;
  await updateDoc(ref, changes);

  const wasNotDone = task.status !== "done";
  const isNowDone = newStatus === "done";
  const isRecurring = task.recurrence && task.recurrence !== "none";

  if (wasNotDone && isNowDone && isRecurring) {
    const nextDue = nextRecurrence(task.dueDate, task.recurrence);

    await addDoc(tasksRef, {
      title: task.title,
      description: task.description || "",
      projectId: task.projectId || null,
      status: "todo",
      priority: task.priority || "medium",
      dueDate: nextDue,
      recurrence: task.recurrence,
      // The next occurrence stays with whoever owns the recurring task.
      ...assigneeFields(taskAssigneeIds(task), taskAssigneeNames(task)),
      createdBy: task.createdBy || null,
      createdAt: serverTimestamp(),
      regeneratedFrom: task.id,
    });
  }
}

export async function deleteTask(id) {
  const ref = doc(db, "tasks", id);
  await deleteDoc(ref);
}

// ---- Done-task retention ----

// Deletes every task that has been done for 30+ days, with its Comms thread.
// Done tasks from before this feature have no completedAt: they get one now,
// so their 30 days start today instead of being deleted straight away.
// Admins only (Firestore rules allow task deletes for admins).
export async function purgeExpiredDoneTasks() {
  const snap = await getDocs(query(tasksRef, where("status", "==", "done")));
  const cutoff = Date.now() - DONE_RETENTION_DAYS * DAY_MS;
  const deleted = [];
  let started = 0;

  for (const d of snap.docs) {
    const data = d.data();
    const at = toMillis(data.completedAt);
    if (at === null) {
      await updateDoc(d.ref, { completedAt: serverTimestamp() });
      started += 1;
    } else if (at <= cutoff) {
      await deleteCommsForTask(d.id);
      await deleteDoc(d.ref);
      deleted.push(data.title || d.id);
    }
  }

  return { deleted, started };
}

// Runs the purge at most once a day per browser, for admins only.
const PURGE_KEY = "cf-done-purge-day";

export async function runDailyDoneTaskCleanup(actorName) {
  const today = new Date().toDateString();
  try {
    if (localStorage.getItem(PURGE_KEY) === today) return null;
  } catch {
    /* storage off — still run */
  }

  try {
    const result = await purgeExpiredDoneTasks();
    try { localStorage.setItem(PURGE_KEY, today); } catch { /* storage off */ }
    if (result.deleted.length > 0) {
      clearReadCache("tasks");
      await auditLog({
        action: "Auto-delete done tasks",
        module: "Tasks",
        user: actorName || "system",
        details: `Deleted ${result.deleted.length} task(s) done for ${DONE_RETENTION_DAYS}+ days: ${result.deleted.join(", ")}`,
      });
    }
    return result;
  } catch (err) {
    // Never block the app; try again on the next page load.
    console.error("Done-task clean-up failed:", err);
    return null;
  }
}
