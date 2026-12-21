// src/content/leadsConfig.js
// Leads module — every option list in one place.
// Edit these lists to change the options across the whole Leads page.

export const COMPANY_NAME = "Core Forge Software Engineering";

// Firestore collection
export const LEADS_COLLECTION = "leads";

// ---- Statuses (order = Kanban column order) ----
// "not_interested" is also the Do-not-contact flag: contact buttons and
// email templates are blocked for these leads.
export const LEAD_STATUSES = [
  { id: "new", label: "New", color: "#8a929c" },
  { id: "contacted", label: "Contacted", color: "#3b82f6" },
  { id: "replied", label: "Replied", color: "#f5a524" },
  { id: "in_conversation", label: "In conversation", color: "#22c55e" },
  { id: "won", label: "Won", color: "#ff6a00" },
  { id: "not_interested", label: "Not interested", hint: "Do not contact", color: "#ff5a5f" },
];

export const STATUS_MAP = Object.fromEntries(LEAD_STATUSES.map((s) => [s.id, s]));

// Counted as "open pipeline" in the summary bar.
export const OPEN_STATUSES = ["new", "contacted", "replied", "in_conversation"];

// Moving into one of these records "last contacted".
export const CONTACT_STATUSES = ["contacted", "replied", "in_conversation"];

// ---- Priority ----
export const PRIORITIES = [
  { id: "high", label: "High", rank: 3, color: "#ff5a3c" },
  { id: "medium", label: "Medium", rank: 2, color: "#ffb52e" },
  { id: "low", label: "Low", rank: 1, color: "#8a929c" },
];

export const PRIORITY_MAP = Object.fromEntries(PRIORITIES.map((p) => [p.id, p]));

// ---- Company or person ----
export const LEAD_TYPES = [
  { id: "company", label: "Company" },
  { id: "person", label: "Person" },
];

export const LEAD_TYPE_MAP = Object.fromEntries(LEAD_TYPES.map((t) => [t.id, t]));

// ---- Projects (multi-select chips) ----
export const PROJECT_TYPES = ["System", "CRM", "Management app", "Website", "Web app"];

// ---- Lead sources ----
export const LEAD_SOURCES = [
  "Referral",
  "LinkedIn",
  "Facebook",
  "Instagram",
  "Cold call",
  "Cold email",
  "Website enquiry",
  "Walk-in",
  "Event",
  "Other",
];

// ---- Assigned to ----
// Team members with these roles appear in the "Assigned to" list
// (the same roles that can open the Leads page).
export const ASSIGNABLE_ROLES = ["admin", "manager", "marketing"];

// ---- Contact numbers ----
export const PHONE_LABELS = ["Mobile", "Office", "WhatsApp", "Other"];
export const MAX_PHONES = 3;

// ---- Email templates ----
// Placeholders:
//   {{greeting}}       "Hi Jan," or "Good day,"
//   {{audience}}       the company name, or "you" for a person
//   {{leadName}}       the lead's name
//   {{projects}}       "a custom website and CRM"
//   {{projectsList}}   "website and CRM"
//   {{projectsTitle}}  "Website & CRM"
//   {{location}}       the lead's location
//   {{senderName}}     the signed-in team member
//   {{companyName}}    Core Forge Software Engineering
export const EMAIL_TEMPLATES = [
  {
    id: "intro",
    label: "Introduction (first contact)",
    subject: "{{companyName}} — {{projectsTitle}}",
    body: `{{greeting}}

My name is {{senderName}}, and I'm with {{companyName}}, a South African software company.

I'd like to offer {{audience}} {{projects}}, designed around how you actually work rather than an off-the-shelf package you have to work around.

Would you be open to a 15-minute call this week? I'd be glad to show you a short demo and hear what you need.

Kind regards,
{{senderName}}
{{companyName}}

If you'd prefer not to hear from us again, simply reply to let us know and we won't contact you further.`,
  },
  {
    id: "follow_up",
    label: "Follow-up (no reply yet)",
    subject: "Following up — {{projectsTitle}}",
    body: `{{greeting}}

I'm following up on my earlier email about {{projects}} for {{audience}}.

I understand things get busy. If the timing isn't right, that's no problem — just let me know. Otherwise, I'd be glad to set up a quick call at a time that suits you.

Kind regards,
{{senderName}}
{{companyName}}`,
  },
  {
    id: "after_call",
    label: "After a conversation",
    subject: "Thank you for your time — next steps",
    body: `{{greeting}}

Thank you for taking the time to speak with me about your {{projectsList}}.

As discussed, the next step is [add the next step here].

Please let me know if you have any questions in the meantime.

Kind regards,
{{senderName}}
{{companyName}}`,
  },
  {
    id: "welcome",
    label: "Welcome (won)",
    subject: "Welcome to {{companyName}}",
    body: `{{greeting}}

Thank you for choosing {{companyName}} for your {{projectsList}}. We're excited to work with you.

Our team will be in touch shortly with the next steps and timelines.

Kind regards,
{{senderName}}
{{companyName}}`,
  },
];

// Template suggested first for each status.
export const TEMPLATE_FOR_STATUS = {
  new: "intro",
  contacted: "follow_up",
  replied: "after_call",
  in_conversation: "after_call",
  won: "welcome",
};
