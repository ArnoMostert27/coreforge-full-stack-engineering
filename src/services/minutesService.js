// src/services/minutesService.js
// Meeting minutes (collection "meetingMinutes"). One entry per person per
// meeting; each person edits only their own. Opened once the meeting is held.
//
// Shape: { meetingId, meetingTitle, authorEmail, authorName,
//          summary, decisions, actionItems, createdAt, updatedAt }

import {
  collection,
  doc,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { emailKey } from "../utils/people";
import { toDate } from "../utils/dates";

const minutesRef = collection(db, "meetingMinutes");

function byOldest(a, b) {
  const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
  const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
  return ta - tb;
}

export async function listMinutes(meetingId) {
  const snap = await getDocs(query(minutesRef, where("meetingId", "==", meetingId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byOldest);
}

// { meetingId: count } for the Meetings list.
export async function countMinutesByMeeting() {
  const snap = await getDocs(minutesRef);
  const counts = {};
  snap.docs.forEach((d) => {
    const id = d.data().meetingId;
    if (id) counts[id] = (counts[id] || 0) + 1;
  });
  return counts;
}

export async function saveMinutes(meeting, existingId, data, actor) {
  const payload = {
    summary: data.summary.trim(),
    decisions: data.decisions.trim(),
    actionItems: data.actionItems.trim(),
  };
  // Rule 06: minutes must be approved by a second person. Any change needs a fresh approval.
  const approvalReset = { approvalStatus: "pending", approvedByEmail: null, approvedByName: null, approvedAt: null };
  if (existingId) {
    await updateDoc(doc(db, "meetingMinutes", existingId), { ...payload, ...approvalReset, updatedAt: serverTimestamp() });
    return existingId;
  }
  const ref = await addDoc(minutesRef, {
    ...payload,
    meetingId: meeting.id,
    meetingTitle: meeting.title || "",
    authorEmail: emailKey(actor?.email),
    authorName: actor?.name || "Someone",
    approvalStatus: "pending",
    approvedByEmail: null,
    approvedByName: null,
    approvedAt: null,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

// Rule 06: a second person (not the writer) reads and approves the minutes.
export async function approveMinutes(entry, actor) {
  if (emailKey(actor?.email) === entry.authorEmail) throw new Error("Someone other than the writer must approve.");
  await updateDoc(doc(db, "meetingMinutes", entry.id), {
    approvalStatus: "approved",
    approvedByEmail: emailKey(actor?.email),
    approvedByName: actor?.name || "Someone",
    approvedAt: serverTimestamp(),
  });
}

// Remember which tasks were made from these minutes' action items.
export async function markTasksCreated(entry, taskIds) {
  await updateDoc(doc(db, "meetingMinutes", entry.id), {
    taskIds: [...(entry.taskIds || []), ...taskIds],
    tasksCreatedAt: serverTimestamp(),
  });
}

export async function deleteMinutes(id) {
  await deleteDoc(doc(db, "meetingMinutes", id));
}

export async function deleteMinutesForMeeting(meetingId) {
  const snap = await getDocs(query(minutesRef, where("meetingId", "==", meetingId)));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
}

// A meeting is "held" once it is completed, or its date is today or earlier.
export function meetingHeld(meeting) {
  if (meeting.status === "completed") return true;
  if (meeting.status === "cancelled") return false;
  const d = toDate(meeting.date);
  if (!d) return false;
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  return d <= endOfToday;
}
