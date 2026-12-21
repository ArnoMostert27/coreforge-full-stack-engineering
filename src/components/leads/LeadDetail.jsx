// src/components/leads/LeadDetail.jsx
// Side drawer for one lead: status buttons, contact actions, follow-up,
// notes and the full activity timeline.

import { useState } from "react";
import {
  X,
  Phone,
  MessageCircle,
  Mail,
  Globe,
  Pencil,
  Trash2,
  UserCheck,
  Ban,
  StickyNote,
  ArrowRightLeft,
  CalendarClock,
  PlusCircle,
  Building2,
} from "lucide-react";
import { LEAD_STATUSES, STATUS_MAP } from "../../content/leadsConfig";
import {
  addDaysISO,
  formatDate,
  formatDateTime,
  formatRand,
  telHref,
  websiteHref,
  whatsappHref,
} from "../../utils/leads";
import { toDate } from "../../utils/dates";
import { Assignee, Drawer, FollowUpBadge, PriorityBadge, ProjectChips, StatusPill, TypeBadge } from "./LeadsShared";

const ENTRY_ICONS = {
  created: PlusCircle,
  status: ArrowRightLeft,
  note: StickyNote,
  edit: Pencil,
  followup: CalendarClock,
  email: Mail,
  call: Phone,
  whatsapp: MessageCircle,
  client: Building2,
};

function sortedActivity(lead) {
  return [...(lead.activity || [])].sort((a, b) => {
    const ta = toDate(a.at) ? toDate(a.at).getTime() : 0;
    const tb = toDate(b.at) ? toDate(b.at).getTime() : 0;
    return tb - ta;
  });
}

