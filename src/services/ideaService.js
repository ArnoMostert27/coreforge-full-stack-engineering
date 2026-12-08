// src/services/ideaService.js
// Improvements & Innovation log (collection "ideas").
// Entries are LOCKED once logged: create + read + delete only, never update.
// Deletion happens after the idea is discussed at the monthly review
// (first Friday of each month); the outcome is kept in the audit log.

import {
  collection,
  doc,
  addDoc,
  getDocs,
  deleteDoc,
  query,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { auditLog } from "./auditService";
import { emailKey } from "../utils/people";

const ideasRef = collection(db, "ideas");

export const IDEA_CATEGORIES = [
  { value: "improvement", label: "Improvement" },
  { value: "innovation", label: "Innovation" },
  { value: "change", label: "Change" },
];

export const IDEA_AREAS = [
  { value: "process", label: "Process" },
  { value: "product", label: "Product / Service" },
  { value: "tooling", label: "Tooling / Systems" },
  { value: "clients", label: "Clients" },
  { value: "finance", label: "Finance" },
  { value: "team", label: "Team / Culture" },
  { value: "other", label: "Other" },
];

export async function createIdea(data, actor) {
  const ref = await addDoc(ideasRef, {
    title: data.title.trim(),
    category: data.category || "improvement",
    area: data.area || "other",
    problem: data.problem.trim(),
    proposal: data.proposal.trim(),
    benefit: data.benefit.trim(),
    authorEmail: emailKey(actor?.email),
    authorName: actor?.name || "Someone",
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function listIdeas() {
  const snap = await getDocs(query(ideasRef, orderBy("createdAt", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Remove an idea after the review meeting, recording the outcome.
export async function closeIdea(idea, { outcome, meetingDate, note }, actor) {
  await deleteDoc(doc(db, "ideas", idea.id));
  await auditLog({
    action: "idea-closed",
    module: "improvements",
    user: actor?.email || "unknown",
    details: `"${idea.title}" (${idea.category}) by ${idea.authorName} — ${outcome} at review ${meetingDate}${note ? ": " + note : ""}`,
  });
}

// First Friday of the month that contains `from`, or of the next month if
// that Friday has passed. Returns a Date at 00:00.
export function nextReviewDate(from = new Date()) {
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let offset = 0; offset < 2; offset++) {
    const first = new Date(today.getFullYear(), today.getMonth() + offset, 1);
    const shift = (5 - first.getDay() + 7) % 7; // 5 = Friday
    const friday = new Date(first.getFullYear(), first.getMonth(), 1 + shift);
    if (friday >= today) return friday;
  }
  return today;
}

// Most recent first Friday on or before today.
export function lastReviewDate(from = new Date()) {
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  for (let offset = 0; offset > -2; offset--) {
    const first = new Date(today.getFullYear(), today.getMonth() + offset, 1);
    const shift = (5 - first.getDay() + 7) % 7;
    const friday = new Date(first.getFullYear(), first.getMonth(), 1 + shift);
    if (friday <= today) return friday;
  }
  return today;
}
