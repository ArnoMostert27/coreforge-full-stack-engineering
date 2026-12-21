// src/components/leads/LeadForm.jsx
// Add / edit a lead. Shows a live duplicate warning (email, number, website, name).

import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import {
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_TYPES,
  MAX_PHONES,
  PHONE_LABELS,
  PRIORITIES,
  PROJECT_TYPES,
} from "../../content/leadsConfig";
import { findDuplicates } from "../../utils/leads";
import { StatusPill } from "./LeadsShared";
import { useEscape } from "../../hooks/useEscape";

const BLANK = {
  type: "company",
  name: "",
  contactPerson: "",
  contactRole: "",
  location: "",
  email: "",
  phones: [{ label: "Mobile", number: "" }],
  website: "",
  projects: [],
  priority: "medium",
  status: "new",
  assignedTo: "",
  source: "",
  value: "",
  followUpDate: "",
};

function initialForm(lead, defaultAssignee) {
  if (!lead) return { ...BLANK, assignedTo: defaultAssignee || "" };
  const phones = lead.phones && lead.phones.length ? lead.phones.map((p) => ({ ...p })) : BLANK.phones;
  return {
    type: lead.type || "company",
    name: lead.name || "",
    contactPerson: lead.contactPerson || "",
    contactRole: lead.contactRole || "",
    location: lead.location || "",
    email: lead.email || "",
    phones,
    website: lead.website || "",
    projects: [...(lead.projects || [])],
    priority: lead.priority || "medium",
    status: lead.status || "new",
    assignedTo: lead.assignedTo || "",
    source: lead.source || "",
    value: lead.value === null || lead.value === undefined ? "" : lead.value,
    followUpDate: lead.followUpDate || "",
  };
}

