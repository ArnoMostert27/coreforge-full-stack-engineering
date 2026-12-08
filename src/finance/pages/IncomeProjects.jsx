// src/finance/pages/IncomeProjects.jsx
// Projects that are actively bringing in money. Stop one when the money stops;
// restart it if it picks up again. The history of starts/stops is kept.

import { useState } from "react";
import { Plus, Pencil } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { saveIncomeProject, setIncomeProjectStatus, logProjectIncome } from "../services/financeDb";
import { round } from "../services/financeCalc";
import { Card, Empty, Modal, Field, Money, Pill, PayDialog } from "../components/ui";
import { day } from "../components/format";
import { useAction } from "../components/useAction";

function IncomeProjects() {
  const [editing, setEditing] = useState(null);
  return (
    <FinanceLayout section="recurring" tab="projects" title="Income Projects" actions={<button className="fin-btn" onClick={() => setEditing({})}><Plus size={14} /> Add project</button>}>
      <ProjectsBody onEdit={setEditing} />
      {editing && <ProjectForm project={editing} onClose={() => setEditing(null)} />}
    </FinanceLayout>
  );
}

function ProjectsBody({ onEdit }) {
  const { data, entries, actor } = useFinance();
  const [logging, setLogging] = useState(null);
  const [toggling, setToggling] = useState(null);
  const earned = (id) => round(entries.filter((e) => e.incomeProjectId === id).reduce((s, e) => s + (e.reversalOf ? -e.amount : e.amount), 0));
  const list = [...data.projects].sort((a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) || a.name.localeCompare(b.name));
  const active = list.filter((p) => p.status === "active");

  return (
    <>
      <div className="fin-summary-line">
        {active.length} active · expected <Money value={active.reduce((s, p) => s + (Number(p.expectedMonthly) || 0), 0)} tone="in" /> a month
      </div>
      {list.length === 0 && <Card><Empty>No income projects yet. Add each project that's bringing in money.</Empty></Card>}
      <div className="fin-proj-grid">
        {list.map((p) => (
          <div className={"fin-proj" + (p.status !== "active" ? " is-stopped" : "")} key={p.id}>
            <div className="fin-proj-top">
              <div>
                <div className="fin-proj-name">{p.name}</div>
                <div className="fin-proj-client">{p.clientName || "—"}</div>
              </div>
              <Pill tone={p.status === "active" ? "ok" : ""}>{p.status === "active" ? "Active" : "Stopped"}</Pill>
            </div>
            <div className="fin-proj-nums">
              <div><span className="fin-label">Expected / month</span><Money value={p.expectedMonthly || 0} /></div>
              <div><span className="fin-label">Earned to date</span><Money value={earned(p.id)} tone="in" /></div>
            </div>
            <div className="fin-proj-log">
              {(p.log || []).slice(-3).reverse().map((l, i) => (
                <div key={i}>{l.action} {day(l.at)} by {l.byName}{l.note ? ` — ${l.note}` : ""}</div>
              ))}
            </div>
            <div className="fin-proj-actions">
              {p.status === "active" && <button className="fin-btn small primary" onClick={() => setLogging(p)}>Log income</button>}
              <button className={"fin-btn small" + (p.status === "active" ? " danger-ghost" : "")} onClick={() => setToggling(p)}>{p.status === "active" ? "Stop" : "Restart"}</button>
              <button className="fin-icon-btn" title="Edit" onClick={() => onEdit(p)}><Pencil size={14} /></button>
            </div>
          </div>
        ))}
      </div>
      <div className="fin-footnote">Earned to date counts money-in entries tagged to the project (Log income, recurring income or a manual entry). Invoice payments aren't tagged automatically.</div>

      {logging && (
        <PayDialog
          title={`Log income — ${logging.name}`}
          amount={logging.expectedMonthly || ""}
          editableAmount
          confirmLabel="Log income"
          onConfirm={(x) => logProjectIncome(actor, data.locks, logging, x)}
          onClose={() => setLogging(null)}
        />
      )}
      {toggling && <ToggleDialog project={toggling} onClose={() => setToggling(null)} />}
    </>
  );
}

function ToggleDialog({ project, onClose }) {
  const { actor } = useFinance();
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction();
  const stopping = project.status === "active";
  return (
    <Modal title={`${stopping ? "Stop" : "Restart"} ${project.name}?`} onClose={onClose}>
      <p className="fin-modal-text">{stopping ? "Use this when no more money is coming in from this project. Its history and earnings stay." : "Mark this project as bringing in money again."}</p>
      <Field label="Note"><input className="fin-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={stopping ? "e.g. Contract ended" : "e.g. New phase signed"} /></Field>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className={"fin-btn " + (stopping ? "danger" : "primary")} disabled={busy} onClick={() => run(() => setIncomeProjectStatus(actor, project, stopping ? "stopped" : "active", note.trim()), onClose)}>{stopping ? "Stop project" : "Restart project"}</button>
      </div>
    </Modal>
  );
}

function ProjectForm({ project, onClose }) {
  const { actor, data } = useFinance();
  const [f, setF] = useState({ name: "", clientName: "", expectedMonthly: "", notes: "", ...project });
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Modal title={project.id ? "Edit income project" : "Add income project"} onClose={onClose}>
      <div className="fin-form">
        <Field label="Project name"><input className="fin-input" value={f.name} onChange={set("name")} list="cf-projects" placeholder="e.g. Athena booking platform" /></Field>
        <datalist id="cf-projects">{data.cfProjects.map((p) => <option key={p.id} value={p.name} />)}</datalist>
        <Field label="Client" half><input className="fin-input" value={f.clientName} onChange={set("clientName")} list="cf-clients" /></Field>
        <datalist id="cf-clients">{data.clients.map((c) => <option key={c.id} value={c.companyName} />)}</datalist>
        <Field label="Expected per month (R)" half><input type="number" step="0.01" className="fin-input" value={f.expectedMonthly} onChange={set("expectedMonthly")} /></Field>
        <Field label="Notes"><input className="fin-input" value={f.notes} onChange={set("notes")} /></Field>
      </div>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy} onClick={() => run(() => saveIncomeProject(actor, f), onClose)}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </Modal>
  );
}

export default IncomeProjects;
