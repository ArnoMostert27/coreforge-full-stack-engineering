// src/pages/Leads.jsx
// Leads — the company's sales pipeline (Dec 2026, V2).
//
// Who sees it: admin, manager, marketing (see permissions.js + firestore.rules).
// Everyone with access can add, edit, change status, note and contact.
// Deleting is admins only (same as Clients).
//
// Features: company / person, free-text location with suggestions, 1–3
// contact numbers, projects as chips, priority, assigned to, source,
// estimated value, follow-up date, status colours, status summary bar,
// search + filters, group by, sort, list / Kanban views, duplicate warning,
// email templates (Gmail / mail app / copy — no EmailJS), call + WhatsApp
// buttons, activity log, Not interested = do not contact, convert to client,
// CSV import (checked before saving) and CSV export of the leads shown.

import { useEffect, useMemo, useState } from "react";
import { Plus, Search, LayoutList, Columns3, X, AlertTriangle, Upload, Download } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { useAuth } from "../context/AuthContext";
import { useActor } from "../hooks/useActor";
import { roleOf, isAdminRole, canEditClients } from "../permissions";
import { listUsers } from "../services/userService";
import {
  subscribeLeads,
  createLead,
  updateLead,
  changeStatus,
  setFollowUp,
  addNote,
  logContact,
  convertToClient,
  deleteLead,
  importLeads,
} from "../services/leadService";
import {
  ASSIGNABLE_ROLES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_TYPES,
  PRIORITIES,
  PROJECT_TYPES,
  STATUS_MAP,
} from "../content/leadsConfig";
import {
  EMPTY_FILTERS,
  FOLLOW_UP_FILTERS,
  GROUP_OPTIONS,
  SORT_OPTIONS,
  dueFollowUpCount,
  filterLeads,
  formatRand,
  groupLeads,
  hasActiveFilters,
  normalizeLocation,
  openPipelineValue,
  sortLeads,
  statusCounts,
} from "../utils/leads";
import { emailKey, teamDirectory } from "../utils/people";
import { exportLeadsCsv } from "../utils/leadsCsv";
import LeadForm from "../components/leads/LeadForm";
import LeadDetail from "../components/leads/LeadDetail";
import EmailComposer from "../components/leads/EmailComposer";
import LeadsList from "../components/leads/LeadsList";
import LeadsBoard from "../components/leads/LeadsBoard";
import LeadsImport from "../components/leads/LeadsImport";
import "../components/Modal.css";
import "./Leads.css";

// ---- Remember view / sort / group on this device ----
const PREFS_KEY = "cf.leads.prefs";

function loadPrefs() {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePrefs(prefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // storage unavailable — preferences just won't persist
  }
}

