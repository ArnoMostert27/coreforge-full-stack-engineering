// src/services/scheduleService.js
// Personal + CoreForge calendar entries (collection "calendarEntries").
//
// scope "personal"  → confirmed immediately. Shown on the owner's calendar and,
//                     for admins (the co-founders), on the Team view.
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
//     meetingId, minutesTakerEmail, minutesTakerName, createdAt, updatedAt }
//
// Dec 2026: a CoreForge meeting names ONE minute-taker. They are notified when
// assigned, and the name is copied onto the linked Meetings record.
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
import { notifyMinutesTaker } from "./officialMinutesService";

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

// Every entry, both co-founders' personal ones included (Team view and the
// free-slot finder). Firestore rules let admins read all calendar entries.
export async function listTeamEntries() {
  const snap = await getDocs(entriesRef);
  return snap.docs.map(fromSnap).filter((e) => e.status !== "cancelled");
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

// Extra detail for calendar emails.
function calMail(entry, label, intro, button = "Open in Calendar") {
  const who = (entry.attendees || []).map((a) => a.name || a.email).filter(Boolean);
  return {
    label,
    headline: entry.title,
    intro,
    rows: [
      ["When", whenText(entry)],
      ["Type", kindLabel(entry.kind)],
      ["Where", entry.location || ""],
      ["With", who.join(", ")],
      ["Repeats", entry.seriesTotal ? `${repeatLabel(entry.repeat)} · ${entry.seriesTotal} times` : ""],
    ],
    button,
  };
}

function others(entry, actorEmail) {
  return (entry.attendees || []).map((a) => a.email).filter((e) => e !== emailKey(actorEmail));
}

// Minute-taker fields for an entry (only CoreForge meetings have one).
function takerFields(data, directory) {
  const isMeeting = (data.kind || "event") === "meeting" && data.scope !== "personal";
  const email = isMeeting ? emailKey(data.minutesTakerEmail) : "";
  const person = (directory || []).find((p) => p.email === email);
  return { minutesTakerEmail: email, minutesTakerName: email ? (person?.name || email) : "" };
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
    minutesTakerEmail: entry.minutesTakerEmail || "",
    minutesTakerName: entry.minutesTakerName || "",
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
        minutesTakerEmail: fields.minutesTakerEmail,
        minutesTakerName: fields.minutesTakerName,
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
export async function createEntry(data, actor, directory, opts = {}) {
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
    seriesId: opts.seriesId || null,
    seriesIndex: opts.seriesId ? opts.seriesIndex : null,
    seriesTotal: opts.seriesId ? opts.seriesTotal : null,
    repeat: opts.seriesId ? opts.repeat : "none",
    ...takerFields({ ...data, scope: isCompany ? "coreforge" : "personal" }, directory),
    createdAt: serverTimestamp(),
  };
  const ref = await addDoc(entriesRef, payload);
  const entry = { id: ref.id, ...payload };

  if (entry.minutesTakerEmail && !opts.quiet) {
    notifyMinutesTaker({ takerEmail: entry.minutesTakerEmail, meetingTitle: entry.title, when: whenText(entry), link: "/calendar?entry=" + ref.id, actor });
  }

  if (isCompany) {
    if (status === "pending" && !opts.quiet) {
      notify({
        type: "calendar",
        title: "Approval needed: " + entry.title,
        description: `${actor.name} wants to schedule a ${kindLabel(entry.kind).toLowerCase()} on ${whenText(entry)}. Accept or decline.`,
        link: "/calendar?entry=" + ref.id,
        actor,
        recipients: others(entry, actor.email),
        email: true,
        mail: calMail(entry, "Approval needed", `${actor.name} wants to schedule this. Please accept or decline.`, "Accept or decline"),
      });
    } else if (status !== "pending") {
      await ensureMeeting(entry);
    }
  }
  return ref.id;
}

// ---------- repeating entries ----------

export const REPEATS = [
  ["none", "Does not repeat"],
  ["weekly", "Every week"],
  ["fortnightly", "Every 2 weeks"],
  ["monthly", "Every month (same date)"],
  ["first-friday", "First Friday of every month"],
];
export const repeatLabel = (v) => (REPEATS.find((r) => r[0] === v) || REPEATS[0])[1];

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function firstFriday(year, month) {
  const d = new Date(year, month, 1, 12);
  while (d.getDay() !== 5) d.setDate(d.getDate() + 1);
  return d;
}

// The dates of a series, starting from the first date picked.
export function seriesDates(startDay, repeat, count) {
  const start = new Date(startDay + "T12:00:00");
  const out = [];
  for (let i = 0; out.length < count && i < count + 2; i++) {
    let d;
    if (repeat === "weekly") d = new Date(start.getTime() + i * 7 * 86400000);
    else if (repeat === "fortnightly") d = new Date(start.getTime() + i * 14 * 86400000);
    else if (repeat === "monthly") {
      d = new Date(start.getFullYear(), start.getMonth() + i, 1, 12);
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(start.getDate(), last));
    } else if (repeat === "first-friday") {
      d = firstFriday(start.getFullYear(), start.getMonth() + i);
      if (d < new Date(start.getFullYear(), start.getMonth(), start.getDate())) continue;
    } else d = start;
    out.push(ymd(d));
  }
  return out;
}

