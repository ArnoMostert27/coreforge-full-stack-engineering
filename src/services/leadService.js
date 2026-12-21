// src/services/leadService.js
// Firestore operations for the Leads module.
//
// Record shape (collection "leads"):
//   type            "company" | "person"
//   name / nameLower
//   contactPerson, contactRole     (companies only)
//   location        free text, normalised ("Sedgefield")
//   email
//   phones          [{ label, number }]  — 1 to 3
//   website
//   projects        ["Website", "CRM", ...]
//   priority        high | medium | low
//   status          new | contacted | replied | in_conversation | won | not_interested
//   assignedTo      team member's lower-cased email ("" = unassigned)
//   source, value (rands, number | null), followUpDate ("YYYY-MM-DD" | "")
//   activity        [{ id, type, text, byName, byEmail, at }]  — newest last
//   clientId        set once converted to a client
//   createdAt, updatedAt, statusChangedAt, lastContactedAt
//   createdByEmail, createdByName
//
// Every function takes `actor` from useActor(): { uid, email, name, role }.

import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase";
import { CONTACT_STATUSES, LEADS_COLLECTION, PROJECT_TYPES, STATUS_MAP } from "../content/leadsConfig";
import { formatDate, normalizeLocation } from "../utils/leads";
import { emailKey } from "../utils/people";
import { auditLog } from "./auditService";
import { notify } from "./activityService";
import { createClient } from "./clientService";

const leadsRef = collection(db, LEADS_COLLECTION);

function leadDoc(id) {
  return doc(db, LEADS_COLLECTION, id);
}

function makeEntry(actor, type, text) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    text,
    byName: actor?.name || "Someone",
    byEmail: emailKey(actor?.email) || null,
    at: Timestamp.now(),
  };
}

function statusEntry(actor, from, to) {
  const a = STATUS_MAP[from] ? STATUS_MAP[from].label : "—";
  const b = STATUS_MAP[to] ? STATUS_MAP[to].label : to;
  return makeEntry(actor, "status", `Status: ${a} → ${b}`);
}

// ---- Clean form data before saving ----
function cleanLead(data) {
  const raw = data.value;
  const value = raw === "" || raw === null || raw === undefined ? null : Number(raw);
  const isPerson = data.type === "person";
  return {
    type: isPerson ? "person" : "company",
    name: (data.name || "").trim(),
    nameLower: (data.name || "").trim().toLowerCase(),
    contactPerson: isPerson ? "" : (data.contactPerson || "").trim(),
    contactRole: isPerson ? "" : (data.contactRole || "").trim(),
    location: normalizeLocation(data.location || ""),
    email: emailKey(data.email),
    phones: (data.phones || [])
      .map((p) => ({ label: p.label || "Mobile", number: (p.number || "").trim() }))
      .filter((p) => p.number),
    website: (data.website || "").trim(),
    projects: (data.projects || []).filter((p) => PROJECT_TYPES.includes(p)),
    priority: data.priority || "medium",
    status: STATUS_MAP[data.status] ? data.status : "new",
    assignedTo: emailKey(data.assignedTo),
    source: data.source || "",
    value: Number.isFinite(value) ? value : null,
    followUpDate: data.followUpDate || "",
  };
}

const FIELD_LABELS = {
  type: "type",
  name: "name",
  contactPerson: "contact person",
  contactRole: "contact role",
  location: "location",
  email: "email",
  phones: "contact numbers",
  website: "website",
  projects: "projects",
  priority: "priority",
  assignedTo: "assigned to",
  source: "source",
  value: "estimated value",
  followUpDate: "follow-up date",
};

function same(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

// Tell someone a lead was assigned to them (in-app only, never emailed).
function notifyAssignee(actor, lead, assigneeEmail) {
  if (!assigneeEmail || assigneeEmail === emailKey(actor?.email)) return;
  notify({
    type: "lead",
    title: "Lead assigned to you",
    description: `${actor?.name || "Someone"} assigned ${lead.name}${lead.location ? " (" + lead.location + ")" : ""} to you.`,
    link: "/leads",
    actor,
    recipients: [assigneeEmail],
  });
}

// ---------------- Read ----------------

// Live list, newest first. Returns an unsubscribe function.
export function subscribeLeads(onData, onError) {
  const q = query(leadsRef, orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })));
    },
    (err) => {
      console.error("Leads feed failed:", err);
      if (onError) onError(err);
    }
  );
}

// ---------------- Create ----------------

export async function createLead(data, initialNote, actor) {
  const clean = cleanLead(data);
  const activity = [makeEntry(actor, "created", `Lead created as ${STATUS_MAP[clean.status].label}`)];
  const note = (initialNote || "").trim();
  if (note) activity.push(makeEntry(actor, "note", note));

  const ref = await addDoc(leadsRef, {
    ...clean,
    activity,
    clientId: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    statusChangedAt: serverTimestamp(),
    lastContactedAt: CONTACT_STATUSES.includes(clean.status) ? serverTimestamp() : null,
    createdByEmail: emailKey(actor?.email) || null,
    createdByName: actor?.name || "Someone",
  });

  auditLog({ action: "create", module: "leads", user: actor?.email, details: `Lead created: ${clean.name}` });
  notifyAssignee(actor, clean, clean.assignedTo);
  return ref.id;
}

// ---------------- Update (edit form) ----------------

