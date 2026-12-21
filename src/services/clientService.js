// src/services/clientService.js
// Firestore operations for the Clients module.
//
// Dec 2026: clients carry every Leads detail too. Old clients (created before
// this) still work — the new fields are simply empty.
//
// Record shape (collection "clients"):
//   companyName, primaryContact, email, address, website, status, notes
//   phone           text version of phones ("082 123 4567 (Mobile) / ...") —
//                   kept for Search, exports and older screens
//   type            "company" | "person"
//   contactRole, location
//   phones          [{ label, number }]  — 1 to 3
//   projects        ["Website", "CRM", ...]
//   priority        high | medium | low | ""
//   assignedTo      account manager's lower-cased email ("" = none)
//   source, value (rands | null), followUpDate ("YYYY-MM-DD" | "")
//   leadId          the lead this client was converted from (if any)
//   leadHistory     copy of the lead's activity log at conversion / last sync
//   convertedAt, createdBy, createdAt, updatedAt

import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  where,
  limit,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { LEADS_COLLECTION, PROJECT_TYPES } from "../content/leadsConfig";
import { normalizeLocation } from "../utils/leads";
import { emailKey } from "../utils/people";

const clientsRef = collection(db, "clients");

function str(v) {
  return String(v ?? "").trim();
}

function phonesText(phones) {
  return phones.map((p) => (p.label ? `${p.number} (${p.label})` : p.number)).join(" / ");
}

// Turn form / lead data into the stored client fields.
function cleanClient(data) {
  const phones = Array.isArray(data.phones)
    ? data.phones
        .map((p) => ({ label: p.label || "Mobile", number: str(p.number) }))
        .filter((p) => p.number)
    : [];
  const raw = data.value;
  const value = raw === "" || raw === null || raw === undefined ? null : Number(raw);

  return {
    companyName: str(data.companyName),
    primaryContact: str(data.primaryContact),
    email: str(data.email),
    phone: phones.length ? phonesText(phones) : str(data.phone),
    address: str(data.address),
    website: str(data.website),
    status: data.status || "lead",
    notes: str(data.notes),
    type: data.type === "person" ? "person" : "company",
    contactRole: data.type === "person" ? "" : str(data.contactRole),
    location: normalizeLocation(data.location || ""),
    phones,
    projects: (data.projects || []).filter((p) => PROJECT_TYPES.includes(p)),
    priority: data.priority || "",
    assignedTo: emailKey(data.assignedTo),
    source: str(data.source),
    value: Number.isFinite(value) ? value : null,
    followUpDate: data.followUpDate || "",
  };
}

// Every Leads detail, mapped onto client fields.
export function clientFieldsFromLead(lead) {
  const isPerson = lead.type === "person";
  return {
    companyName: lead.name || "",
    type: isPerson ? "person" : "company",
    primaryContact: isPerson ? lead.name || "" : lead.contactPerson || "",
    contactRole: lead.contactRole || "",
    location: lead.location || "",
    email: lead.email || "",
    phones: lead.phones || [],
    website: lead.website || "",
    projects: lead.projects || [],
    priority: lead.priority || "",
    assignedTo: lead.assignedTo || "",
    source: lead.source || "",
    value: lead.value ?? null,
    followUpDate: lead.followUpDate || "",
  };
}

export async function createClient(data, createdBy) {
  const record = {
    ...cleanClient(data),
    createdBy: createdBy || null,
    createdAt: serverTimestamp(),
  };
  if (data.leadId) {
    record.leadId = data.leadId;
    record.leadHistory = data.leadHistory || [];
    record.convertedAt = serverTimestamp();
  }
  const docRef = await addDoc(clientsRef, record);
  return docRef.id;
}

export async function listClients() {
  const q = query(clientsRef, orderBy("companyName"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Edit form save. Never touches leadId / leadHistory.
export async function updateClient(id, data) {
  const ref = doc(db, "clients", id);
  await updateDoc(ref, {
    ...cleanClient(data),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteClient(id) {
  const ref = doc(db, "clients", id);
  await deleteDoc(ref);
}

// ---------------- Link to Leads ----------------

// The lead a client came from: by leadId, or (older conversions) by the
// lead's clientId. Returns null if none. Needs Leads access
// (admin / manager / marketing).
export async function findLeadForClient(client) {
  if (client.leadId) {
    const snap = await getDoc(doc(db, LEADS_COLLECTION, client.leadId));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  }
  const q = query(collection(db, LEADS_COLLECTION), where("clientId", "==", client.id), limit(1));
  const snap = await getDocs(q);
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
}

// Copy every Leads detail (and the lead's history) onto the client.
// Keeps the client's own status, address and notes.
export async function syncClientFromLead(client, lead) {
  const merged = {
    ...client,
    ...clientFieldsFromLead(lead),
    status: client.status,
    address: client.address,
    notes: client.notes,
  };
  await updateDoc(doc(db, "clients", client.id), {
    ...cleanClient(merged),
    leadId: lead.id,
    leadHistory: lead.activity || [],
    convertedAt: client.convertedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}
