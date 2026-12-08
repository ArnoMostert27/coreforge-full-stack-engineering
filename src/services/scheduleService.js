// src/services/scheduleService.js
// Personal + CoreForge calendar entries (collection "calendarEntries").
//
// scope "personal"  → only the owner sees it. Confirmed immediately.
// scope "coreforge" → every selected attendee must ACCEPT before it is
//                     scheduled. One decline blocks it. Once all accept,
//                     status becomes "confirmed" and it appears on the
//                     company calendar. A confirmed "meeting" also creates a
//                     Meetings record (so minutes can be added later).
//
// Shape:
//   { title, notes, date (Timestamp), startTime, endTime, kind, scope,
//     ownerEmail, ownerName,
//     attendees: [{ email, name, response: pending|accepted|declined }],
//     attendeeEmails: [emails],
//     status: confirmed | pending | declined | cancelled,
//     meetingId, createdAt, updatedAt }
//
// People are keyed by lower-cased email (see utils/people.js).

import {
  collection,
  doc,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { emailKey } from "../utils/people";
import { inputValueToTimestamp, toInputValue, toDisplay } from "../utils/dates";
import { createMeeting } from "./meetingService";
import { notify } from "./activityService";

const entriesRef = collection(db, "calendarEntries");

export const ENTRY_KINDS = [
  { value: "meeting", label: "Meeting" },
  { value: "event", label: "Event" },
  { value: "deadline", label: "Deadline" },
  { value: "leave", label: "Leave / Away" },
  { value: "other", label: "Other" },
];

export function kindLabel(v) {
  return ENTRY_KINDS.find((k) => k.value === v)?.label || v;
}

function fromSnap(d) {
  return { id: d.id, ...d.data() };
}

export async function listMyEntries(email) {
  const snap = await getDocs(query(entriesRef, where("ownerEmail", "==", emailKey(email))));
  return snap.docs.map(fromSnap);
}

export async function listCompanyEntries() {
  const snap = await getDocs(query(entriesRef, where("scope", "==", "coreforge")));
  return snap.docs.map(fromSnap);
}

// pending / declined / confirmed from the attendee list.
function computeStatus(attendees) {
  if (attendees.some((a) => a.response === "declined")) return "declined";
  if (attendees.every((a) => a.response === "accepted")) return "confirmed";
  return "pending";
}

function buildAttendees(selectedEmails, directory, actor) {
  const me = emailKey(actor.email);
  const list = [{ email: me, name: actor.name, response: "accepted" }];
  Array.from(new Set(selectedEmails.map(emailKey)))
    .filter((e) => e && e !== me)
    .forEach((e) => {
      const p = (directory || []).find((x) => x.email === e);
      list.push({ email: e, name: p ? p.name : e.split("@")[0], response: "pending" });
    });
  return list;
}

function whenText(entry) {
  const d = toDisplay(entry.date);
  const t = entry.startTime ? " " + entry.startTime + (entry.endTime ? "–" + entry.endTime : "") : "";
  return d + t;
}

function durationText(start, end) {
  if (!start || !end) return "";
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const mins = eh * 60 + em - (sh * 60 + sm);
  if (!(mins > 0)) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return (h ? h + "h" : "") + (m ? (h ? " " : "") + m + "m" : "");
}

function others(entry, actorEmail) {
  return (entry.attendees || []).map((a) => a.email).filter((e) => e !== emailKey(actorEmail));
}

// A confirmed CoreForge meeting gets (or refreshes) its Meetings record.
async function ensureMeeting(entry) {
  if (entry.kind !== "meeting" || entry.status !== "confirmed") return;
  const fields = {
    title: entry.title,
    date: toInputValue(entry.date),
    time: entry.startTime || "",
    duration: durationText(entry.startTime, entry.endTime),
    participants: (entry.attendees || []).map((a) => a.name).join(", "),
    type: "internal",
    agenda: entry.notes || "",
    notes: "",
    actionItems: "",
    status: "scheduled",
    calendarEventId: entry.id,
  };
  try {
    if (entry.meetingId) {
      await updateDoc(doc(db, "meetings", entry.meetingId), {
        title: fields.title,
        date: inputValueToTimestamp(fields.date),
        time: fields.time,
        duration: fields.duration,
        participants: fields.participants,
        agenda: fields.agenda,
        status: "scheduled",
        updatedAt: serverTimestamp(),
      });
    } else {
      const meetingId = await createMeeting(fields, null);
      await updateDoc(doc(db, "calendarEntries", entry.id), { meetingId });
    }
  } catch (err) {
    console.error("Linked meeting sync failed:", err);
  }
}

async function cancelLinkedMeeting(entry) {
  if (!entry.meetingId) return;
  try {
    await updateDoc(doc(db, "meetings", entry.meetingId), { status: "cancelled", updatedAt: serverTimestamp() });
  } catch (err) {
    console.error("Linked meeting cancel failed:", err);
  }
}

// data: { title, notes, date (YYYY-MM-DD), startTime, endTime, kind, scope, attendeeEmails }
export async function createEntry(data, actor, directory) {
  const isCompany = data.scope === "coreforge";
  const attendees = isCompany ? buildAttendees(data.attendeeEmails || [], directory, actor) : [];
  const status = isCompany ? computeStatus(attendees) : "confirmed";

  const payload = {
    title: data.title.trim(),
    notes: (data.notes || "").trim(),
    date: inputValueToTimestamp(data.date),
    startTime: data.startTime || "",
    endTime: data.endTime || "",
    kind: data.kind || "event",
    scope: isCompany ? "coreforge" : "personal",
    ownerEmail: emailKey(actor.email),
    ownerName: actor.name,
    attendees,
    attendeeEmails: attendees.map((a) => a.email),
    status,
    meetingId: null,
    createdAt: serverTimestamp(),
  };
  const ref = await addDoc(entriesRef, payload);
  const entry = { id: ref.id, ...payload };

  if (isCompany) {
    if (status === "pending") {
      notify({
        type: "calendar",
        title: "Approval needed: " + entry.title,
        description: `${actor.name} wants to schedule a ${kindLabel(entry.kind).toLowerCase()} on ${whenText(entry)}. Accept or decline.`,
        link: "/calendar?entry=" + ref.id,
        actor,
        recipients: others(entry, actor.email),
        email: true,
      });
    } else {
      await ensureMeeting(entry);
    }
  }
  return ref.id;
}

// Owner edits. For CoreForge entries, a change to date, time or attendees
// sends it back for approval; text-only edits keep its status.
export async function updateEntry(entry, data, actor, directory) {
  const ref = doc(db, "calendarEntries", entry.id);
  const base = {
    title: data.title.trim(),
    notes: (data.notes || "").trim(),
    date: inputValueToTimestamp(data.date),
    startTime: data.startTime || "",
    endTime: data.endTime || "",
    kind: data.kind || "event",
    updatedAt: serverTimestamp(),
  };

  if (entry.scope !== "coreforge") {
    await updateDoc(ref, base);
    return;
  }

  const nextAttendees = buildAttendees(data.attendeeEmails || [], directory, actor);
  const sameWho =
    nextAttendees.map((a) => a.email).sort().join(",") ===
    (entry.attendeeEmails || []).slice().sort().join(",");
  const sameWhen =
    toInputValue(entry.date) === data.date &&
    (entry.startTime || "") === (data.startTime || "") &&
    (entry.endTime || "") === (data.endTime || "");
  const wasLive = entry.status === "pending" || entry.status === "confirmed";

  if (sameWho && sameWhen && wasLive) {
    await updateDoc(ref, base);
    const updated = { ...entry, ...base };
    if (updated.status === "confirmed") await ensureMeeting(updated);
    notify({
      type: "calendar",
      title: "Calendar entry updated",
      description: `${updated.title} — ${whenText(updated)}`,
      link: "/calendar?entry=" + entry.id,
      actor,
      recipients: others(updated, actor.email),
    });
    return;
  }

  const status = computeStatus(nextAttendees);
  await updateDoc(ref, {
    ...base,
    attendees: nextAttendees,
    attendeeEmails: nextAttendees.map((a) => a.email),
    status,
  });
  const updated = { ...entry, ...base, attendees: nextAttendees, status };
  if (status === "confirmed") {
    await ensureMeeting(updated);
  } else {
    notify({
      type: "calendar",
      title: "Re-approval needed: " + updated.title,
      description: `${actor.name} changed the time or attendees — now ${whenText(updated)}. Please respond again.`,
      link: "/calendar?entry=" + entry.id,
      actor,
      recipients: others(updated, actor.email),
      email: true,
    });
  }
}

// An attendee accepts or declines. Runs in a transaction so simultaneous
// answers can't overwrite each other; only the answer that completes the
// approval creates the linked meeting.
export async function respondToEntry(entryId, answer, actor) {
  const me = emailKey(actor.email);
  const ref = doc(db, "calendarEntries", entryId);

  const result = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("This entry no longer exists.");
    const entry = { id: snap.id, ...snap.data() };
    if (entry.status === "cancelled") throw new Error("This entry was cancelled.");
    const attendees = (entry.attendees || []).map((a) =>
      a.email === me ? { ...a, response: answer } : a
    );
    if (!attendees.some((a) => a.email === me)) throw new Error("You are not invited to this entry.");
    const status = computeStatus(attendees);
    tx.update(ref, { attendees, status, updatedAt: serverTimestamp() });
    return { before: entry.status, entry: { ...entry, attendees, status } };
  });

  const { before, entry } = result;
  const everyoneElse = others(entry, me);

  if (entry.status === "confirmed" && before !== "confirmed") {
    await ensureMeeting(entry);
    notify({
      type: "calendar",
      title: "Scheduled: " + entry.title,
      description: `Everyone accepted. ${kindLabel(entry.kind)} on ${whenText(entry)}.`,
      link: "/calendar?entry=" + entry.id,
      actor,
      recipients: everyoneElse,
      email: true,
    });
  } else if (entry.status === "declined" && before !== "declined") {
    if (before === "confirmed") await cancelLinkedMeeting(entry);
    notify({
      type: "calendar",
      title: "Declined: " + entry.title,
      description: `${actor.name} declined ${whenText(entry)}. It is not scheduled — the owner can pick a new time.`,
      link: "/calendar?entry=" + entry.id,
      actor,
      recipients: everyoneElse,
      email: true,
    });
  } else if (answer === "accepted") {
    const waiting = entry.attendees.filter((a) => a.response === "pending").length;
    notify({
      type: "calendar",
      title: actor.name + " accepted",
      description: `${entry.title} — waiting on ${waiting} more ${waiting === 1 ? "person" : "people"}.`,
      link: "/calendar?entry=" + entry.id,
      actor,
      recipients: [entry.ownerEmail],
    });
  }
  return entry;
}

export async function cancelEntry(entry, actor) {
  await updateDoc(doc(db, "calendarEntries", entry.id), { status: "cancelled", updatedAt: serverTimestamp() });
  if (entry.scope === "coreforge") {
    await cancelLinkedMeeting(entry);
    notify({
      type: "calendar",
      title: "Cancelled: " + entry.title,
      description: `${actor.name} cancelled ${whenText(entry)}.`,
      link: "/calendar",
      actor,
      recipients: others(entry, actor.email),
      email: true,
    });
  }
}

export async function deleteEntry(entry) {
  await deleteDoc(doc(db, "calendarEntries", entry.id));
}
