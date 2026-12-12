// src/services/activityService.js
// In-house, event-based notifications ("activity"). Every create / update /
// move / mention writes one small record with a short description.
//
// Record shape (collection "activity"):
//   type         task | kanban | comm | project | milestone | meeting | minutes
//                | calendar | idea | chat | announcement
//   title        short headline, e.g. "Task moved"
//   description  one line, max 160 chars
//   link         route to open, e.g. "/kanban"
//   actorEmail / actorName   who did it (never notified about their own action)
//   recipients   ["*"] for everyone, or a list of lower-cased emails
//   readBy       emails that have read it
//   createdAt
//
// Optional email: pass email: true to also email targeted recipients (never "*").
// Emails only go to CURRENT team members (active in Administration). Someone
// who has left still keeps their old in-app records, but is never emailed.

import {
  collection,
  addDoc,
  doc,
  updateDoc,
  query,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  arrayUnion,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { emailKey, teamDirectory, nameForEmail, deliveryEmailFor, isTeamMember } from "../utils/people";
import { listUsers } from "./userService";
import { emailEnabled, sendEmails } from "./emailService";

const activityRef = collection(db, "activity");

// Small label shown at the top right of emails, per notification type.
const TYPE_LABELS = { task: "Task", comm: "Task update", chat: "Mention", calendar: "Calendar", announcement: "Announcement" };
const FEED_SIZE = 50;

function clip(text, max = 160) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

// Write a notification. Never throws — a failed notification must not break the action.
export async function notify({
  type,
  title,
  description,
  link,
  actor,
  recipients = ["*"],
  email = false,
  // Optional extra detail for the email only:
  // { label, headline, intro, rows: [[label, value]], button }
  mail = null,
}) {
  try {
    const actorEmail = emailKey(actor?.email);
    const isBroadcast = recipients.includes("*");
    const targets = isBroadcast
      ? ["*"]
      : Array.from(new Set(recipients.map(emailKey))).filter((e) => e && e !== actorEmail);

    if (targets.length === 0) return;

    await addDoc(activityRef, {
      type: type || "system",
      title: clip(title, 80),
      description: clip(description),
      link: link || "/notifications",
      actorEmail: actorEmail || null,
      actorName: actor?.name || "Someone",
      recipients: targets,
      readBy: [],
      createdAt: serverTimestamp(),
    });

    if (email && !isBroadcast && emailEnabled()) {
      const directory = teamDirectory(await listUsers());
      // Real name for the sender (the login record often only has the email prefix).
      const from = actorEmail ? nameForEmail(directory, actorEmail) : actor?.name || "Someone";
      const m = mail || {};
      const headline = clip(m.headline || title, 90);
      const batch = targets.filter((to) => isTeamMember(directory, to)).map((to) => ({
        // Emails go to the person's Notification email when set (Administration),
        // otherwise to the address they sign in with.
        toEmail: deliveryEmailFor(directory, to),
        toName: nameForEmail(directory, to),
        subject: "CoreForge · " + clip(m.label ? m.label + ": " + headline : title, 90),
        message: from + " — " + clip(description, 400),
        typeLabel: m.label || TYPE_LABELS[type] || "Notification",
        headline,
        fromName: from,
        intro: clip(m.intro || description, 500),
        rows: m.rows || [],
        buttonText: m.button || "Open in CoreForge",
        link,
      }));
      // Fire-and-forget: emails are spaced 1s apart.
      if (batch.length > 0) sendEmails(batch);
    }
  } catch (err) {
    console.error("Notification failed:", err);
  }
}

// Addressed to me (by someone else), or something I did myself.
function isRelevant(n, me) {
  if (!me) return false;
  if (n.actorEmail === me) return true;
  const r = n.recipients || [];
  return r.includes("*") || r.includes(me);
}

// Live feed for the signed-in person. Returns an unsubscribe function.
// cb receives [{ id, ...data, date: Date|null, mine: boolean, read: boolean }]
// Your own actions are included so you can see they were logged, but they
// are always "read" — only other people's actions count as unread.
export function subscribeActivity(email, cb, onError) {
  const me = emailKey(email);
  const q = query(activityRef, orderBy("createdAt", "desc"), limit(FEED_SIZE));
  return onSnapshot(
    q,
    { includeMetadataChanges: false },
    (snap) => {
      const items = snap.docs
        .map((d) => {
          const data = d.data({ serverTimestamps: "estimate" });
          return {
            id: d.id,
            ...data,
            date: data.createdAt?.toDate ? data.createdAt.toDate() : null,
            mine: data.actorEmail === me,
            read: data.actorEmail === me || (data.readBy || []).includes(me),
          };
        })
        .filter((n) => isRelevant(n, me));
      cb(items);
    },
    (err) => {
      console.error("Activity feed failed:", err);
      if (onError) onError(err);
    }
  );
}

export async function markActivityRead(id, email) {
  const me = emailKey(email);
  if (!me) return;
  await updateDoc(doc(db, "activity", id), { readBy: arrayUnion(me) });
}

export async function markAllActivityRead(ids, email) {
  const me = emailKey(email);
  if (!me || ids.length === 0) return;
  // Batches cap at 500 writes; the feed is capped at 150.
  const batch = writeBatch(db);
  ids.forEach((id) => batch.update(doc(db, "activity", id), { readBy: arrayUnion(me) }));
  await batch.commit();
}
