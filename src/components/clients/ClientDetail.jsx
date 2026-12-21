// src/components/clients/ClientDetail.jsx
// Side panel for one client: every detail carried over from Leads, the
// client's own status / address / notes, and the full lead history.

import { useEffect, useState } from "react";
import {
  X,
  Phone,
  MessageCircle,
  Mail,
  Globe,
  MapPin,
  Pencil,
  Trash2,
  RefreshCw,
  StickyNote,
  ArrowRightLeft,
  CalendarClock,
  PlusCircle,
  Building2,
} from "lucide-react";
import { formatDate, formatDateTime, formatRand, telHref, websiteHref, whatsappHref } from "../../utils/leads";
import { toDate } from "../../utils/dates";
import { findLeadForClient } from "../../services/clientService";
import { Assignee, Drawer, FollowUpBadge, PriorityBadge, ProjectChips, TypeBadge } from "../leads/LeadsShared";
import { CLIENT_STATUS_OPTIONS } from "../../content/clientsConfig";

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

function statusLabel(value) {
  const s = CLIENT_STATUS_OPTIONS.find((o) => o.value === value);
  return s ? s.label : value || "—";
}

function sortedHistory(list) {
  return [...(list || [])].sort((a, b) => {
    const ta = toDate(a.at) ? toDate(a.at).getTime() : 0;
    const tb = toDate(b.at) ? toDate(b.at).getTime() : 0;
    return tb - ta;
  });
}

