// src/utils/leadsCsv.js
// Leads CSV import / export (Dec 2026). No extra packages.
//
// Export: the leads currently shown (filters + sort apply), one row per lead.
// Template: the same columns with no rows, ready to fill in Excel / Sheets.
// Import: reads a CSV (comma or semicolon), maps the columns by name,
//         checks every row and flags duplicates before anything is saved.
//
// Columns (export and import use the same names, so a file round-trips):
//   Type, Name, Contact person, Contact role, Location, Email,
//   Phone 1, Phone 1 label, Phone 2, Phone 2 label, Phone 3, Phone 3 label,
//   Website, Projects, Priority, Status, Assigned to, Assigned email,
//   Source, Estimated value, Follow-up date, Notes
// Export only (ignored on import): Last contacted, Added, Added by

import {
  LEAD_SOURCES,
  LEAD_STATUSES,
  MAX_PHONES,
  PHONE_LABELS,
  PRIORITIES,
  PROJECT_TYPES,
  STATUS_MAP,
  PRIORITY_MAP,
} from "../content/leadsConfig";
import { assigneeName, findDuplicates, normalizeLocation, toISODate } from "./leads";
import { toDate } from "./dates";
import { emailKey } from "./people";

export const MAX_IMPORT_ROWS = 500;

const IMPORT_COLUMNS = [
  "Type",
  "Name",
  "Contact person",
  "Contact role",
  "Location",
  "Email",
  "Phone 1",
  "Phone 1 label",
  "Phone 2",
  "Phone 2 label",
  "Phone 3",
  "Phone 3 label",
  "Website",
  "Projects",
  "Priority",
  "Status",
  "Assigned to",
  "Assigned email",
  "Source",
  "Estimated value",
  "Follow-up date",
  "Notes",
];

const EXPORT_ONLY = ["Last contacted", "Added", "Added by"];

// ---------------- Writing ----------------

function cell(v) {
  const s = String(v ?? "");
  return /[",;\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function toCsv(rows) {
  // BOM so Excel reads accents correctly; CRLF line ends for Excel.
  return "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

function download(text, filename) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isoDay(v) {
  const d = toDate(v);
  return d ? toISODate(d) : "";
}

function notesText(lead) {
  return (lead.activity || [])
    .filter((a) => a.type === "note")
    .map((a) => a.text)
    .join(" | ");
}

export function exportLeadsCsv(leads, directory) {
  const header = [...IMPORT_COLUMNS, ...EXPORT_ONLY];
  const rows = leads.map((l) => {
    const phones = l.phones || [];
    const phoneCells = [];
    for (let i = 0; i < MAX_PHONES; i++) {
      phoneCells.push(phones[i] ? phones[i].number : "", phones[i] ? phones[i].label : "");
    }
    return [
      l.type === "person" ? "Person" : "Company",
      l.name || "",
      l.contactPerson || "",
      l.contactRole || "",
      l.location || "",
      l.email || "",
      ...phoneCells,
      l.website || "",
      (l.projects || []).join("; "),
      PRIORITY_MAP[l.priority] ? PRIORITY_MAP[l.priority].label : "",
      STATUS_MAP[l.status] ? STATUS_MAP[l.status].label : "",
      l.assignedTo ? assigneeName(directory, l.assignedTo) : "",
      l.assignedTo || "",
      l.source || "",
      l.value === null || l.value === undefined ? "" : l.value,
      l.followUpDate || "",
      notesText(l),
      isoDay(l.lastContactedAt),
      isoDay(l.createdAt),
      l.createdByName || "",
    ];
  });
  download(toCsv([header, ...rows]), `coreforge-leads-${toISODate(new Date())}.csv`);
}

export function downloadLeadsTemplate() {
  download(toCsv([IMPORT_COLUMNS]), "coreforge-leads-template.csv");
}

// ---------------- Reading ----------------

// Comma or semicolon, picked from the header line (Excel in some regions
// saves with semicolons).
function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const commas = (firstLine.match(/,/g) || []).length;
  const semis = (firstLine.match(/;/g) || []).length;
  return semis > commas ? ";" : ",";
}

// RFC 4180 parser: quoted cells, "" escapes, new lines inside quotes.
export function parseCsv(input) {
  const text = String(input || "").replace(/^\uFEFF/, "");
  const delim = detectDelimiter(text);
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        value += ch;
      }
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(value);
      value = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else {
      value += ch;
    }
  }
  if (value !== "" || row.length) {
    row.push(value);
    rows.push(row);
  }
  // Drop fully empty lines.
  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
}

// ---------------- Mapping a row to a lead ----------------

