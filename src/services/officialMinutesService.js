// src/services/officialMinutesService.js
// Official meeting minutes (Dec 2026).
//
//   • Every meeting has ONE minute-taker (meetings.minutesTakerEmail).
//   • Only that person uploads the minutes: they fill in the CoreForge Meeting
//     Minutes template, save it as PDF and upload it. The PDF is read in the
//     browser and only the text is saved. The PDF itself is never stored.
//   • One record per meeting: officialMinutes/{meetingId}.
//   • Rule 06: someone other than the writer approves the minutes. Any
//     re-upload resets the approval.
//
// Record shape: see emptyMinutes() in utils/minutesParser.js, plus
//   meetingId, meetingTitle, meetingDate, authorEmail, authorName, sourceFile,
//   approvalStatus (pending | approved), approvedByEmail, approvedByName,
//   approvedAt, createdAt, updatedAt

import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { emailKey } from "../utils/people";
import { notify } from "./activityService";
import { toDisplay } from "../utils/dates";

const ref = collection(db, "officialMinutes");

export async function getOfficialMinutes(meetingId) {
  if (!meetingId) return null;
  const snap = await getDoc(doc(db, "officialMinutes", meetingId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function listOfficialMinutes() {
  const snap = await getDocs(ref);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

function cleanText(v, max = 4000) {
  return String(v || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanMinutes(m) {
  return {
    title: cleanText(m.title, 200),
    date: cleanText(m.date, 60),
    time: cleanText(m.time, 60),
    location: cleanText(m.location, 200),
    chairperson: cleanText(m.chairperson, 120),
    takenBy: cleanText(m.takenBy, 120),
    docRef: cleanText(m.docRef, 60),
    attendance: (m.attendance || [])
      .map((a) => ({ name: cleanText(a.name, 120), role: cleanText(a.role, 120), attendance: cleanText(a.attendance, 40) || "Present" }))
      .filter((a) => a.name),
    opening: cleanText(m.opening),
    previousMinutes: cleanText(m.previousMinutes),
    agendaItems: (m.agendaItems || [])
      .map((a, i) => ({ number: cleanText(a.number, 10) || "4." + (i + 1), title: cleanText(a.title, 300), discussion: cleanText(a.discussion), decision: cleanText(a.decision) }))
      .filter((a) => a.title || a.discussion || a.decision),
    actionItems: (m.actionItems || [])
      .map((a) => ({ action: cleanText(a.action, 500), owner: cleanText(a.owner, 120), due: cleanText(a.due, 60), status: cleanText(a.status, 40) || "Open" }))
      .filter((a) => a.action),
    nextMeeting: {
      date: cleanText(m.nextMeeting?.date, 60),
      time: cleanText(m.nextMeeting?.time, 60),
      location: cleanText(m.nextMeeting?.location, 200),
    },
    closure: cleanText(m.closure),
  };
}

// The minute-taker saves (or replaces) the official minutes for a meeting.
export async function saveOfficialMinutes(meeting, minutes, actor, sourceFile) {
  const existing = await getOfficialMinutes(meeting.id);
  const now = serverTimestamp();
  await setDoc(doc(db, "officialMinutes", meeting.id), {
    ...cleanMinutes(minutes),
    meetingId: meeting.id,
    meetingTitle: meeting.title || "",
    meetingDate: meeting.date || null,
    authorEmail: emailKey(actor?.email),
    authorName: actor?.name || "Someone",
    sourceFile: cleanText(sourceFile, 200),
    approvalStatus: "pending",
    approvedByEmail: null,
    approvedByName: null,
    approvedAt: null,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  });

  notify({
    type: "minutes",
    title: (existing ? "Minutes updated: " : "Minutes uploaded: ") + (meeting.title || "Meeting"),
    description: `${actor?.name || "Someone"} uploaded the minutes. They need a second person to approve them (Rule 06).`,
    link: "/minutes/" + meeting.id,
    actor,
    recipients: ["*"],
  });
}

// Admins only (Firestore rules): used when a meeting is deleted.
export async function deleteOfficialMinutes(meetingId) {
  await deleteDoc(doc(db, "officialMinutes", meetingId));
}

// Rule 06: someone other than the writer approves.
export async function approveOfficialMinutes(record, actor) {
  if (emailKey(actor?.email) === record.authorEmail) {
    throw new Error("Someone other than the writer must approve the minutes (Rule 06).");
  }
  await updateDoc(doc(db, "officialMinutes", record.id), {
    approvalStatus: "approved",
    approvedByEmail: emailKey(actor?.email),
    approvedByName: actor?.name || "Someone",
    approvedAt: serverTimestamp(),
  });
  notify({
    type: "minutes",
    title: "Minutes approved: " + (record.meetingTitle || record.title || "Meeting"),
    description: `${actor?.name || "Someone"} approved the minutes written by ${record.authorName || "the minute-taker"}.`,
    link: "/minutes/" + record.id,
    actor,
    recipients: [record.authorEmail],
  });
}

// Tell someone they're responsible for a meeting's minutes.
export function notifyMinutesTaker({ takerEmail, meetingTitle, when, link, actor }) {
  const to = emailKey(takerEmail);
  if (!to || to === emailKey(actor?.email)) return;
  notify({
    type: "minutes",
    title: "You're taking the minutes: " + (meetingTitle || "Meeting"),
    description: `${actor?.name || "Someone"} made you responsible for the minutes of ${meetingTitle || "a meeting"}${when ? " (" + when + ")" : ""}. Download the Meeting Minutes template, fill it in, and upload it as a PDF after the meeting.`,
    link: link || "/minutes",
    actor,
    recipients: [to],
    email: true,
    mail: {
      label: "Meeting minutes",
      headline: meetingTitle || "Meeting",
      intro: "You are responsible for taking the minutes of this meeting. Use the Meeting Minutes template (Document Templates), save it as PDF and upload it in CoreForge after the meeting.",
      rows: [["When", when || ""]],
      button: "Open in CoreForge",
    },
  });
}

export function meetingWhen(meeting) {
  const d = meeting?.date ? toDisplay(meeting.date) : "";
  return [d, meeting?.time || ""].filter(Boolean).join(" ");
}