function LeadDetail({
  lead,
  directory,
  canDelete,
  canConvert,
  onClose,
  onEdit,
  onDelete,
  onStatusChange,
  onEmail,
  onContact,
  onAddNote,
  onFollowUp,
  onConvert,
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const blocked = lead.status === "not_interested";

  async function run(key, fn) {
    setBusy(key);
    setError("");
    try {
      await fn();
    } catch (err) {
      console.error(err);
      setError("Could not save. " + (err.message || ""));
    } finally {
      setBusy("");
    }
  }

  function saveNote() {
    if (!note.trim()) return;
    run("note", async () => {
      await onAddNote(lead, note);
      setNote("");
    });
  }

  return (
    <Drawer onClose={onClose} label={lead.name}>
      {/* ---- Header ---- */}
      <div className="leads-drawer-head" style={{ "--c": (STATUS_MAP[lead.status] || STATUS_MAP.new).color }}>
        <div className="leads-drawer-titles">
          <div className="leads-drawer-meta">
            <TypeBadge type={lead.type} />
            <StatusPill status={lead.status} />
          </div>
          <h2 className="leads-drawer-name">{lead.name}</h2>
          <div className="leads-drawer-sub">
            {lead.contactPerson && (
              <span>
                {lead.contactPerson}
                {lead.contactRole ? " · " + lead.contactRole : ""}
              </span>
            )}
            <span>{lead.location || "No location"}</span>
          </div>
        </div>
        <button type="button" className="leads-icon-btn" onClick={onClose} aria-label="Close">
          <X size={16} />
        </button>
      </div>

      <div className="leads-drawer-body">
        {error && <div className="form-error">{error}</div>}

        {blocked && (
          <div className="leads-dnc-banner">
            <Ban size={14} /> Not interested — do not contact this lead.
          </div>
        )}

        {/* ---- Status ---- */}
        <div className="leads-section-label">Status</div>
        <div className="leads-status-buttons">
          {LEAD_STATUSES.map((s) => (
            <button
              key={s.id}
              type="button"
              style={{ "--c": s.color }}
              className={lead.status === s.id ? "leads-status-btn active" : "leads-status-btn"}
              onClick={() => run("status", () => onStatusChange(lead, s.id))}
              disabled={busy === "status"}
              title={s.hint || s.label}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* ---- Contact ---- */}
        <div className="leads-section-label">Contact</div>
        <div className="leads-contact-list">
          {lead.email && (
            <div className="leads-contact-row">
              <Mail size={14} className="leads-contact-icon" />
              <span className="leads-contact-value">{lead.email}</span>
              {!blocked && (
                <button type="button" className="leads-mini-btn" onClick={() => onEmail(lead)}>
                  Email template
                </button>
              )}
            </div>
          )}

          {(lead.phones || []).map((p, i) => (
            <div key={i} className="leads-contact-row">
              <Phone size={14} className="leads-contact-icon" />
              <span className="leads-contact-value">
                {p.number} <span className="leads-dim">{p.label}</span>
              </span>
              {!blocked && (
                <span className="leads-contact-btns">
                  <a className="leads-mini-btn" href={telHref(p.number)} onClick={() => onContact(lead, "call", p.number)}>
                    Call
                  </a>
                  <a
                    className="leads-mini-btn"
                    href={whatsappHref(p.number)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onContact(lead, "whatsapp", p.number)}
                  >
                    WhatsApp
                  </a>
                </span>
              )}
            </div>
          ))}

          {lead.website && (
            <div className="leads-contact-row">
              <Globe size={14} className="leads-contact-icon" />
              <a className="leads-contact-value leads-link" href={websiteHref(lead.website)} target="_blank" rel="noopener noreferrer">
                {lead.website}
              </a>
            </div>
          )}

          {!lead.email && (lead.phones || []).length === 0 && !lead.website && (
            <div className="leads-dim">No contact details yet.</div>
          )}
        </div>

        {/* ---- Details ---- */}
        <div className="leads-section-label">Details</div>
        <div className="leads-detail-grid">
          <span className="leads-detail-key">Projects</span>
          <span>
            <ProjectChips projects={lead.projects} />
          </span>
          <span className="leads-detail-key">Priority</span>
          <span>
            <PriorityBadge priority={lead.priority} />
          </span>
          <span className="leads-detail-key">Assigned to</span>
          <span>
            <Assignee email={lead.assignedTo} directory={directory} />
          </span>
          <span className="leads-detail-key">Source</span>
          <span>{lead.source || <span className="leads-dim">—</span>}</span>
          <span className="leads-detail-key">Est. value</span>
          <span>{formatRand(lead.value)}</span>
          <span className="leads-detail-key">Last contacted</span>
          <span>{formatDate(lead.lastContactedAt)}</span>
          <span className="leads-detail-key">Added</span>
          <span>
            {formatDate(lead.createdAt)}
            {lead.createdByName ? " · " + lead.createdByName : ""}
          </span>
        </div>

        {/* ---- Follow-up ---- */}
        <div className="leads-section-label">Follow-up</div>
        <div className="leads-follow-row">
          <FollowUpBadge lead={lead} />
          <input
            className="form-input leads-follow-input"
            type="date"
            value={lead.followUpDate || ""}
            onChange={(e) => run("follow", () => onFollowUp(lead, e.target.value))}
            disabled={busy === "follow"}
          />
          <button type="button" className="leads-mini-btn" onClick={() => run("follow", () => onFollowUp(lead, addDaysISO(3)))}>
            +3 days
          </button>
          <button type="button" className="leads-mini-btn" onClick={() => run("follow", () => onFollowUp(lead, addDaysISO(7)))}>
            +1 week
          </button>
          {lead.followUpDate && (
            <button type="button" className="leads-mini-btn" onClick={() => run("follow", () => onFollowUp(lead, ""))}>
              Clear
            </button>
          )}
        </div>

        {/* ---- Convert ---- */}
        {canConvert && lead.status === "won" && !lead.clientId && (
          <button
            type="button"
            className="leads-convert-btn"
            onClick={() => run("convert", () => onConvert(lead))}
            disabled={busy === "convert"}
          >
            <UserCheck size={14} /> {busy === "convert" ? "Converting…" : "Convert to client"}
          </button>
        )}
        {lead.clientId && (
          <div className="leads-converted">
            <Building2 size={14} /> Converted to a client — see Clients.
          </div>
        )}

        {/* ---- Notes + activity ---- */}
        <div className="leads-section-label">Add a note</div>
        <textarea
          className="form-input form-textarea"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Called, asked for a quote by Friday."
          disabled={busy === "note"}
        />
        <div className="leads-note-actions">
          <button type="button" className="modal-btn-primary" onClick={saveNote} disabled={busy === "note" || !note.trim()}>
            {busy === "note" ? "Saving…" : "Add Note"}
          </button>
        </div>

        <div className="leads-section-label">Activity</div>
        <ol className="leads-timeline">
          {sortedActivity(lead).map((a) => {
            const Icon = ENTRY_ICONS[a.type] || StickyNote;
            return (
              <li key={a.id} className={"leads-tl-item leads-tl-" + a.type}>
                <span className="leads-tl-icon">
                  <Icon size={12} />
                </span>
                <div className="leads-tl-body">
                  <div className="leads-tl-text">{a.text}</div>
                  <div className="leads-tl-meta">
                    {a.byName} · {formatDateTime(a.at)}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* ---- Footer ---- */}
      <div className="leads-drawer-foot">
        {canDelete && (
          <button type="button" className="modal-btn-danger" onClick={() => onDelete(lead)}>
            <Trash2 size={12} /> Delete
          </button>
        )}
        <button type="button" className="modal-btn-primary" onClick={() => onEdit(lead)}>
          <Pencil size={12} /> Edit Lead
        </button>
      </div>
    </Drawer>
  );
}

export default LeadDetail;
