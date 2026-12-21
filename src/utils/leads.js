// src/utils/leads.js
// Leads module — pure helpers (no Firebase writes here).
// Dates, phones (South Africa aware), duplicates, filter / sort / group,
// pipeline stats and email-template filling.

import {
  COMPANY_NAME,
  LEAD_STATUSES,
  LEAD_TYPE_MAP,
  OPEN_STATUSES,
  PRIORITIES,
  PRIORITY_MAP,
  STATUS_MAP,
} from "../content/leadsConfig";
import { toDate } from "./dates";
import { emailKey, nameForEmail } from "./people";

// ---------------- Dates ----------------

export function formatDate(value) {
  const d = toDate(value);
  if (!d) return "—";
  return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(value) {
  const d = toDate(value);
  if (!d) return "—";
  return d.toLocaleString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function pad(n) {
  return String(n).padStart(2, "0");
}

export function toISODate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO() {
  return toISODate(new Date());
}

export function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

// "overdue" | "today" | "upcoming" | null
// Won and Not-interested leads never need a follow-up.
export function followUpState(lead) {
  if (!lead.followUpDate) return null;
  if (lead.status === "won" || lead.status === "not_interested") return null;
  const t = todayISO();
  if (lead.followUpDate < t) return "overdue";
  if (lead.followUpDate === t) return "today";
  return "upcoming";
}

// ---------------- Text ----------------

// "  sedgefield " → "Sedgefield". Keeps the rest of each word as typed.
export function normalizeLocation(s = "") {
  return String(s)
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

// ---------------- Phones ----------------

export function phoneDigits(s = "") {
  return String(s).replace(/\D/g, "");
}

// 082 123 4567 → 27821234567
export function phoneToIntl(s = "") {
  let d = phoneDigits(s);
  if (!d) return "";
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0") && d.length === 10) d = `27${d.slice(1)}`;
  return d;
}

export function telHref(s) {
  const d = phoneToIntl(s);
  return d ? `tel:+${d}` : "";
}

export function whatsappHref(s) {
  const d = phoneToIntl(s);
  return d ? `https://wa.me/${d}` : "";
}

// ---------------- Website ----------------

export function websiteHref(s = "") {
  const t = String(s).trim();
  if (!t) return "";
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

export function websiteDomain(s = "") {
  const href = websiteHref(s);
  if (!href) return "";
  try {
    return new URL(href).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

// ---------------- Money ----------------

const ZAR = new Intl.NumberFormat("en-ZA", {
  style: "currency",
  currency: "ZAR",
  maximumFractionDigits: 0,
});

export function formatRand(n) {
  if (n === null || n === undefined || n === "") return "—";
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return ZAR.format(v);
}

// ---------------- People ----------------

export function assigneeName(directory, email) {
  if (!email) return "Unassigned";
  return nameForEmail(directory, email);
}

// ---------------- Duplicates ----------------

// Returns [{ lead, reasons: ["same email", ...] }]
export function findDuplicates(form, leads, excludeId) {
  const email = emailKey(form.email);
  const phones = (form.phones || []).map((p) => phoneToIntl(p.number)).filter((d) => d.length >= 9);
  const domain = websiteDomain(form.website || "");
  const name = (form.name || "").trim().toLowerCase();
  const out = [];

  for (const lead of leads) {
    if (lead.id === excludeId) continue;
    const reasons = [];
    if (email && emailKey(lead.email) === email) reasons.push("same email");
    const leadPhones = (lead.phones || []).map((p) => phoneToIntl(p.number));
    if (phones.some((p) => leadPhones.includes(p))) reasons.push("same contact number");
    if (domain && websiteDomain(lead.website || "") === domain) reasons.push("same website");
    if (name.length >= 3 && (lead.name || "").trim().toLowerCase() === name) reasons.push("same name");
    if (reasons.length) out.push({ lead, reasons });
  }
  return out;
}

// ---------------- Filtering ----------------

export const EMPTY_FILTERS = {
  search: "",
  statuses: [],
  type: "",
  project: "",
  location: "",
  assignedTo: "",
  priority: "",
  source: "",
  followUp: "",
};

export const FOLLOW_UP_FILTERS = [
  { id: "", label: "Any follow-up" },
  { id: "due", label: "Due (today + overdue)" },
  { id: "overdue", label: "Overdue" },
  { id: "upcoming", label: "Upcoming" },
];

export function filterLeads(leads, f) {
  const q = (f.search || "").trim().toLowerCase();
  return leads.filter((l) => {
    if (f.statuses.length && !f.statuses.includes(l.status)) return false;
    if (f.type && l.type !== f.type) return false;
    if (f.project && !(l.projects || []).includes(f.project)) return false;
    if (f.location && (l.location || "").toLowerCase() !== f.location.toLowerCase()) return false;
    if (f.assignedTo === "unassigned" && l.assignedTo) return false;
    if (f.assignedTo && f.assignedTo !== "unassigned" && l.assignedTo !== f.assignedTo) return false;
    if (f.priority && l.priority !== f.priority) return false;
    if (f.source && l.source !== f.source) return false;
    if (f.followUp) {
      const s = followUpState(l);
      if (f.followUp === "due" && s !== "overdue" && s !== "today") return false;
      if (f.followUp !== "due" && s !== f.followUp) return false;
    }
    if (q) {
      const hay = [
        l.name,
        l.contactPerson,
        l.contactRole,
        l.email,
        l.location,
        l.website,
        l.source,
        ...(l.projects || []),
        ...(l.phones || []).map((p) => p.number),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function hasActiveFilters(f) {
  return Object.keys(EMPTY_FILTERS).some((k) => {
    if (Array.isArray(f[k])) return f[k].length > 0;
    return Boolean(f[k]);
  });
}

// ---------------- Sorting ----------------

export const SORT_OPTIONS = [
  { id: "priority_desc", label: "Priority: high → low" },
  { id: "priority_asc", label: "Priority: low → high" },
  { id: "name_asc", label: "Name: A → Z" },
  { id: "name_desc", label: "Name: Z → A" },
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "value_desc", label: "Value: high → low" },
  { id: "followup_asc", label: "Follow-up: soonest" },
];

export function sortLeads(leads, key) {
  const arr = [...leads];
  const name = (l) => (l.name || "").toLowerCase();
  const rank = (l) => (PRIORITY_MAP[l.priority] ? PRIORITY_MAP[l.priority].rank : 0);
  const created = (l) => {
    const d = toDate(l.createdAt);
    return d ? d.getTime() : 0;
  };
  const byName = (a, b) => name(a).localeCompare(name(b), "en-ZA");

  switch (key) {
    case "priority_desc":
      return arr.sort((a, b) => rank(b) - rank(a) || byName(a, b));
    case "priority_asc":
      return arr.sort((a, b) => rank(a) - rank(b) || byName(a, b));
    case "name_asc":
      return arr.sort(byName);
    case "name_desc":
      return arr.sort((a, b) => byName(b, a));
    case "oldest":
      return arr.sort((a, b) => created(a) - created(b));
    case "value_desc":
      return arr.sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0) || byName(a, b));
    case "followup_asc":
      return arr.sort((a, b) => {
        const fa = a.followUpDate || "9999-12-31";
        const fb = b.followUpDate || "9999-12-31";
        return fa.localeCompare(fb) || byName(a, b);
      });
    case "newest":
    default:
      return arr.sort((a, b) => created(b) - created(a));
  }
}

// ---------------- Grouping ----------------

export const GROUP_OPTIONS = [
  { id: "none", label: "No grouping" },
  { id: "status", label: "Status" },
  { id: "location", label: "Location" },
  { id: "project", label: "Project" },
  { id: "type", label: "Company / person" },
  { id: "assignedTo", label: "Assigned to" },
  { id: "priority", label: "Priority" },
  { id: "source", label: "Lead source" },
];

// Returns [{ key, label, color, items }]. A lead with two projects appears
// under both project groups.
export function groupLeads(leads, key, directory) {
  if (!key || key === "none") return [{ key: "all", label: "", color: "", order: 0, items: leads }];

  const groups = new Map();
  const LAST = 9999;
  const add = (k, label, lead, color = "", order = 0) => {
    if (!groups.has(k)) groups.set(k, { key: k, label, color, order, items: [] });
    groups.get(k).items.push(lead);
  };

  for (const l of leads) {
    if (key === "status") {
      const s = STATUS_MAP[l.status] || STATUS_MAP.new;
      add(s.id, s.label, l, s.color, LEAD_STATUSES.indexOf(s));
    } else if (key === "priority") {
      const p = PRIORITY_MAP[l.priority];
      if (p) add(p.id, p.label, l, p.color, PRIORITIES.indexOf(p));
      else add("~none", "No priority", l, "", LAST);
    } else if (key === "location") {
      const loc = normalizeLocation(l.location || "");
      if (loc) add(loc.toLowerCase(), loc, l);
      else add("~none", "No location", l, "", LAST);
    } else if (key === "project") {
      const projects = l.projects || [];
      if (projects.length) projects.forEach((p) => add(p, p, l));
      else add("~none", "No project", l, "", LAST);
    } else if (key === "type") {
      const t = LEAD_TYPE_MAP[l.type];
      if (t) add(t.id, t.label, l);
      else add("~none", "Unknown", l, "", LAST);
    } else if (key === "assignedTo") {
      if (l.assignedTo) add(l.assignedTo, assigneeName(directory, l.assignedTo), l);
      else add("~none", "Unassigned", l, "", LAST);
    } else if (key === "source") {
      if (l.source) add(l.source, l.source, l);
      else add("~none", "No source", l, "", LAST);
    }
  }

  return [...groups.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label, "en-ZA"));
}

// ---------------- Pipeline stats ----------------

export function statusCounts(leads) {
  const counts = Object.fromEntries(LEAD_STATUSES.map((s) => [s.id, 0]));
  for (const l of leads) {
    if (counts[l.status] !== undefined) counts[l.status] += 1;
  }
  return counts;
}

export function openPipelineValue(leads) {
  return leads
    .filter((l) => OPEN_STATUSES.includes(l.status))
    .reduce((sum, l) => sum + (Number(l.value) || 0), 0);
}

export function dueFollowUpCount(leads) {
  return leads.filter((l) => {
    const s = followUpState(l);
    return s === "overdue" || s === "today";
  }).length;
}

// ---------------- Email templates ----------------

function projectWord(p) {
  return p === "CRM" ? "CRM" : p.toLowerCase();
}

function joinList(items) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function buildTemplateVars(lead, senderName) {
  const projects = lead.projects || [];
  const personName = lead.type === "person" ? lead.name : lead.contactPerson;
  const first = (personName || "").trim().split(/\s+/)[0] || "";
  const list = joinList(projects.map(projectWord));

  return {
    greeting: first ? `Hi ${first},` : "Good day,",
    contactFirstName: first,
    audience: lead.type === "person" ? "you" : lead.name || "your business",
    leadName: lead.name || "",
    projects: list ? `a custom ${list}` : "custom software",
    projectsList: list || "software project",
    projectsTitle: projects.length ? projects.join(" & ") : "Custom software",
    location: lead.location || "",
    senderName: senderName || "The Core Forge team",
    companyName: COMPANY_NAME,
  };
}

export function fillTemplate(text, vars) {
  return String(text).replace(/\{\{(\w+)\}\}/g, (match, key) => (key in vars ? vars[key] : match));
}

export function mailtoHref(to, subject, body) {
  return `mailto:${String(to).trim()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function gmailComposeUrl(to, subject, body) {
  const params = new URLSearchParams({ view: "cm", fs: "1", to: String(to).trim(), su: subject, body });
  return `https://mail.google.com/mail/?${params.toString()}`;
}