function ClientDetail({ client, directory, canEdit, canDelete, canSeeLeads, showValue, onClose, onEdit, onDelete, onSync }) {
  const [lead, setLead] = useState(null);
  const [leadChecked, setLeadChecked] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");

  // Find the lead this client came from (only for people with Leads access).
  useEffect(() => {
    let cancelled = false;
    if (!canSeeLeads) return undefined;
    findLeadForClient(client)
      .then((l) => {
        if (!cancelled) setLead(l);
      })
      .catch((err) => console.error("Lead lookup failed:", err))
      .finally(() => {
        if (!cancelled) setLeadChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, [client, canSeeLeads]);

  async function handleSync() {
    if (!lead) return;
    setSyncing(true);
    setError("");
    try {
      await onSync(client, lead);
    } catch (err) {
      console.error(err);
      setError("Could not copy the lead details. " + (err.message || ""));
    } finally {
      setSyncing(false);
    }
  }

  const phones = client.phones && client.phones.length ? client.phones : [];
  const history = sortedHistory(client.leadHistory);
  const needsSync = lead && !client.leadId;

  return (
    <Drawer onClose={onClose} label={client.companyName}>
      {/* ---- Header ---- */}
      <div className="leads-drawer-head" style={{ "--c": "var(--cf-ok)" }}>
        <div className="leads-drawer-titles">
          <div className="leads-drawer-meta">
            <TypeBadge type={client.type || "company"} />
            <span className={"clients-badge status-" + client.status}>{statusLabel(client.status)}</span>
          </div>
          <h2 className="leads-drawer-name">{client.companyName}</h2>
          <div className="leads-drawer-sub">
            {client.primaryContact && client.type !== "person" && (
              <span>
                {client.primaryContact}
                {client.contactRole ? " · " + client.contactRole : ""}
              </span>
            )}
            <span>{client.location || "No location"}</span>
          </div>
        </div>
        <button type="button" className="leads-icon-btn" onClick={onClose} aria-label="Close">
          <X size={16} />
        </button>
      </div>

      <div className="leads-drawer-body">
        {error && <div className="form-error">{error}</div>}

        {canEdit && needsSync && (
          <div className="clients-sync">
            <div>
              This client came from the lead <strong>{lead.name}</strong>, but was converted before the lead's details were copied
              across.
            </div>
            <button type="button" className="leads-convert-btn" onClick={handleSync} disabled={syncing}>
              <RefreshCw size={14} /> {syncing ? "Copying…" : "Copy all details from the lead"}
            </button>
          </div>
        )}

        {/* ---- Contact ---- */}
        <div className="leads-section-label">Contact</div>
        <div className="leads-contact-list">
          {client.email && (
            <div className="leads-contact-row">
              <Mail size={14} className="leads-contact-icon" />
              <span className="leads-contact-value">{client.email}</span>
              <a className="leads-mini-btn" href={"mailto:" + client.email}>
                Email
              </a>
            </div>
          )}

          {phones.map((p, i) => (
            <div key={i} className="leads-contact-row">
              <Phone size={14} className="leads-contact-icon" />
              <span className="leads-contact-value">
                {p.number} <span className="leads-dim">{p.label}</span>
              </span>
              <span className="leads-contact-btns">
                <a className="leads-mini-btn" href={telHref(p.number)}>
                  Call
                </a>
                <a className="leads-mini-btn" href={whatsappHref(p.number)} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
              </span>
            </div>
          ))}

          {phones.length === 0 && client.phone && (
            <div className="leads-contact-row">
              <Phone size={14} className="leads-contact-icon" />
              <span className="leads-contact-value">{client.phone}</span>
            </div>
          )}

          {client.website && (
            <div className="leads-contact-row">
              <Globe size={14} className="leads-contact-icon" />
              <a className="leads-contact-value leads-link" href={websiteHref(client.website)} target="_blank" rel="noopener noreferrer">
                {client.website}
              </a>
            </div>
          )}

          {client.address && (
            <div className="leads-contact-row">
              <MapPin size={14} className="leads-contact-icon" />
              <span className="leads-contact-value">{client.address}</span>
            </div>
          )}

          {!client.email && phones.length === 0 && !client.phone && !client.website && !client.address && (
            <div className="leads-dim">No contact details yet.</div>
          )}
        </div>

        {/* ---- Details ---- */}
        <div className="leads-section-label">Details</div>
        <div className="leads-detail-grid">
          <span className="leads-detail-key">Projects</span>
          <span>
            <ProjectChips projects={client.projects} />
          </span>
          <span className="leads-detail-key">Priority</span>
          <span>
            <PriorityBadge priority={client.priority} />
          </span>
          <span className="leads-detail-key">Account manager</span>
          <span>
            <Assignee email={client.assignedTo} directory={directory} />
          </span>
          <span className="leads-detail-key">Source</span>
          <span>{client.source || <span className="leads-dim">—</span>}</span>
          {showValue && <span className="leads-detail-key">Value</span>}
          {showValue && <span>{formatRand(client.value)}</span>}
          <span className="leads-detail-key">Next follow-up</span>
          <span>
            <FollowUpBadge lead={{ followUpDate: client.followUpDate, status: "active" }} />
          </span>
          <span className="leads-detail-key">Client since</span>
          <span>{formatDate(client.convertedAt || client.createdAt)}</span>
          {client.leadId && <span className="leads-detail-key">Origin</span>}
          {client.leadId && <span>Converted from Leads</span>}
        </div>

        {/* ---- Notes ---- */}
        <div className="leads-section-label">Notes</div>
        {client.notes && <div className="clients-notes">{client.notes}</div>}
        {!client.notes && <div className="leads-dim">No notes.</div>}

        {/* ---- Lead history ---- */}
        <div className="leads-section-label">Lead history</div>
        {history.length === 0 && (
          <div className="leads-dim">
            {canSeeLeads && leadChecked && !lead ? "This client wasn't converted from a lead." : "No lead history."}
          </div>
        )}
        {history.length > 0 && (
          <ol className="leads-timeline">
            {history.map((a) => {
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
        )}
      </div>

      {/* ---- Footer ---- */}
      {(canEdit || canDelete) && (
        <div className="leads-drawer-foot">
          {canDelete && (
            <button type="button" className="modal-btn-danger" onClick={() => onDelete(client)}>
              <Trash2 size={12} /> Delete
            </button>
          )}
          {canEdit && (
            <button type="button" className="modal-btn-primary" onClick={() => onEdit(client)}>
              <Pencil size={12} /> Edit Client
            </button>
          )}
        </div>
      )}
    </Drawer>
  );
}

export default ClientDetail;