// Creates every entry in a series, then sends ONE approval request for all of them.
export async function createSeries(data, actor, directory) {
  const repeat = data.repeat || "none";
  if (repeat === "none") return createEntry(data, actor, directory);
  const count = Math.max(2, Math.min(26, Number(data.repeatCount) || 6));
  const dates = seriesDates(data.date, repeat, count);
  const seriesId = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const ids = [];
  for (let i = 0; i < dates.length; i++) {
    ids.push(await createEntry({ ...data, date: dates[i] }, actor, directory, { quiet: true, seriesId, seriesIndex: i + 1, seriesTotal: dates.length, repeat }));
  }
  const taker = takerFields(data, directory).minutesTakerEmail;
  if (taker) {
    notifyMinutesTaker({ takerEmail: taker, meetingTitle: data.title.trim() + ` (${dates.length} meetings, ${repeatLabel(repeat).toLowerCase()})`, when: "from " + toDisplay(inputValueToTimestamp(dates[0])), link: "/calendar?entry=" + ids[0], actor });
  }
  const isCompany = data.scope === "coreforge";
  const recipients = isCompany ? (data.attendeeEmails || []).map(emailKey).filter((e) => e !== emailKey(actor.email)) : [];
  if (isCompany && recipients.length) {
    notify({
      type: "calendar",
      title: "Approval needed: " + data.title.trim() + " (repeating)",
      description: `${actor.name} wants to schedule ${dates.length} ${repeatLabel(repeat).toLowerCase()} entries from ${toDisplay(inputValueToTimestamp(dates[0]))}. Accept or decline them all at once.`,
      link: "/calendar?entry=" + ids[0],
      actor,
      recipients,
      email: true,
      mail: calMail({ ...data, title: data.title.trim(), date: dates[0], seriesTotal: dates.length, repeat }, "Approval needed", `${actor.name} wants to schedule a repeating ${kindLabel(data.kind).toLowerCase()}, ${dates.length} times. Accept or decline them all at once.`, "Accept or decline"),
    });
  }
  return ids[0];
}

// Accept or decline every upcoming entry in a series in one go.
export async function respondToSeries(seriesId, answer, actor) {
  const me = emailKey(actor.email);
  const snap = await getDocs(query(entriesRef, where("scope", "==", "coreforge"), where("seriesId", "==", seriesId)));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const targets = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((e) => e.status !== "cancelled" && (e.attendees || []).some((a) => a.email === me && a.response !== answer))
    .filter((e) => { const d = e.date?.toDate ? e.date.toDate() : null; return !d || d >= today; });
  let first = null;
  for (const e of targets) {
    const updated = await respondToEntry(e.id, answer, actor, { quiet: true });
    if (!first) first = updated;
  }
  if (first) {
    notify({
      type: "calendar",
      title: `${actor.name} ${answer === "accepted" ? "accepted" : "declined"} ${targets.length} repeating entries`,
      description: `${first.title} — ${repeatLabel(first.repeat).toLowerCase()}.`,
      link: "/calendar?entry=" + first.id,
      actor,
      recipients: [...new Set([first.ownerEmail, ...(first.attendeeEmails || [])])].filter((e) => e !== me),
      email: answer === "declined",
    });
  }
  return targets.length;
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
    ...takerFields({ ...data, scope: entry.scope }, directory),
    updatedAt: serverTimestamp(),
  };

  // Newly assigned (or changed) minute-taker → tell them.
  if (base.minutesTakerEmail && base.minutesTakerEmail !== (entry.minutesTakerEmail || "")) {
    notifyMinutesTaker({ takerEmail: base.minutesTakerEmail, meetingTitle: base.title, when: whenText({ ...entry, ...base }), link: "/calendar?entry=" + entry.id, actor });
  }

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
      mail: calMail(updated, "Changed", `${actor.name} changed the time or attendees. Please respond again.`, "Accept or decline"),
    });
  }
}

// An attendee accepts or declines. Runs in a transaction so simultaneous
// answers can't overwrite each other; only the answer that completes the
// approval creates the linked meeting.
export async function respondToEntry(entryId, answer, actor, opts = {}) {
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

  if (opts.quiet) {
    if (entry.status === "confirmed" && before !== "confirmed") await ensureMeeting(entry);
    else if (entry.status === "declined" && before === "confirmed") await cancelLinkedMeeting(entry);
    return entry;
  }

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
      mail: calMail(entry, "Scheduled", "Everyone accepted. It's in the calendar."),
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
      mail: calMail(entry, "Declined", `${actor.name} declined. It is not scheduled. The owner can pick a new time.`),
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
      mail: calMail(entry, "Cancelled", `${actor.name} cancelled this.`),
    });
  }
}

export async function deleteEntry(entry) {
  await deleteDoc(doc(db, "calendarEntries", entry.id));
}
