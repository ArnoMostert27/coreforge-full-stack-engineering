// src/services/adminUserService.js
// Manage Firestore user records (role, status, responsibilities, notes). Auth
// accounts are created separately in the Firebase console (V1 login model).
//
// One person can have two records: the one created here (random id) and the
// one created on their first login (users/{auth uid}). The Firestore rules and
// the app's menus read the LOGIN record. So whenever an admin sets a role or
// status here, it is copied to every record with the same email. That way
// "make Ruan a manager" or "set Herbert inactive" always takes effect,
// whichever row was edited.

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
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase";

const usersRef = collection(db, "users");

function clean(v) {
  return (v || "").trim();
}

export async function listAllUsers() {
  const q = query(usersRef, orderBy("email"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Copy role + status to every other record with this email.
// Checks the email as typed and lower-cased (login records store it lower-case).
async function syncAccess(email, role, status, exceptId) {
  const typed = clean(email);
  if (!typed) return;
  const variants = Array.from(new Set([typed, typed.toLowerCase()]));

  const ids = new Set();
  for (const value of variants) {
    const snap = await getDocs(query(usersRef, where("email", "==", value)));
    snap.docs.forEach((d) => {
      if (d.id !== exceptId) ids.add(d.id);
    });
  }
  if (ids.size === 0) return;

  const batch = writeBatch(db);
  ids.forEach((id) => {
    batch.update(doc(db, "users", id), { role, status, updatedAt: serverTimestamp() });
  });
  await batch.commit();
}

// Create a user record (not an Auth account).
// New people are normal users (developer) unless an admin picks another role.
export async function createUserRecord(data, createdBy) {
  const displayName = `${clean(data.firstName)} ${clean(data.lastName)}`.trim();
  const role = data.role || "developer";
  const status = data.status || "active";
  const docRef = await addDoc(usersRef, {
    firstName: clean(data.firstName),
    lastName: clean(data.lastName),
    displayName,
    email: clean(data.email),
    notifyEmail: clean(data.notifyEmail).toLowerCase(),
    role,
    status,
    responsibilities: clean(data.responsibilities),
    notes: clean(data.notes),
    createdBy: createdBy || null,
    createdAt: serverTimestamp(),
  });
  // If they have already logged in, their login record gets the same access.
  await syncAccess(data.email, role, status, docRef.id);
  return docRef.id;
}

export async function updateUserRecord(id, data) {
  const displayName = `${clean(data.firstName)} ${clean(data.lastName)}`.trim();
  const role = data.role || "developer";
  const status = data.status || "active";
  const ref = doc(db, "users", id);
  await updateDoc(ref, {
    firstName: clean(data.firstName),
    lastName: clean(data.lastName),
    displayName,
    email: clean(data.email),
    notifyEmail: clean(data.notifyEmail).toLowerCase(),
    role,
    status,
    responsibilities: clean(data.responsibilities),
    notes: clean(data.notes),
    updatedAt: serverTimestamp(),
  });
  await syncAccess(data.email, role, status, id);
}

export async function deleteUserRecord(id) {
  await deleteDoc(doc(db, "users", id));
}