export async function updateLead(lead, data, actor) {
  const clean = cleanLead(data);
  const entries = [];
  const patch = {};

  const changed = Object.keys(FIELD_LABELS).filter((k) => !same(clean[k], lead[k] ?? (k === "value" ? null : "")));
  changed.forEach((k) => {
    patch[k] = clean[k];
  });
  if (changed.includes("name")) patch.nameLower = clean.nameLower;
  if (changed.length) {
    entries.push(makeEntry(actor, "edit", `Updated ${changed.map((k) => FIELD_LABELS[k]).join(", ")}`));
  }

  if (clean.status !== lead.status) {
    patch.status = clean.status;
    patch.statusChangedAt = serverTimestamp();
    if (CONTACT_STATUSES.includes(clean.status)) patch.lastContactedAt = serverTimestamp();
    entries.push(statusEntry(actor, lead.status, clean.status));
  }

  if (!entries.length) return;
  patch.updatedAt = serverTimestamp();
  patch.activity = arrayUnion(...entries);
  await updateDoc(leadDoc(lead.id), patch);

  if (changed.includes("assignedTo")) notifyAssignee(actor, clean, clean.assignedTo);
}

// ---------------- Status ----------------

export async function changeStatus(lead, newStatus, actor) {
  if (!STATUS_MAP[newStatus] || lead.status === newStatus) return;
  const patch = {
    status: newStatus,
    statusChangedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    activity: arrayUnion(statusEntry(actor, lead.status, newStatus)),
  };
  if (CONTACT_STATUSES.includes(newStatus)) patch.lastContactedAt = serverTimestamp();
  await updateDoc(leadDoc(lead.id), patch);
}

// ---------------- Follow-up ----------------

export async function setFollowUp(lead, isoDate, actor) {
  if ((lead.followUpDate || "") === (isoDate || "")) return;
  const text = isoDate ? `Follow-up set for ${formatDate(isoDate)}` : "Follow-up cleared";
  await updateDoc(leadDoc(lead.id), {
    followUpDate: isoDate || "",
    updatedAt: serverTimestamp(),
    activity: arrayUnion(makeEntry(actor, "followup", text)),
  });
}

// ---------------- Notes ----------------

export async function addNote(lead, text, actor) {
  const t = (text || "").trim();
  if (!t) return;
  await updateDoc(leadDoc(lead.id), {
    updatedAt: serverTimestamp(),
    activity: arrayUnion(makeEntry(actor, "note", t)),
  });
}

// ---------------- Contact actions ----------------

// channel: "email" | "call" | "whatsapp"
// markContacted moves a New lead to Contacted in the same write.
export async function logContact(lead, channel, text, actor, markContacted = false) {
  const entries = [makeEntry(actor, channel, text)];
  const patch = {
    lastContactedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (markContacted && lead.status === "new") {
    patch.status = "contacted";
    patch.statusChangedAt = serverTimestamp();
    entries.push(statusEntry(actor, "new", "contacted"));
  }
  patch.activity = arrayUnion(...entries);
  await updateDoc(leadDoc(lead.id), patch);
}

// ---------------- Convert to client ----------------

// Creates a record in Clients (status Active) and links it to the lead.
// The lead is marked Won if it isn't already.
export async function convertToClient(lead, actor) {
  if (lead.clientId) return lead.clientId;

  const phones = (lead.phones || []).map((p) => `${p.number} (${p.label})`).join(" / ");
  const notes = [
    "Converted from Leads.",
    lead.projects && lead.projects.length ? `Projects: ${lead.projects.join(", ")}.` : "",
    lead.source ? `Source: ${lead.source}.` : "",
    lead.contactRole ? `Contact role: ${lead.contactRole}.` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const clientId = await createClient(
    {
      companyName: lead.name || "",
      primaryContact: lead.type === "person" ? lead.name || "" : lead.contactPerson || "",
      email: lead.email || "",
      phone: phones,
      address: lead.location || "",
      website: lead.website || "",
      status: "active",
      notes,
    },
    actor?.uid
  );

  const entries = [makeEntry(actor, "client", "Converted to client")];
  const patch = { clientId, updatedAt: serverTimestamp() };
  if (lead.status !== "won") {
    patch.status = "won";
    patch.statusChangedAt = serverTimestamp();
    entries.unshift(statusEntry(actor, lead.status, "won"));
  }
  patch.activity = arrayUnion(...entries);
  await updateDoc(leadDoc(lead.id), patch);

  auditLog({ action: "convert", module: "leads", user: actor?.email, details: `Lead converted to client: ${lead.name}` });
  return clientId;
}

// ---------------- CSV import ----------------

// items: [{ data, note }] already checked by mapCsvToLeads.
// Saved in batches (one write per 400 leads), one audit entry for the import.
export async function importLeads(items, actor, fileName = "CSV") {
  const CHUNK = 400;
  let saved = 0;
  for (let start = 0; start < items.length; start += CHUNK) {
    const batch = writeBatch(db);
    items.slice(start, start + CHUNK).forEach(({ data, note }) => {
      const clean = cleanLead(data);
      const activity = [makeEntry(actor, "created", `Imported from ${fileName} as ${STATUS_MAP[clean.status].label}`)];
      const n = (note || "").trim();
      if (n) activity.push(makeEntry(actor, "note", n));
      batch.set(doc(leadsRef), {
        ...clean,
        activity,
        clientId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        statusChangedAt: serverTimestamp(),
        lastContactedAt: CONTACT_STATUSES.includes(clean.status) ? serverTimestamp() : null,
        createdByEmail: emailKey(actor?.email) || null,
        createdByName: actor?.name || "Someone",
      });
    });
    await batch.commit();
    saved += Math.min(CHUNK, items.length - start);
  }
  auditLog({ action: "import", module: "leads", user: actor?.email, details: `Imported ${saved} leads from ${fileName}` });
  return saved;
}

// ---------------- Delete (admins only) ----------------

export async function deleteLead(lead, actor) {
  await deleteDoc(leadDoc(lead.id));
  auditLog({ action: "delete", module: "leads", user: actor?.email, details: `Lead deleted: ${lead.name}` });
}
