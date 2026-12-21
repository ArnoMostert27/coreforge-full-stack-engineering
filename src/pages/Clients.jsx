// src/pages/Clients.jsx
// Clients — every client with the same details as Leads (Dec 2026):
// company / person, contact + role, location, address, email, 1–3 numbers,
// website, projects, priority, account manager, source, value, follow-up,
// status and notes, plus the full lead history for converted clients.
//
// Click a row to open the client panel. Admin, manager and marketing add and
// edit; developers view only and never see the rand value. Deleting is
// admins only (matches the Firestore rules).
//
// Export CSV / Export PDF download every client with their contracts and
// linked projects (read-only — nothing is changed or deleted).

import { useState, useEffect, useMemo } from "react";
import AppLayout from "../components/AppLayout";
import { useAuth } from "../context/AuthContext";
import { roleOf, canEditClients, isAdminRole } from "../permissions";
import { createClient, listClients, updateClient, deleteClient, syncClientFromLead } from "../services/clientService";
import { listUsers } from "../services/userService";
import { buildClientExport, exportClientsCsv, exportClientsPdf } from "../utils/clientExport";
import { ASSIGNABLE_ROLES } from "../content/leadsConfig";
import { normalizeLocation } from "../utils/leads";
import { teamDirectory } from "../utils/people";
import ClientForm from "../components/clients/ClientForm";
import { CLIENT_STATUS_OPTIONS } from "../content/clientsConfig";
import ClientDetail from "../components/clients/ClientDetail";
import { Assignee, ProjectChips, TypeBadge } from "../components/leads/LeadsShared";
import "../components/Modal.css";
import "./Leads.css";
import "./Clients.css";

function statusLabel(value) {
  return CLIENT_STATUS_OPTIONS.find((s) => s.value === value)?.label || value;
}

function firstPhone(c) {
  if (c.phones && c.phones.length) return c.phones[0].number;
  return c.phone || "";
}

