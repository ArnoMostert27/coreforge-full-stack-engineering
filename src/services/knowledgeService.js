// src/services/knowledgeService.js
// Knowledge Base: company manuals and how-to articles (Dec 2026).
//
// Flow:
//   • Anyone writes an article → it is saved as "pending".
//   • An admin reviews it: Approve (published to everyone) or Send back
//     (status "rejected" with a note). The author can edit and resubmit.
//   • Admins can publish their own articles directly.
//
// Who can read what (enforced by the Firestore rules):
//   • Approved articles: everyone on the team.
//   • Pending / sent-back articles: the author and admins.
//
// Collection "kbArticles":
//   title, category, summary, body, tags,
//   status            pending | approved | rejected
//   authorEmail (lower-case), authorName
//   reviewNote, reviewedByEmail, reviewedByName, reviewedAt
//   createdAt, updatedAt, submittedAt, publishedAt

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

const kbRef = collection(db, "kbArticles");

export const KB_CATEGORIES = [
  { value: "coreforge", label: "Using CoreForge" },
  { value: "clients", label: "Clients & Sales" },
  { value: "github", label: "GitHub & Code" },
  { value: "deploy", label: "Vercel & Deployment" },
  { value: "firebase", label: "Firebase" },
  { value: "process", label: "Company Processes" },
  { value: "tools", label: "Other Tools" },
];

export function kbCategoryLabel(v) {
  return KB_CATEGORIES.find((c) => c.value === v)?.label || "Other";
}

function clean(v) {
  return String(v || "").trim();
}

function content(data) {
  return {
    title: clean(data.title),
    category: data.category || "coreforge",
    summary: clean(data.summary),
    body: String(data.body || "").replace(/\s+$/, ""),
    tags: clean(data.tags),
  };
}

function millis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  const d = new Date(ts);
  return isNaN(d) ? 0 : d.getTime();
}

function newestFirst(a, b) {
  return millis(b.updatedAt || b.createdAt) - millis(a.updatedAt || a.createdAt);
}

function rows(snapshot) {
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Admins: everything. Everyone else: approved articles + their own.
// (Each query must match the Firestore rule, or Firestore refuses it.)
export async function listArticles({ isAdmin, email }) {
  if (isAdmin) {
    return rows(await getDocs(kbRef)).sort(newestFirst);
  }
  const me = clean(email).toLowerCase();
  const [approved, mine] = await Promise.all([
    getDocs(query(kbRef, where("status", "==", "approved"))),
    me ? getDocs(query(kbRef, where("authorEmail", "==", me))) : Promise.resolve({ docs: [] }),
  ]);
  const byId = new Map();
  [...rows(approved), ...rows(mine)].forEach((a) => byId.set(a.id, a));
  return Array.from(byId.values()).sort(newestFirst);
}

// New article. Admins may publish straight away; everyone else submits for review.
export async function createArticle(data, actor, { publish = false } = {}) {
  const now = serverTimestamp();
  const ref = await addDoc(kbRef, {
    ...content(data),
    status: publish ? "approved" : "pending",
    authorEmail: clean(actor?.email).toLowerCase(),
    authorName: actor?.name || actor?.email || "",
    reviewNote: "",
    createdAt: now,
    updatedAt: now,
    submittedAt: now,
    ...(publish
      ? {
          reviewedByEmail: clean(actor?.email).toLowerCase(),
          reviewedByName: actor?.name || "",
          reviewedAt: now,
          publishedAt: now,
        }
      : {}),
  });
  return ref.id;
}

// Author edits their own pending / sent-back article → back in the review queue.
export async function resubmitArticle(id, data) {
  await updateDoc(doc(db, "kbArticles", id), {
    ...content(data),
    status: "pending",
    updatedAt: serverTimestamp(),
    submittedAt: serverTimestamp(),
  });
}

// Admin edits any article; its status stays as it was.
export async function adminUpdateArticle(id, data) {
  await updateDoc(doc(db, "kbArticles", id), {
    ...content(data),
    updatedAt: serverTimestamp(),
  });
}

export async function approveArticle(id, reviewer) {
  await updateDoc(doc(db, "kbArticles", id), {
    status: "approved",
    reviewNote: "",
    reviewedByEmail: clean(reviewer?.email).toLowerCase(),
    reviewedByName: reviewer?.name || "",
    reviewedAt: serverTimestamp(),
    publishedAt: serverTimestamp(),
  });
}

// Send back to the author with a reason (also used to unpublish).
export async function sendBackArticle(id, reviewer, note) {
  await updateDoc(doc(db, "kbArticles", id), {
    status: "rejected",
    reviewNote: clean(note),
    reviewedByEmail: clean(reviewer?.email).toLowerCase(),
    reviewedByName: reviewer?.name || "",
    reviewedAt: serverTimestamp(),
  });
}

export async function deleteArticle(id) {
  await deleteDoc(doc(db, "kbArticles", id));
}
