// src/services/meetingService.js
// Firestore operations for the Meetings module.
// V2: calendarEventId links a meeting created from an approved CoreForge
// calendar entry back to that entry.
// Dec 2026: minutesTakerEmail / minutesTakerName — the one person responsible
// for this meeting's minutes (see officialMinutesService.js).

import {
  collection,
  doc,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { inputValueToTimestamp } from "../utils/dates";

const meetingsRef = collection(db, "meetings");

export async function createMeeting(data, createdBy) {
  const docRef = await addDoc(meetingsRef, {
    title: data.title.trim(),
    date: inputValueToTimestamp(data.date),
    time: data.time || "",
    duration: data.duration.trim(),
    participants: data.participants.trim(),
    type: data.type || "internal",
    agenda: data.agenda.trim(),
    notes: data.notes.trim(),
    actionItems: data.actionItems.trim(),
    status: data.status || "scheduled",
    calendarEventId: data.calendarEventId || null,
    minutesTakerEmail: (data.minutesTakerEmail || "").trim().toLowerCase(),
    minutesTakerName: (data.minutesTakerName || "").trim(),
    createdBy: createdBy || null,
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function listMeetings() {
  const q = query(meetingsRef, orderBy("createdAt", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function updateMeeting(id, data) {
  const ref = doc(db, "meetings", id);
  await updateDoc(ref, {
    title: data.title.trim(),
    date: inputValueToTimestamp(data.date),
    time: data.time || "",
    duration: data.duration.trim(),
    participants: data.participants.trim(),
    type: data.type,
    agenda: data.agenda.trim(),
    notes: data.notes.trim(),
    actionItems: data.actionItems.trim(),
    status: data.status,
    minutesTakerEmail: (data.minutesTakerEmail || "").trim().toLowerCase(),
    minutesTakerName: (data.minutesTakerName || "").trim(),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteMeeting(id) {
  await deleteDoc(doc(db, "meetings", id));
}