// src/services/accountService.js
// Firestore operations for the Accounts module (platform logins, links).
//
// Access (Dec 2026):
//   • Admins see and manage every entry.
//   • Each entry has `sharedWith`: a list of lower-cased team emails. Those
//     people (non-admins) can VIEW that entry, including its password. They
//     can't add, edit or delete anything.
//   • The Firestore rules enforce this: a non-admin can only read an entry
//     whose `sharedWith` contains their own sign-in email.

import {
  collection,
  doc,
  addDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";

const accountsRef = collection(db, "accounts");

function clean(v) {
  return (v || "").trim();
}

// Unique, lower-cased, non-empty emails.
function cleanEmails(list) {
  return Array.from(
    new Set((list || []).map((e) => String(e || "").trim().toLowerCase()).filter(Boolean))
  );
}

function payload(data) {
  return {
    platform: clean(data.platform),
    category: data.category || "other",
    accountLabel: clean(data.accountLabel),
    url: clean(data.url),
    username: clean(data.username),
    email: clean(data.email),
    password: clean(data.password),
    twoFactor: clean(data.twoFactor),
    owner: clean(data.owner),
    links: clean(data.links),
    notes: clean(data.notes),
    sharedWith: cleanEmails(data.sharedWith),
  };
}

function byPlatform(a, b) {
  return (a.platform || "").localeCompare(b.platform || "");
}

// Admins: every entry. Everyone else: only entries shared with their email.
// (The non-admin query must match the Firestore rule, or Firestore refuses it.)
export async function listAccounts({ isAdmin, email }) {
  if (isAdmin) {
    const snapshot = await getDocs(query(accountsRef, orderBy("platform")));
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  const me = String(email || "").trim().toLowerCase();
  if (!me) return [];
  const snapshot = await getDocs(query(accountsRef, where("sharedWith", "array-contains", me)));
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byPlatform);
}

export async function createAccount(data, createdBy) {
  const docRef = await addDoc(accountsRef, {
    ...payload(data),
    createdBy: createdBy || null,
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateAccount(id, data) {
  const ref = doc(db, "accounts", id);
  await updateDoc(ref, {
    ...payload(data),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteAccount(id) {
  await deleteDoc(doc(db, "accounts", id));
}