function key(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Accepted header names → field. Matching ignores case, spaces and symbols.
const HEADER_ALIASES = {
  type: ["type", "companyorperson", "leadtype"],
  name: ["name", "companyname", "company", "fullname", "lead", "leadname"],
  contactPerson: ["contactperson", "contact", "primarycontact", "contactname"],
  contactRole: ["contactrole", "role", "position", "jobtitle", "theirrole"],
  location: ["location", "town", "city", "area", "place"],
  email: ["email", "emailaddress", "mail"],
  phone1: ["phone1", "phone", "number", "contactnumber", "mobile", "cell", "tel", "telephone"],
  phone1label: ["phone1label"],
  phone2: ["phone2", "number2", "contactnumber2"],
  phone2label: ["phone2label"],
  phone3: ["phone3", "number3", "contactnumber3"],
  phone3label: ["phone3label"],
  website: ["website", "web", "url", "site"],
  projects: ["projects", "project", "projecttype", "projecttypes"],
  priority: ["priority"],
  status: ["status", "stage"],
  assignedTo: ["assignedto", "assigned", "owner"],
  assignedEmail: ["assignedemail", "owneremail"],
  source: ["source", "leadsource"],
  value: ["estimatedvalue", "value", "estvalue", "amount", "dealvalue"],
  followUpDate: ["followupdate", "followup", "nextfollowup"],
  notes: ["notes", "note", "comments"],
};

function buildColumnMap(headerRow) {
  const map = {};
  const unknown = [];
  headerRow.forEach((h, idx) => {
    const k = key(h);
    if (!k) return;
    const field = Object.keys(HEADER_ALIASES).find((f) => HEADER_ALIASES[f].includes(k));
    if (field && map[field] === undefined) map[field] = idx;
    else if (!field && !EXPORT_ONLY.map(key).includes(k)) unknown.push(String(h).trim());
  });
  return { map, unknown };
}

function pickByLabel(list, raw) {
  const k = key(raw);
  if (!k) return null;
  return list.find((x) => key(x.id) === k || key(x.label) === k) || null;
}

function parseStatus(raw) {
  const k = key(raw);
  if (!k) return { value: "new" };
  if (["donotcontact", "dnc", "notinterested", "lost"].includes(k)) return { value: "not_interested" };
  const s = pickByLabel(LEAD_STATUSES, raw);
  return s ? { value: s.id } : { value: "new", warn: `Unknown status "${raw}" — set to New` };
}

function parsePriority(raw) {
  if (!String(raw || "").trim()) return { value: "medium" };
  const p = pickByLabel(PRIORITIES, raw);
  return p ? { value: p.id } : { value: "medium", warn: `Unknown priority "${raw}" — set to Medium` };
}

function parseType(raw) {
  const k = key(raw);
  if (!k) return "company";
  return ["person", "individual", "private"].includes(k) ? "person" : "company";
}

function parseProjects(raw) {
  const parts = String(raw || "")
    .split(/[;,/|]/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out = [];
  const unknown = [];
  parts.forEach((p) => {
    const match = PROJECT_TYPES.find((t) => key(t) === key(p) || key(t + "s") === key(p));
    if (match) {
      if (!out.includes(match)) out.push(match);
    } else unknown.push(p);
  });
  return { value: out, warn: unknown.length ? `Unknown project(s) skipped: ${unknown.join(", ")}` : "" };
}

function parseSource(raw) {
  const t = String(raw || "").trim();
  if (!t) return { value: "" };
  const match = LEAD_SOURCES.find((s) => key(s) === key(t));
  return match ? { value: match } : { value: "Other", warn: `Source "${t}" saved as Other` };
}

// "R 85 000", "85,000.00", "85000" → 85000
function parseValue(raw) {
  let t = String(raw || "").replace(/ZAR/i, "").replace(/[R\s\u00A0]/gi, "");
  if (!t) return { value: "" };
  if (/,\d{1,2}$/.test(t) && !t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else t = t.replace(/,/g, "");
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return { value: "", warn: `Value "${raw}" is not a number — left empty` };
  return { value: n };
}

// 2026-12-24, 2026/12/24, 24/12/2026, 24-12-2026 → "2026-12-24"
function parseDate(raw) {
  const t = String(raw || "").trim();
  if (!t) return { value: "" };
  let y;
  let m;
  let d;
  let match = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (match) [, y, m, d] = match;
  else {
    match = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (match) [, d, m, y] = match;
  }
  const date = match ? new Date(Number(y), Number(m) - 1, Number(d)) : null;
  if (!date || date.getMonth() !== Number(m) - 1) {
    return { value: "", warn: `Follow-up date "${t}" not understood — use YYYY-MM-DD` };
  }
  return { value: toISODate(date) };
}

// Excel drops the leading 0 from numbers like 0821234567.
function fixPhone(raw) {
  const t = String(raw || "").trim();
  if (!t) return "";
  if (/e\+/i.test(t)) return t; // flagged by the caller
  const digits = t.replace(/\D/g, "");
  if (/^\d+$/.test(t) && digits.length === 9 && /^[1-8]/.test(digits)) return "0" + digits;
  return t;
}

function parseAssignee(nameRaw, emailRaw, assignees) {
  const email = emailKey(emailRaw);
  if (email) {
    const byEmail = assignees.find((a) => a.email === email);
    if (byEmail) return { value: byEmail.email };
  }
  const name = String(nameRaw || "").trim();
  if (!name && !email) return { value: "" };
  const lower = name.toLowerCase();
  const byName =
    assignees.find((a) => a.email === emailKey(name)) ||
    assignees.find((a) => a.name.toLowerCase() === lower) ||
    assignees.find((a) => a.name.toLowerCase().split(" ")[0] === lower);
  if (byName) return { value: byName.email };
  return { value: "", warn: `"${name || email}" is not on the Leads team — left unassigned` };
}

// Returns { rows: [{ line, data, note, errors, warnings, duplicates }], unknownColumns, error }
export function mapCsvToLeads(text, { existingLeads, assignees }) {
  const table = parseCsv(text);
  if (table.length === 0) return { rows: [], unknownColumns: [], error: "The file is empty." };

  const { map, unknown } = buildColumnMap(table[0]);
  if (map.name === undefined || map.location === undefined) {
    return {
      rows: [],
      unknownColumns: unknown,
      error: "The file needs at least a “Name” and a “Location” column. Download the template to see every column.",
    };
  }

  const body = table.slice(1);
  if (body.length > MAX_IMPORT_ROWS) {
    return { rows: [], unknownColumns: unknown, error: `Too many rows (${body.length}). Import at most ${MAX_IMPORT_ROWS} at a time.` };
  }

  const get = (r, field) => (map[field] === undefined ? "" : String(r[map[field]] ?? "").trim());
  const accepted = [];
  const out = [];

  body.forEach((r, idx) => {
    const errors = [];
    const warnings = [];
    const take = (res) => {
      if (res.warn) warnings.push(res.warn);
      return res.value;
    };

    const type = parseType(get(r, "type"));
    const phones = [];
    for (let i = 1; i <= MAX_PHONES; i++) {
      const raw = get(r, "phone" + i);
      if (!raw) continue;
      if (/e\+/i.test(raw)) warnings.push(`Phone ${i} "${raw}" was changed by Excel — check the number`);
      const labelRaw = get(r, "phone" + i + "label");
      const label = PHONE_LABELS.find((l) => key(l) === key(labelRaw)) || PHONE_LABELS[phones.length] || "Other";
      phones.push({ label, number: fixPhone(raw) });
    }

    const email = get(r, "email");
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) warnings.push(`Email "${email}" looks wrong`);

    const data = {
      type,
      name: get(r, "name"),
      contactPerson: type === "person" ? "" : get(r, "contactPerson"),
      contactRole: type === "person" ? "" : get(r, "contactRole"),
      location: normalizeLocation(get(r, "location")),
      email,
      phones,
      website: get(r, "website"),
      projects: take(parseProjects(get(r, "projects"))),
      priority: take(parsePriority(get(r, "priority"))),
      status: take(parseStatus(get(r, "status"))),
      assignedTo: take(parseAssignee(get(r, "assignedTo"), get(r, "assignedEmail"), assignees)),
      source: take(parseSource(get(r, "source"))),
      value: take(parseValue(get(r, "value"))),
      followUpDate: take(parseDate(get(r, "followUpDate"))),
    };

    if (!data.name) errors.push("Name is missing");
    if (!data.location) errors.push("Location is missing");

    // Duplicates: against CoreForge and against earlier rows in this file.
    const duplicates = [];
    if (!errors.length) {
      findDuplicates(data, existingLeads, null).forEach((d) =>
        duplicates.push(`Already in CoreForge: ${d.lead.name} (${d.reasons.join(", ")})`)
      );
      findDuplicates(data, accepted, null).forEach((d) =>
        duplicates.push(`Same as row ${d.lead.line} in this file (${d.reasons.join(", ")})`)
      );
      accepted.push({ ...data, id: "row" + (idx + 2), line: idx + 2 });
    }

    out.push({ line: idx + 2, data, note: get(r, "notes"), errors, warnings, duplicates });
  });

  return { rows: out, unknownColumns: unknown, error: "" };
}
