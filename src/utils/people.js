// src/utils/people.js
// Shared helpers for people across CoreForge.
//
// Identity rule (V2): people are keyed by lower-cased EMAIL, not by users/{id}.
// Records created in Administration get random doc ids, while first login
// creates users/{auth.uid}. The same person can therefore exist twice; email
// is the one value both records share. Notifications, calendar approvals and
// chat mentions all use email as the key.
//
// Leaving / joining (Dec 2026):
//   • Someone leaves → set ANY of their records to "Inactive" in Administration
//     (or delete their records). One inactive record removes that email from
//     the whole team directory: chat @mentions, mention emails, approvals,
//     workload, etc. — even if a second, older record still says "active".
//   • Someone joins → they show up automatically once they have an active
//     record. Nothing in chat needs editing.

export function emailKey(value) {
  return String(value || "").trim().toLowerCase();
}

// A member's display name, falling back to their email.
export function memberName(u) {
  return u?.displayName || u?.email || "";
}

export function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function isActive(u) {
  return !u.status || u.status === "active";
}

// A "real" name beats an auto-generated email prefix.
function nameScore(u) {
  const name = u.displayName || "";
  const prefix = emailKey(u.email).split("@")[0];
  if (!name) return 0;
  if (name.toLowerCase() === prefix) return 1;
  return 2;
}

// Emails that have at least one record marked inactive.
// Inactive wins over active, so a leaver can't linger through a duplicate record.
export function inactiveEmails(users) {
  const out = new Set();
  (users || []).forEach((u) => {
    const key = emailKey(u.email);
    if (key && !isActive(u)) out.add(key);
  });
  return out;
}

// Collapse duplicate user records into one entry per email.
// Returns [{ email, name, role, ids: [docIds], notifyEmail }] for ACTIVE members, sorted by name.
export function teamDirectory(users) {
  const blocked = inactiveEmails(users);
  const byEmail = new Map();

  (users || []).forEach((u) => {
    const key = emailKey(u.email);
    if (!key || blocked.has(key)) return;

    const existing = byEmail.get(key);
    if (!existing) {
      byEmail.set(key, { email: key, name: memberName(u), role: u.role || "", ids: [u.id], score: nameScore(u), notifyEmail: emailKey(u.notifyEmail) });
      return;
    }

    existing.ids.push(u.id);
    if (!existing.notifyEmail && u.notifyEmail) existing.notifyEmail = emailKey(u.notifyEmail);
    const score = nameScore(u);
    if (score > existing.score) {
      existing.name = memberName(u);
      existing.score = score;
      if (u.role) existing.role = u.role;
    }
  });

  return Array.from(byEmail.values())
    .map((p) => ({ email: p.email, name: p.name, role: p.role, ids: p.ids, notifyEmail: p.notifyEmail || "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Resolve a users/{id} doc id (e.g. task.assigneeId) to an email.
export function emailForUserId(users, id) {
  if (!id) return "";
  const found = (users || []).find((u) => u.id === id);
  return found ? emailKey(found.email) : "";
}

// Where to send someone's emails: their "Notification email" if set,
// otherwise the email they sign in with.
export function deliveryEmailFor(directory, email) {
  const key = emailKey(email);
  const found = (directory || []).find((p) => p.email === key);
  return (found && found.notifyEmail) || key;
}

// Is this email a current (active) team member?
// Use before sending anything to a specific person.
export function isTeamMember(directory, email) {
  const key = emailKey(email);
  return Boolean(key) && (directory || []).some((p) => p.email === key);
}

// Name for an email from a directory, with a sensible fallback.
export function nameForEmail(directory, email) {
  const key = emailKey(email);
  const found = (directory || []).find((p) => p.email === key);
  if (found) return found.name;
  return key.split("@")[0] || "Unknown";
}
