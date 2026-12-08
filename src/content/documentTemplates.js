// src/content/documentTemplates.js
// Official CoreForge document templates served from /public/templates.
// To update a template: replace its files in public/templates/{word,pdf,thumbs}
// (keep the same file names) and push. Bump TEMPLATE_VERSION / TEMPLATE_UPDATED.

export const TEMPLATE_VERSION = "1.1";
export const TEMPLATE_UPDATED = "08 Dec 2026";

const base = "/templates";

function files(slug) {
  return {
    dotx: `${base}/word/${slug}.dotx`,
    docx: `${base}/word/${slug}.docx`,
    pdf: `${base}/pdf/${slug}.pdf`,
    thumb: `${base}/thumbs/${slug}.webp`,
  };
}

export const TEMPLATE_GROUPS = [
  { value: "all", label: "All" },
  { value: "reports", label: "Reports & proposals" },
  { value: "legal", label: "Agreements & policies" },
  { value: "meetings", label: "Meetings" },
  { value: "correspondence", label: "Correspondence" },
];

export const DOCUMENT_TEMPLATES = [
  {
    code: "01",
    name: "Master Document",
    group: "reports",
    description: "Cover, contents, numbered sections, tables, approval and revision history.",
    useFor: ["Company reports", "Internal documentation", "Project documentation"],
    pages: 6,
    ...files("CoreForge-01-Master-Document"),
  },
  {
    code: "02",
    name: "Proposal and Report",
    group: "reports",
    description: "Executive summary, scope, timeline, pricing table and client acceptance.",
    useFor: ["Business proposals", "Business plans", "Client reports"],
    pages: 6,
    ...files("CoreForge-02-Proposal-and-Report"),
  },
  {
    code: "03",
    name: "Agreement",
    group: "legal",
    description: "Parties, numbered clauses, schedule, signatures with witnesses and initials on every page.",
    useFor: ["Contracts", "Service agreements", "NDAs"],
    pages: 7,
    ...files("CoreForge-03-Agreement"),
  },
  {
    code: "04",
    name: "Meeting Minutes",
    group: "meetings",
    description: "Attendance, agenda items with decisions, action items, and sign-off by the writer and an approver (rule 06).",
    useFor: ["Formal meeting minutes", "Monthly reviews"],
    pages: 3,
    ...files("CoreForge-04-Meeting-Minutes"),
  },
  {
    code: "05",
    name: "Meeting and General Notes",
    group: "meetings",
    description: "Key points, notes, follow-ups and a printable ruled area.",
    useFor: ["Meeting notes", "Client call notes", "General notes"],
    pages: 1,
    ...files("CoreForge-05-Meeting-and-General-Notes"),
  },
  {
    code: "06",
    name: "Financial Report",
    group: "reports",
    description: "KPI summary, income statement, balance, cash flow, outstanding invoices and commentary.",
    useFor: ["Monthly and quarterly financials", "Management accounts"],
    pages: 6,
    ...files("CoreForge-06-Financial-Report"),
  },
  {
    code: "07",
    name: "Policy and Procedure Layout",
    group: "legal",
    description: "Document control, RACI table, procedure steps and approval. Layout only.",
    useFor: ["Policies", "Procedures", "SOPs"],
    pages: 6,
    ...files("CoreForge-07-Policy-and-Procedure-Layout"),
  },
  {
    code: "08",
    name: "Formal Letter",
    group: "correspondence",
    description: "Letterhead first page, references, subject line and signature.",
    useFor: ["Client letters", "Formal correspondence"],
    pages: 1,
    ...files("CoreForge-08-Formal-Letter"),
  },
  {
    code: "09",
    name: "Internal Memo",
    group: "correspondence",
    description: "To / From / Subject block, action required callout, attachments and distribution.",
    useFor: ["Internal memos", "Administrative notices"],
    pages: 1,
    ...files("CoreForge-09-Internal-Memo"),
  },
];

export const TEMPLATE_EXTRAS = {
  master: `${base}/word/CoreForge-01-Master-Document.dotx`,
  fonts: `${base}/CoreForge-Fonts.zip`,
};