function LeadForm({ lead, leads, locations, assignees, defaultAssignee, onSave, onClose, onOpenLead }) {
  const isEdit = Boolean(lead);
  const [form, setForm] = useState(() => initialForm(lead, defaultAssignee));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEscape(() => {
    if (!saving) onClose();
  });

  const isCompany = form.type === "company";

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function setPhoneCount(n) {
    setForm((f) => {
      const phones = [...f.phones];
      while (phones.length < n) phones.push({ label: PHONE_LABELS[phones.length] || "Other", number: "" });
      return { ...f, phones: phones.slice(0, n) };
    });
  }

  function setPhone(i, key, value) {
    setForm((f) => ({ ...f, phones: f.phones.map((p, idx) => (idx === i ? { ...p, [key]: value } : p)) }));
  }

  function toggleProject(p) {
    setForm((f) => {
      const has = f.projects.includes(p);
      return { ...f, projects: has ? f.projects.filter((x) => x !== p) : [...f.projects, p] };
    });
  }

  const duplicates = useMemo(() => findDuplicates(form, leads, lead ? lead.id : null), [form, leads, lead]);

  // Keep a current assignee visible even if their role changed since.
  const assigneeOptions = useMemo(() => {
    if (!form.assignedTo || assignees.some((a) => a.email === form.assignedTo)) return assignees;
    return [...assignees, { email: form.assignedTo, name: form.assignedTo }];
  }, [assignees, form.assignedTo]);

  async function handleSave() {
    setError("");
    if (!form.name.trim()) {
      setError(isCompany ? "Company name is required." : "Full name is required.");
      return;
    }
    if (!form.location.trim()) {
      setError("Location is required.");
      return;
    }
    if (form.value !== "" && (!Number.isFinite(Number(form.value)) || Number(form.value) < 0)) {
      setError("Estimated value must be a positive number.");
      return;
    }
    setSaving(true);
    try {
      await onSave(form, note);
      onClose();
    } catch (err) {
      console.error(err);
      setError("Could not save the lead. " + (err.message || ""));
      setSaving(false);
    }
  }

  let saveLabel = isEdit ? "Save Changes" : "Add Lead";
  if (saving) saveLabel = "Saving…";

  return (
    <div className="modal-overlay" onClick={() => !saving && onClose()}>
      <div className="modal-panel leads-modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{isEdit ? "Edit Lead" : "New Lead"}</div>

        {error && <div className="form-error">{error}</div>}

        {/* ---- Who ---- */}
        <div className="leads-form-section">Who</div>

        <div className="form-field">
          <label className="form-label">Company or person</label>
          <div className="leads-seg">
            {LEAD_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={form.type === t.id ? "leads-seg-btn active" : "leads-seg-btn"}
                onClick={() => set("type", t.id)}
                disabled={saving}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="form-row">
          <div className="form-field">
            <label className="form-label">{isCompany ? "Company name *" : "Full name *"}</label>
            <input
              className="form-input"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder={isCompany ? "e.g. Garden Route Logistics" : "e.g. Jan Pretorius"}
              disabled={saving}
              autoFocus
            />
          </div>
          <div className="form-field">
            <label className="form-label">Location *</label>
            <input
              className="form-input"
              list="leads-locations"
              value={form.location}
              onChange={(e) => set("location", e.target.value)}
              placeholder="e.g. Sedgefield"
              disabled={saving}
            />
            <datalist id="leads-locations">
              {locations.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </div>
        </div>

        {isCompany && (
          <div className="form-row">
            <div className="form-field">
              <label className="form-label">Contact person</label>
              <input
                className="form-input"
                value={form.contactPerson}
                onChange={(e) => set("contactPerson", e.target.value)}
                placeholder="e.g. Jan Pretorius"
                disabled={saving}
              />
            </div>
            <div className="form-field">
              <label className="form-label">Their role</label>
              <input
                className="form-input"
                value={form.contactRole}
                onChange={(e) => set("contactRole", e.target.value)}
                placeholder="e.g. Operations Manager"
                disabled={saving}
              />
            </div>
          </div>
        )}

        {/* ---- Contact details ---- */}
        <div className="leads-form-section">Contact details</div>

        <div className="form-row">
          <div className="form-field">
            <label className="form-label">Email</label>
            <input
              className="form-input"
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
              placeholder="name@company.co.za"
              disabled={saving}
            />
          </div>
          <div className="form-field">
            <label className="form-label">Website</label>
            <input
              className="form-input"
              value={form.website}
              onChange={(e) => set("website", e.target.value)}
              placeholder="www.company.co.za"
              disabled={saving}
            />
          </div>
        </div>

        <div className="form-field">
          <label className="form-label">How many contact numbers?</label>
          <div className="leads-seg">
            {Array.from({ length: MAX_PHONES }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                className={form.phones.length === n ? "leads-seg-btn active" : "leads-seg-btn"}
                onClick={() => setPhoneCount(n)}
                disabled={saving}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {form.phones.map((p, i) => (
          <div key={i} className="leads-phone-row">
            <select
              className="form-input leads-phone-label"
              value={p.label}
              onChange={(e) => setPhone(i, "label", e.target.value)}
              disabled={saving}
            >
              {PHONE_LABELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <input
              className="form-input"
              type="tel"
              value={p.number}
              onChange={(e) => setPhone(i, "number", e.target.value)}
              placeholder={"Number " + (i + 1) + " — e.g. 082 123 4567"}
              disabled={saving}
            />
          </div>
        ))}

        {/* ---- Duplicate warning ---- */}
        {duplicates.length > 0 && (
          <div className="leads-dup">
            <div className="leads-dup-title">
              <AlertTriangle size={14} /> Possible duplicate
            </div>
            {duplicates.map(({ lead: d, reasons }) => (
              <div key={d.id} className="leads-dup-row">
                <button type="button" className="leads-link" onClick={() => onOpenLead(d.id)}>
                  {d.name}
                </button>
                <StatusPill status={d.status} />
                <span className="leads-dim">{reasons.join(", ")}</span>
              </div>
            ))}
            <div className="leads-dim">You can still save if this is a different lead.</div>
          </div>
        )}

        {/* ---- The opportunity ---- */}
        <div className="leads-form-section">The opportunity</div>

        <div className="form-field">
          <label className="form-label">Projects</label>
          <div className="leads-chip-picker">
            {PROJECT_TYPES.map((p) => (
              <button
                key={p}
                type="button"
                className={form.projects.includes(p) ? "leads-chip-btn active" : "leads-chip-btn"}
                onClick={() => toggleProject(p)}
                disabled={saving}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="form-field">
          <label className="form-label">Priority</label>
          <div className="leads-seg">
            {PRIORITIES.map((p) => (
              <button
                key={p.id}
                type="button"
                style={{ "--c": p.color }}
                className={form.priority === p.id ? "leads-seg-btn leads-seg-color active" : "leads-seg-btn leads-seg-color"}
                onClick={() => set("priority", p.id)}
                disabled={saving}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="form-row">
          <div className="form-field">
            <label className="form-label">Status</label>
            <select className="form-input" value={form.status} onChange={(e) => set("status", e.target.value)} disabled={saving}>
              {LEAD_STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.hint ? s.label + " (" + s.hint + ")" : s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Assigned to</label>
            <select
              className="form-input"
              value={form.assignedTo}
              onChange={(e) => set("assignedTo", e.target.value)}
              disabled={saving}
            >
              <option value="">Unassigned</option>
              {assigneeOptions.map((a) => (
                <option key={a.email} value={a.email}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-row">
          <div className="form-field">
            <label className="form-label">Lead source</label>
            <select className="form-input" value={form.source} onChange={(e) => set("source", e.target.value)} disabled={saving}>
              <option value="">Not set</option>
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Estimated value (R)</label>
            <input
              className="form-input"
              type="number"
              min="0"
              step="500"
              inputMode="numeric"
              value={form.value}
              onChange={(e) => set("value", e.target.value)}
              placeholder="e.g. 25000"
              disabled={saving}
            />
          </div>
          <div className="form-field">
            <label className="form-label">Follow-up date</label>
            <input
              className="form-input"
              type="date"
              value={form.followUpDate}
              onChange={(e) => set("followUpDate", e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        {!isEdit && (
          <div className="form-field">
            <label className="form-label">First note (optional)</label>
            <textarea
              className="form-input form-textarea"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Met at the Sedgefield market, wants a booking system."
              disabled={saving}
            />
          </div>
        )}

        <div className="modal-actions">
          <button className="modal-btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="modal-btn-primary" onClick={handleSave} disabled={saving}>
            {saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default LeadForm;