function Leads() {
  const { profile } = useAuth();
  const actor = useActor();
  const role = roleOf(profile);
  const canDelete = isAdminRole(role);
  const canConvert = canEditClients(role);

  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [directory, setDirectory] = useState([]);

  const [prefs] = useState(loadPrefs);
  const [view, setView] = useState(prefs.view || "list");
  const [sortKey, setSortKey] = useState(prefs.sortKey || "priority_desc");
  const [groupKey, setGroupKey] = useState(prefs.groupKey || "none");
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const [formLead, setFormLead] = useState(null); // null = closed, "new" or a lead
  const [detailId, setDetailId] = useState(null);
  const [emailLead, setEmailLead] = useState(null);
  const [pendingStatus, setPendingStatus] = useState(null); // { lead, status }
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // ---- Live leads ----
  useEffect(() => {
    const unsub = subscribeLeads(
      (rows) => {
        setLeads(rows);
        setLoading(false);
        setError("");
      },
      () => {
        setError("Could not load leads. Check that your role has access.");
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  // ---- Team directory (names + Assigned to list) ----
  useEffect(() => {
    let cancelled = false;
    listUsers()
      .then((users) => {
        if (!cancelled) setDirectory(teamDirectory(users));
      })
      .catch((err) => console.error("Team directory failed:", err));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    savePrefs({ view, sortKey, groupKey });
  }, [view, sortKey, groupKey]);

  const assignees = useMemo(
    () => directory.filter((p) => ASSIGNABLE_ROLES.includes(p.role)).map((p) => ({ email: p.email, name: p.name })),
    [directory]
  );

  const defaultAssignee = assignees.some((a) => a.email === emailKey(actor.email)) ? emailKey(actor.email) : "";

  const locations = useMemo(() => {
    const map = new Map();
    leads.forEach((l) => {
      const loc = normalizeLocation(l.location || "");
      if (loc && !map.has(loc.toLowerCase())) map.set(loc.toLowerCase(), loc);
    });
    return [...map.values()].sort((a, b) => a.localeCompare(b, "en-ZA"));
  }, [leads]);

  // ---- Filter → sort → group ----
  const withoutStatus = useMemo(() => filterLeads(leads, { ...filters, statuses: [] }), [leads, filters]);
  const counts = useMemo(() => statusCounts(withoutStatus), [withoutStatus]);
  const filtered = useMemo(() => filterLeads(leads, filters), [leads, filters]);
  const sorted = useMemo(() => sortLeads(filtered, sortKey), [filtered, sortKey]);
  const groups = useMemo(() => groupLeads(sorted, groupKey, directory), [sorted, groupKey, directory]);

  const pipeline = openPipelineValue(withoutStatus);
  const dueCount = dueFollowUpCount(leads);
  const detailLead = detailId ? leads.find((l) => l.id === detailId) || null : null;
  const filtersOn = hasActiveFilters(filters);

  function setFilter(key, value) {
    setFilters((f) => ({ ...f, [key]: value }));
  }

  function toggleStatusFilter(id) {
    setFilters((f) => {
      const has = f.statuses.includes(id);
      return { ...f, statuses: has ? f.statuses.filter((s) => s !== id) : [...f.statuses, id] };
    });
  }

  // ---- Actions ----
  async function guard(fn) {
    setActionError("");
    try {
      await fn();
    } catch (err) {
      console.error(err);
      setActionError("Could not save the change. " + (err.message || ""));
      throw err;
    }
  }

  function requestStatus(lead, status) {
    if (lead.status === status) return Promise.resolve();
    if (status === "not_interested") {
      setPendingStatus({ lead, status });
      return Promise.resolve();
    }
    return guard(() => changeStatus(lead, status, actor)).catch(() => {});
  }

  async function confirmPendingStatus() {
    if (!pendingStatus) return;
    const { lead, status } = pendingStatus;
    setPendingStatus(null);
    await guard(() => changeStatus(lead, status, actor)).catch(() => {});
  }

  async function handleSave(form, note) {
    if (formLead === "new") await createLead(form, note, actor);
    else await updateLead(formLead, form, actor);
  }

  function handleContact(lead, channel, number) {
    const text = channel === "call" ? "Called " + number : "Opened WhatsApp to " + number;
    guard(() => logContact(lead, channel, text, actor)).catch(() => {});
  }

  function handleEmailOpened({ templateLabel, how, markContacted }) {
    const lead = emailLead;
    setEmailLead(null);
    if (!lead) return;
    const where = how === "gmail" ? "Gmail" : "mail app";
    guard(() => logContact(lead, "email", "Email drafted in " + where + ": " + templateLabel, actor, markContacted)).catch(
      () => {}
    );
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteLead(deleteTarget, actor);
      setDeleteTarget(null);
      setDetailId(null);
    } catch (err) {
      console.error(err);
      setActionError("Could not delete the lead.");
    } finally {
      setDeleting(false);
    }
  }

  function openLead(id) {
    setFormLead(null);
    setDetailId(id);
  }

  // ---- Render ----
  return (
    <AppLayout>
      <div className="leads-head">
        <div>
          <div className="page-title">Leads</div>
          <div className="leads-head-sub">Track every lead from first contact to client.</div>
        </div>
        <div className="leads-head-actions">
          <div className="leads-view-toggle" role="group" aria-label="View">
            <button
              type="button"
              className={view === "list" ? "leads-view-btn active" : "leads-view-btn"}
              onClick={() => setView("list")}
              title="List view"
            >
              <LayoutList size={14} /> List
            </button>
            <button
              type="button"
              className={view === "board" ? "leads-view-btn active" : "leads-view-btn"}
              onClick={() => setView("board")}
              title="Kanban view"
            >
              <Columns3 size={14} /> Kanban
            </button>
          </div>
          <button type="button" className="leads-csv-btn" onClick={() => setImportOpen(true)} title="Import leads from a CSV file">
            <Upload size={14} /> Import
          </button>
          <button
            type="button"
            className="leads-csv-btn"
            onClick={() => exportLeadsCsv(sorted, directory)}
            disabled={sorted.length === 0}
            title="Export the leads shown (filters apply) to CSV"
          >
            <Download size={14} /> Export
          </button>
          <button className="leads-new-btn" onClick={() => setFormLead("new")}>
            <Plus size={14} /> New Lead
          </button>
        </div>
      </div>

      {/* ---- Status summary bar ---- */}
      <div className="leads-summary">
        <button
          type="button"
          className={filters.statuses.length === 0 ? "leads-sum-chip active" : "leads-sum-chip"}
          onClick={() => setFilter("statuses", [])}
        >
          <span className="leads-sum-label">All</span>
          <span className="leads-sum-count">{withoutStatus.length}</span>
        </button>
        {LEAD_STATUSES.map((s) => (
          <button
            key={s.id}
            type="button"
            style={{ "--c": s.color }}
            className={filters.statuses.includes(s.id) ? "leads-sum-chip status active" : "leads-sum-chip status"}
            onClick={() => toggleStatusFilter(s.id)}
            title={s.hint || s.label}
          >
            <span className="leads-dot" />
            <span className="leads-sum-label">{s.label}</span>
            <span className="leads-sum-count">{counts[s.id]}</span>
          </button>
        ))}
        <div className="leads-sum-stats">
          <span className="leads-sum-stat">
            Open pipeline <strong>{formatRand(pipeline)}</strong>
          </span>
          <button
            type="button"
            className={filters.followUp === "due" ? "leads-sum-due active" : "leads-sum-due"}
            onClick={() => setFilter("followUp", filters.followUp === "due" ? "" : "due")}
            disabled={dueCount === 0 && filters.followUp !== "due"}
          >
            <AlertTriangle size={12} /> {dueCount} follow-up{dueCount === 1 ? "" : "s"} due
          </button>
        </div>
      </div>

      {/* ---- Toolbar ---- */}
      <div className="leads-toolbar">
        <div className="leads-search">
          <Search size={14} />
          <input
            value={filters.search}
            onChange={(e) => setFilter("search", e.target.value)}
            placeholder="Search name, email, number, location…"
          />
          {filters.search && (
            <button type="button" className="leads-icon-btn" onClick={() => setFilter("search", "")} aria-label="Clear search">
              <X size={12} />
            </button>
          )}
        </div>

        <select className="leads-filter" value={filters.type} onChange={(e) => setFilter("type", e.target.value)}>
          <option value="">Company + person</option>
          {LEAD_TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>

        <select className="leads-filter" value={filters.location} onChange={(e) => setFilter("location", e.target.value)}>
          <option value="">All locations</option>
          {locations.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>

        <select className="leads-filter" value={filters.project} onChange={(e) => setFilter("project", e.target.value)}>
          <option value="">All projects</option>
          {PROJECT_TYPES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select className="leads-filter" value={filters.priority} onChange={(e) => setFilter("priority", e.target.value)}>
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>

        <select className="leads-filter" value={filters.assignedTo} onChange={(e) => setFilter("assignedTo", e.target.value)}>
          <option value="">Anyone</option>
          <option value="unassigned">Unassigned</option>
          {assignees.map((a) => (
            <option key={a.email} value={a.email}>
              {a.name}
            </option>
          ))}
        </select>

        <select className="leads-filter" value={filters.source} onChange={(e) => setFilter("source", e.target.value)}>
          <option value="">All sources</option>
          {LEAD_SOURCES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select className="leads-filter" value={filters.followUp} onChange={(e) => setFilter("followUp", e.target.value)}>
          {FOLLOW_UP_FILTERS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>

        {filtersOn && (
          <button type="button" className="leads-clear-btn" onClick={() => setFilters(EMPTY_FILTERS)}>
            <X size={12} /> Clear filters
          </button>
        )}

        <div className="leads-toolbar-right">
          {view === "list" && (
            <label className="leads-inline-label">
              Group
              <select className="leads-filter" value={groupKey} onChange={(e) => setGroupKey(e.target.value)}>
                {GROUP_OPTIONS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="leads-inline-label">
            Sort
            <select className="leads-filter" value={sortKey} onChange={(e) => setSortKey(e.target.value)}>
              {SORT_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {actionError && <div className="leads-status leads-error">{actionError}</div>}
      {loading && <div className="leads-status">Loading leads…</div>}
      {error && <div className="leads-status leads-error">{error}</div>}

      {!loading && !error && leads.length === 0 && (
        <div className="leads-empty">No leads yet. Add your first lead to get started.</div>
      )}

      {!loading && !error && leads.length > 0 && sorted.length === 0 && (
        <div className="leads-empty">No leads match these filters.</div>
      )}

      {!loading && !error && sorted.length > 0 && view === "list" && (
        <LeadsList
          groups={groups}
          directory={directory}
          onOpen={setDetailId}
          onStatusChange={requestStatus}
          onEmail={setEmailLead}
          onContact={handleContact}
        />
      )}

      {!loading && !error && leads.length > 0 && view === "board" && (
        <LeadsBoard
          leads={sorted}
          visibleStatuses={filters.statuses}
          directory={directory}
          onOpen={setDetailId}
          onStatusChange={requestStatus}
          onEmail={setEmailLead}
          onContact={handleContact}
        />
      )}

      {/* ---- Drawer ---- */}
      {detailLead && (
        <LeadDetail
          lead={detailLead}
          directory={directory}
          canDelete={canDelete}
          canConvert={canConvert}
          onClose={() => setDetailId(null)}
          onEdit={(lead) => setFormLead(lead)}
          onDelete={(lead) => setDeleteTarget(lead)}
          onStatusChange={requestStatus}
          onEmail={setEmailLead}
          onContact={handleContact}
          onAddNote={(lead, text) => guard(() => addNote(lead, text, actor))}
          onFollowUp={(lead, iso) => guard(() => setFollowUp(lead, iso, actor))}
          onConvert={(lead) => guard(() => convertToClient(lead, actor))}
        />
      )}

      {/* ---- Add / edit ---- */}
      {formLead && (
        <LeadForm
          lead={formLead === "new" ? null : formLead}
          leads={leads}
          locations={locations}
          assignees={assignees}
          defaultAssignee={defaultAssignee}
          onSave={handleSave}
          onClose={() => setFormLead(null)}
          onOpenLead={openLead}
        />
      )}

      {/* ---- CSV import ---- */}
      {importOpen && (
        <LeadsImport
          existingLeads={leads}
          assignees={assignees}
          onImport={(items, fileName) => importLeads(items, actor, fileName)}
          onClose={() => setImportOpen(false)}
        />
      )}

      {/* ---- Email template ---- */}
      {emailLead && (
        <EmailComposer
          lead={emailLead}
          senderName={actor.name}
          onClose={() => setEmailLead(null)}
          onOpened={handleEmailOpened}
        />
      )}

      {/* ---- Confirm: Not interested ---- */}
      {pendingStatus && (
        <div className="modal-overlay" onClick={() => setPendingStatus(null)}>
          <div className="modal-panel modal-panel-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Mark as Not interested?</div>
            <p className="modal-text">
              <span className="modal-emphasis">{pendingStatus.lead.name}</span> will be flagged{" "}
              <span className="modal-emphasis">do not contact</span>. Call, WhatsApp and email buttons are switched off
              for this lead.
            </p>
            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={() => setPendingStatus(null)}>
                Cancel
              </button>
              <button className="modal-btn-danger" onClick={confirmPendingStatus}>
                {STATUS_MAP.not_interested.label}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---- Confirm: delete ---- */}
      {deleteTarget && (
        <div className="modal-overlay" onClick={() => !deleting && setDeleteTarget(null)}>
          <div className="modal-panel modal-panel-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Delete Lead</div>
            <p className="modal-text">
              Are you sure you want to delete <span className="modal-emphasis">{deleteTarget.name}</span> and its
              activity history? This action cannot be undone.
            </p>
            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Cancel
              </button>
              <button className="modal-btn-danger" onClick={confirmDelete} disabled={deleting}>
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export default Leads;