function Clients() {
  const { user, profile } = useAuth();
  const role = roleOf(profile);
  const canEdit = canEditClients(role);
  const canDelete = isAdminRole(role);

  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState("");
  const [exportError, setExportError] = useState("");
  const [error, setError] = useState("");
  const [directory, setDirectory] = useState([]);

  const [formClient, setFormClient] = useState(null); // null = closed, "new" or a client
  const [detailId, setDetailId] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Reload after a save, sync or delete (the list stays on screen meanwhile).
  async function loadClients() {
    setError("");
    try {
      const data = await listClients();
      setClients(data);
    } catch (err) {
      console.error(err);
      setError("Could not load clients.");
    }
  }

  // First load.
  useEffect(() => {
    let cancelled = false;
    listClients()
      .then((data) => {
        if (!cancelled) setClients(data);
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) setError("Could not load clients.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

  const assignees = useMemo(
    () => directory.filter((p) => ASSIGNABLE_ROLES.includes(p.role)).map((p) => ({ email: p.email, name: p.name })),
    [directory]
  );

  const locations = useMemo(() => {
    const map = new Map();
    clients.forEach((c) => {
      const loc = normalizeLocation(c.location || "");
      if (loc && !map.has(loc.toLowerCase())) map.set(loc.toLowerCase(), loc);
    });
    return [...map.values()].sort((a, b) => a.localeCompare(b, "en-ZA"));
  }, [clients]);

  const detailClient = detailId ? clients.find((c) => c.id === detailId) || null : null;

  async function handleSave(data) {
    if (formClient === "new") await createClient(data, user?.uid);
    else await updateClient(formClient.id, data);
    await loadClients();
  }

  async function handleSync(client, lead) {
    await syncClientFromLead(client, lead);
    await loadClients();
  }

  function askDelete(c) {
    setDeleteTarget({ id: c.id, name: c.companyName });
  }
  function cancelDelete() {
    if (deleting) return;
    setDeleteTarget(null);
  }
  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteClient(deleteTarget.id);
      setDeleteTarget(null);
      setDetailId(null);
      await loadClients();
    } catch (err) {
      console.error(err);
      setError("Could not delete client.");
    } finally {
      setDeleting(false);
    }
  }

  async function handleExport(kind) {
    setExporting(kind);
    setExportError("");
    try {
      const rows = await buildClientExport({ directory, includeValue: canEdit });
      if (kind === "csv") exportClientsCsv(rows);
      else exportClientsPdf(rows);
    } catch (err) {
      console.error(err);
      setExportError("Could not export clients. " + (err.message || ""));
    } finally {
      setExporting("");
    }
  }

  let csvLabel = "Export CSV";
  if (exporting === "csv") csvLabel = "Exporting…";
  let pdfLabel = "Export PDF";
  if (exporting === "pdf") pdfLabel = "Exporting…";

  return (
    <AppLayout>
      <div className="clients-head">
        <div className="page-title">Clients</div>
        <div className="clients-head-actions">
          <button className="clients-export-btn" onClick={() => handleExport("csv")} disabled={!!exporting || clients.length === 0}>
            {csvLabel}
          </button>
          <button className="clients-export-btn" onClick={() => handleExport("pdf")} disabled={!!exporting || clients.length === 0}>
            {pdfLabel}
          </button>
          {canEdit && (
            <button className="clients-new-btn" onClick={() => setFormClient("new")}>
              New Client
            </button>
          )}
        </div>
      </div>
      {exportError && <div className="clients-status clients-error">{exportError}</div>}

      {loading && <div className="clients-status">Loading clients…</div>}
      {error && <div className="clients-status clients-error">{error}</div>}

      {!loading && !error && clients.length === 0 && (
        <div className="clients-empty">No clients yet. Add your first client to get started.</div>
      )}

      {!loading && !error && clients.length > 0 && (
        <div className="clients-table">
          <div className="clients-row clients-row-header">
            <div className="clients-cell clients-cell-name">Client</div>
            <div className="clients-cell clients-cell-location">Location</div>
            <div className="clients-cell clients-cell-phone">Contact</div>
            <div className="clients-cell clients-cell-projects">Projects</div>
            <div className="clients-cell clients-cell-manager">Manager</div>
            <div className="clients-cell clients-cell-status">Status</div>
            <div className="clients-cell clients-cell-actions">Actions</div>
          </div>

          {clients.map((c) => (
            <div
              className="clients-row clients-row-click"
              key={c.id}
              role="button"
              tabIndex={0}
              onClick={() => setDetailId(c.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setDetailId(c.id);
              }}
            >
              <div className="clients-cell clients-cell-name">
                <div className="leads-name-line">
                  <span className="leads-name">{c.companyName}</span>
                  <TypeBadge type={c.type || "company"} />
                </div>
                {c.primaryContact && c.type !== "person" && (
                  <div className="leads-sub">
                    <span>
                      {c.primaryContact}
                      {c.contactRole ? " · " + c.contactRole : ""}
                    </span>
                  </div>
                )}
              </div>
              <div className="clients-cell clients-cell-location">{c.location || "—"}</div>
              <div className="clients-cell clients-cell-phone">
                <div className="clients-contact-line">{c.email || "—"}</div>
                {firstPhone(c) && <div className="clients-contact-line leads-dim">{firstPhone(c)}</div>}
              </div>
              <div className="clients-cell clients-cell-projects">
                <ProjectChips projects={c.projects} />
              </div>
              <div className="clients-cell clients-cell-manager">
                <Assignee email={c.assignedTo} directory={directory} />
              </div>
              <div className="clients-cell clients-cell-status">
                <span className={"clients-badge status-" + c.status}>{statusLabel(c.status)}</span>
              </div>
              <div className="clients-cell clients-cell-actions" onClick={(e) => e.stopPropagation()}>
                {canEdit && (
                  <button className="clients-action-btn" onClick={() => setFormClient(c)}>
                    Edit
                  </button>
                )}
                {canDelete && (
                  <button className="clients-action-btn clients-action-danger" onClick={() => askDelete(c)}>
                    Delete
                  </button>
                )}
                {!canEdit && !canDelete && <span className="clients-view-only">View only</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ---- Client panel ---- */}
      {detailClient && (
        <ClientDetail
          client={detailClient}
          directory={directory}
          canEdit={canEdit}
          canDelete={canDelete}
          canSeeLeads={canEdit}
          showValue={canEdit}
          onClose={() => setDetailId(null)}
          onEdit={(c) => setFormClient(c)}
          onDelete={askDelete}
          onSync={handleSync}
        />
      )}

      {/* ---- Add / edit ---- */}
      {formClient && (
        <ClientForm
          client={formClient === "new" ? null : formClient}
          assignees={assignees}
          locations={locations}
          showValue={canEdit}
          onSave={handleSave}
          onClose={() => setFormClient(null)}
        />
      )}

      {/* ---- Confirm delete ---- */}
      {deleteTarget && (
        <div className="modal-overlay" onClick={cancelDelete}>
          <div className="modal-panel modal-panel-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Delete Client</div>
            <p className="modal-text">
              Are you sure you want to delete <span className="modal-emphasis">{deleteTarget.name}</span>? This action cannot be
              undone.
            </p>
            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={cancelDelete} disabled={deleting}>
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

export default Clients;
