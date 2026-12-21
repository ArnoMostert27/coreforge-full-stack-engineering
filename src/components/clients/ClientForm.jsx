// src/components/clients/ClientForm.jsx
// Add / edit a client — the same details as a lead, plus the client's
// status, address and notes.

import { useMemo, useState } from "react";
import { LEAD_SOURCES, LEAD_TYPES, MAX_PHONES, PHONE_LABELS, PRIORITIES, PROJECT_TYPES } from "../../content/leadsConfig";
import { useEscape } from "../../hooks/useEscape";
import { CLIENT_STATUS_OPTIONS } from "../../content/clientsConfig";

const BLANK = {
  type: "company",
  companyName: "",
  primaryContact: "",
  contactRole: "",
  location: "",
  address: "",
  email: "",
  website: "",
  phones: [{ label: "Mobile", number: "" }],
  projects: [],
  priority: "",
  status: "active",
  assignedTo: "",
  source: "",
  value: "",
  followUpDate: "",
  notes: "",
};

function initialForm(c) {
  if (!c) return { ...BLANK };
  let phones = BLANK.phones;
  if (c.phones && c.phones.length) phones = c.phones.map((p) => ({ ...p }));
  else if (c.phone) phones = [{ label: "Mobile", number: c.phone }]; // older clients
  return {
    type: c.type || "company",
    companyName: c.companyName || "",
    primaryContact: c.primaryContact || "",
    contactRole: c.contactRole || "",
    location: c.location || "",
    address: c.address || "",
    email: c.email || "",
    website: c.website || "",
    phones,
    projects: [...(c.projects || [])],
    priority: c.priority || "",
    status: c.status || "lead",
    assignedTo: c.assignedTo || "",
    source: c.source || "",
    value: c.value === null || c.value === undefined ? "" : c.value,
    followUpDate: c.followUpDate || "",
    notes: c.notes || "",
  };
}

function ClientForm({ client, assignees, locations, showValue, onSave, onClose }) {
  const isEdit = Boolean(client);
  const [form, setForm] = useState(() => initialForm(client));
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

  const assigneeOptions = useMemo(() => {
    if (!form.assignedTo || assignees.some((a) => a.email === form.assignedTo)) return assignees;
    return [...assignees, { email: form.assignedTo, name: form.assignedTo }];
  }, [assignees, form.assignedTo]);

  async function handleSave() {
    setError("");
    if (!form.companyName.trim()) {
      setError(isCompany ? "Company name is required." : "Full name is required.");
      return;
    }
    if (form.value !== "" && (!Number.isFinite(Number(form.value)) || Number(form.value) < 0)) {
      setError("Value must be a positive number.");
      return;
    }
    setSaving(true);
    try {
      // People: the client's own name is the contact.
      const data = isCompany ? form : { ...form, primaryContact: form.companyName };
      await onSave(data);
      onClose();
    } catch (err) {
      console.error(err);
      setError("Could not save client. " + (err.message || ""));
      setSaving(false);
    }
  }

  let saveLabel = isEdit ? "Save Changes" : "Create Client";
  if (saving) saveLabel = "Saving…";

  return (
    <div className="modal-overlay" onClick={() => !saving && onClose()}>
      <div className="modal-panel leads-modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{isEdit ? "Edit Client" : "New Client"}</div>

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
              value={form.companyName}
              onChange={(e) => set("companyName", e.target.value)}
              disabled={saving}
              autoFocus
            />
          </div>
          <div className="form-field">
            <label className="form-label">Status</label>
            <select className="form-input" value={form.status} onChange={(e) => set("status", e.target.value)} disabled={saving}>
              {CLIENT_STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isCompany && (
          <div className="form-row">
            <div className="form-field">
              <label className="form-label">Primary contact</label>
              <input
                className="form-input"
                value={form.primaryContact}
                onChange={(e) => set("primaryContact", e.target.value)}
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

        <div className="form-row">
          <div className="form-field">
            <label className="form-label">Location</label>
            <input
              className="form-input"
              list="clients-locations"
              value={form.location}
              onChange={(e) => set("location", e.target.value)}
              placeholder="e.g. Sedgefield"
              disabled={saving}
            />
            <datalist id="clients-locations">
              {locations.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </div>
          <div className="form-field">
            <label className="form-label">Address</label>
            <input
              className="form-input"
              value={form.address}
              onChange={(e) => set("address", e.target.value)}
              placeholder="Street address (optional)"
              disabled={saving}
            />
          </div>
        </div>

        {/* ---- Contact details ---- */}
        <div className="leads-form-section">Contact details</div>

        <div className="form-row">
          <div className="form-field">
            <label className="form-label">Email</label>
            <input className="form-input" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} disabled={saving} />
          </div>
          <div className="form-field">
            <label className="form-label">Website</label>
            <input className="form-input" value={form.website} onChange={(e) => set("website", e.target.value)} disabled={saving} />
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
            <select className="form-input leads-phone-label" value={p.label} onChange={(e) => setPhone(i, "label", e.target.value)} disabled={saving}>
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

        {/* ---- The work ---- */}
        <div className="leads-form-section">The work</div>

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
                onClick={() => set("priority", form.priority === p.id ? "" : p.id)}
                disabled={saving}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="form-row">
          <div className="form-field">
            <label className="form-label">Account manager</label>
            <select className="form-input" value={form.assignedTo} onChange={(e) => set("assignedTo", e.target.value)} disabled={saving}>
              <option value="">None</option>
              {assigneeOptions.map((a) => (
                <option key={a.email} value={a.email}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">Source</label>
            <select className="form-input" value={form.source} onChange={(e) => set("source", e.target.value)} disabled={saving}>
              <option value="">Not set</option>
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-row">
          {showValue && (
            <div className="form-field">
              <label className="form-label">Value (R)</label>
              <input
                className="form-input"
                type="number"
                min="0"
                step="500"
                inputMode="numeric"
                value={form.value}
                onChange={(e) => set("value", e.target.value)}
                disabled={saving}
              />
            </div>
          )}
          <div className="form-field">
            <label className="form-label">Next follow-up</label>
            <input
              className="form-input"
              type="date"
              value={form.followUpDate}
              onChange={(e) => set("followUpDate", e.target.value)}
              disabled={saving}
            />
          </div>
        </div>

        <div className="form-field">
          <label className="form-label">Notes</label>
          <textarea
            className="form-input form-textarea"
            rows={3}
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
            disabled={saving}
          />
        </div>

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

export default ClientForm;
