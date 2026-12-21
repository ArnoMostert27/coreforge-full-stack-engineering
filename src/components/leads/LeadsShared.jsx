// src/components/leads/LeadsShared.jsx
// Small shared pieces for the Leads page: drawer, badges, contact buttons.

import { Phone, MessageCircle, Mail, Ban } from "lucide-react";
import { LEAD_TYPE_MAP, PRIORITY_MAP, STATUS_MAP } from "../../content/leadsConfig";
import { assigneeName, followUpState, formatDate, telHref, whatsappHref } from "../../utils/leads";
import { initials } from "../../utils/people";
import { useEscape } from "../../hooks/useEscape";

// ---- Side drawer ----
export function Drawer({ onClose, label, children }) {
  // A modal opened on top of the drawer handles Escape itself.
  useEscape(() => {
    if (!document.querySelector(".modal-overlay")) onClose();
  });
  return (
    <div className="leads-drawer-overlay" onClick={onClose}>
      <aside
        className="leads-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </aside>
    </div>
  );
}

// ---- Badges ----
export function StatusPill({ status }) {
  const s = STATUS_MAP[status] || STATUS_MAP.new;
  return (
    <span className="leads-status-pill" style={{ "--c": s.color }}>
      <span className="leads-dot" />
      {s.label}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const p = PRIORITY_MAP[priority];
  if (!p) return <span className="leads-dim">—</span>;
  return (
    <span className="leads-priority" style={{ "--c": p.color }}>
      {p.label}
    </span>
  );
}

export function TypeBadge({ type }) {
  const t = LEAD_TYPE_MAP[type];
  if (!t) return null;
  return <span className={"leads-type leads-type-" + t.id}>{t.label}</span>;
}

export function ProjectChips({ projects }) {
  if (!projects || projects.length === 0) return <span className="leads-dim">—</span>;
  return (
    <span className="leads-chips">
      {projects.map((p) => (
        <span key={p} className="leads-chip">
          {p}
        </span>
      ))}
    </span>
  );
}

export function FollowUpBadge({ lead }) {
  const state = followUpState(lead);
  if (!state) return <span className="leads-dim">—</span>;
  let text = formatDate(lead.followUpDate);
  if (state === "today") text = "Today";
  if (state === "overdue") text = "Overdue · " + formatDate(lead.followUpDate);
  return <span className={"leads-follow leads-follow-" + state}>{text}</span>;
}

export function Assignee({ email, directory }) {
  if (!email) return <span className="leads-unassigned">Unassigned</span>;
  const name = assigneeName(directory, email);
  return (
    <span className="leads-assignee" title={name}>
      <span className="leads-avatar">{initials(name)}</span>
      <span className="leads-assignee-name">{name.split(" ")[0]}</span>
    </span>
  );
}

// ---- Quick contact buttons (first number + email) ----
// onContact(channel, number) logs the call / WhatsApp on the lead.
export function ContactActions({ lead, onEmail, onContact }) {
  const stop = (e) => e.stopPropagation();

  if (lead.status === "not_interested") {
    return (
      <span className="leads-actions" onClick={stop}>
        <span className="leads-dnc" title="Not interested — do not contact">
          <Ban size={12} /> Do not contact
        </span>
      </span>
    );
  }

  const phone = lead.phones && lead.phones.length ? lead.phones[0].number : "";
  const tel = telHref(phone);
  const wa = whatsappHref(phone);

  return (
    <span className="leads-actions" onClick={stop}>
      {tel && (
        <a className="leads-act" href={tel} title={"Call " + phone} onClick={() => onContact("call", phone)}>
          <Phone size={14} />
        </a>
      )}
      {wa && (
        <a
          className="leads-act leads-act-wa"
          href={wa}
          target="_blank"
          rel="noopener noreferrer"
          title={"WhatsApp " + phone}
          onClick={() => onContact("whatsapp", phone)}
        >
          <MessageCircle size={14} />
        </a>
      )}
      {lead.email && (
        <button type="button" className="leads-act" title="Email with a template" onClick={onEmail}>
          <Mail size={14} />
        </button>
      )}
    </span>
  );
}
