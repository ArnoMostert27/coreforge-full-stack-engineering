// src/utils/clientExport.js
// Exports every client, with their contracts and linked projects, as:
//   - CSV  (opens in Excel / Google Sheets — for importing elsewhere)
//   - PDF  (readable handover document)
// Read-only: nothing in CoreForge is changed or deleted.
// Dec 2026: includes every Leads detail (type, role, location, all numbers,
// projects, priority, account manager, source, value, follow-up) and the
// notes from the lead history. Value is left out for view-only roles.

import { jsPDF } from "jspdf";
import { listClients } from "../services/clientService";
import { listContracts } from "../services/contractService";
import { listProjects } from "../services/projectService";
import { toDisplay } from "./dates";
import { nameForEmail } from "./people";
import { PRIORITY_MAP } from "../content/leadsConfig";

const STATUS = { lead: "Lead", active: "Active", inactive: "Inactive" };

function money(value, currency) {
  const n = Number(value) || 0;
  return (currency || "ZAR") + " " + n.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// toDisplay shows "—" for an empty date; exports want an empty cell instead.
function day(v) {
  const s = toDisplay(v);
  return s === "—" ? "" : s;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function phonesOf(c) {
  if (c.phones && c.phones.length) return c.phones.map((p) => `${p.number} (${p.label})`).join("; ");
  return c.phone || "";
}

function leadNotes(c) {
  return (c.leadHistory || [])
    .filter((a) => a.type === "note")
    .map((a) => a.text)
    .join(" | ");
}

// One row per client with everything attached.
// options.directory: team directory (for account manager names)
// options.includeValue: false hides the rand value (view-only roles)
export async function buildClientExport({ directory = [], includeValue = true } = {}) {
  const [clients, contracts, projects] = await Promise.all([listClients(), listContracts(), listProjects()]);
  const projectName = (id) => projects.find((p) => p.id === id)?.name || "";

  return clients.map((c) => {
    const own = contracts.filter((k) => k.clientId === c.id);
    return {
      companyName: c.companyName || "",
      type: c.type === "person" ? "Person" : "Company",
      primaryContact: c.primaryContact || "",
      contactRole: c.contactRole || "",
      location: c.location || "",
      email: c.email || "",
      phone: phonesOf(c),
      projects: (c.projects || []).join("; "),
      priority: PRIORITY_MAP[c.priority] ? PRIORITY_MAP[c.priority].label : "",
      manager: c.assignedTo ? nameForEmail(directory, c.assignedTo) : "",
      source: c.source || "",
      value: includeValue && c.value !== null && c.value !== undefined ? money(c.value, "ZAR") : "",
      followUp: c.followUpDate || "",
      fromLead: c.leadId ? "Yes" : "",
      leadNotes: leadNotes(c),
      address: c.address || "",
      website: c.website || "",
      status: STATUS[c.status] || c.status || "",
      notes: c.notes || "",
      addedOn: day(c.createdAt),
      contracts: own.map((k) => ({
        number: k.contractNumber || "",
        status: k.status || "",
        start: day(k.startDate),
        end: day(k.endDate),
        renewal: day(k.renewalDate),
        value: money(k.value, k.currency),
        project: projectName(k.projectId),
        notes: k.notes || "",
      })),
    };
  });
}

// ---------- CSV ----------

function cell(v) {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportClientsCsv(rows) {
  const header = [
    "Client", "Type", "Primary contact", "Contact role", "Location", "Email", "Phone numbers", "Address", "Website",
    "Status", "Project types", "Priority", "Account manager", "Source", "Value", "Next follow-up",
    "Notes", "Lead notes", "From lead", "Added on",
    "Contracts", "Contract details", "Projects",
  ];
  const lines = rows.map((r) => [
    r.companyName, r.type, r.primaryContact, r.contactRole, r.location, r.email, r.phone, r.address, r.website,
    r.status, r.projects, r.priority, r.manager, r.source, r.value, r.followUp,
    r.notes, r.leadNotes, r.fromLead, r.addedOn,
    r.contracts.length,
    r.contracts.map((k) => `${k.number} (${k.status}, ${k.start || "?"} to ${k.end || "?"}, ${k.value})`).join("; "),
    Array.from(new Set(r.contracts.map((k) => k.project).filter(Boolean))).join("; "),
  ].map(cell).join(","));
  // BOM so Excel reads names with accents correctly.
  const csv = "﻿" + [header.map(cell).join(","), ...lines].join("\r\n");
  download(new Blob([csv], { type: "text/csv;charset=utf-8" }), `CoreForge clients ${today()}.csv`);
}

// ---------- PDF ----------

export function exportClientsPdf(rows) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 15;
  let y = M;

  function ensure(space) {
    if (y + space > H - M) {
      doc.addPage();
      y = M;
    }
  }

  function line(label, value) {
    if (!value) return;
    const text = doc.splitTextToSize(String(value), W - M * 2 - 38);
    ensure(text.length * 5 + 1);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(90);
    doc.text(label, M, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(20);
    doc.text(text, M + 38, y);
    y += text.length * 5;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(20);
  doc.text("Client records", M, y + 4);
  y += 11;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(90);
  doc.text(`Exported from CoreForge on ${today()} · ${rows.length} client${rows.length === 1 ? "" : "s"}`, M, y);
  y += 10;

  rows.forEach((r, i) => {
    ensure(24);
    doc.setDrawColor(200);
    doc.line(M, y, W - M, y);
    y += 7;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(20);
    doc.text(`${i + 1}. ${r.companyName || "(no name)"}`, M, y);
    y += 7;

    line("Type", r.type);
    line("Primary contact", r.contactRole ? `${r.primaryContact} (${r.contactRole})` : r.primaryContact);
    line("Location", r.location);
    line("Email", r.email);
    line("Phone", r.phone);
    line("Address", r.address);
    line("Website", r.website);
    line("Status", r.status);
    line("Project types", r.projects);
    line("Priority", r.priority);
    line("Account manager", r.manager);
    line("Source", r.source);
    line("Value", r.value);
    line("Next follow-up", r.followUp);
    line("Added on", r.addedOn);
    line("Notes", r.notes);
    line("Lead notes", r.leadNotes);

    r.contracts.forEach((k) => {
      y += 2;
      line("Contract", `${k.number} · ${k.status}`);
      line("Period", `${k.start || "?"} to ${k.end || "?"}${k.renewal ? ` (renewal ${k.renewal})` : ""}`);
      line("Value", k.value);
      line("Project", k.project);
      line("Contract notes", k.notes);
    });
    y += 4;
  });

  doc.save(`CoreForge clients ${today()}.pdf`);
}
