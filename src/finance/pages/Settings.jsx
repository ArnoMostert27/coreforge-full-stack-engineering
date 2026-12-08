// src/finance/pages/Settings.jsx
// General (invoice-payment account, profit split), Categories, Month Lock, Audit Trail.

import { useEffect, useState } from "react";
import { Plus, Pencil, Lock, Unlock } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { saveSettings, saveCategory, lockMonth, loadAudit, seedDefaultCategories, monthKeyOf } from "../services/financeDb";
import { totals, inMonth, monthLabel, shiftMonth } from "../services/financeCalc";
import { Card, Empty, Modal, Field, Money, Pill, AccountSelect } from "../components/ui";
import { day } from "../components/format";
import { useAction } from "../components/useAction";

// ---------------- General ----------------

export function General() {
  return (
    <FinanceLayout section="settings" tab="general" title="Settings">
      <GeneralBody />
    </FinanceLayout>
  );
}

function GeneralBody() {
  const { data, actor } = useFinance();
  const [paymentsAccountId, setPA] = useState(data.settings.paymentsAccountId);
  const [split, setSplit] = useState(data.settings.split.map((s) => ({ ...s })));
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);
  const total = split.reduce((s, x) => s + (Number(x.pct) || 0), 0);
  const upd = (i, k, v) => setSplit((list) => list.map((x, j) => (j === i ? { ...x, [k]: k === "pct" ? v : v } : x)));

  return (
    <div className="fin-two">
      <Card title="Invoice payments">
        <p className="fin-modal-text">Payments recorded on invoices (Money → Payments) count as income automatically. Choose the account they land in, so balances add up.</p>
        <Field label="Invoice payments go into"><AccountSelect value={paymentsAccountId} onChange={setPA} includeEmpty /></Field>
      </Card>
      <Card title="Profit split">
        {split.map((s, i) => (
          <div className="fin-split-edit" key={s.key + i}>
            <input className="fin-input" value={s.label} onChange={(e) => upd(i, "label", e.target.value)} />
            <input className="fin-input" type="number" step="1" value={s.pct} onChange={(e) => upd(i, "pct", e.target.value)} />
            <span>%</span>
          </div>
        ))}
        <div className={"fin-summary-line" + (total !== 100 ? " fin-text-bad" : "")}>Total {total}% {total !== 100 && "— must be 100%"}</div>
      </Card>
      <div className="fin-settings-save">
        {error && <div className="fin-error">{error}</div>}
        {saved && !error && <span className="fin-text-ok">Saved.</span>}
        <button className="fin-btn primary" disabled={busy || total !== 100} onClick={() => run(() => saveSettings(actor, { paymentsAccountId, split: split.map((s) => ({ key: s.key, label: s.label.trim(), pct: Number(s.pct) || 0 })) }), () => setSaved(true))}>
          {busy ? "Saving…" : "Save settings"}
        </button>
      </div>
    </div>
  );
}

// ---------------- Categories ----------------

export function Categories() {
  const [editing, setEditing] = useState(null);
  return (
    <FinanceLayout section="settings" tab="categories" title="Categories" actions={<button className="fin-btn" onClick={() => setEditing({})}><Plus size={14} /> Add category</button>}>
      <CategoriesBody onEdit={setEditing} />
      {editing && <CategoryForm cat={editing} onClose={() => setEditing(null)} />}
    </FinanceLayout>
  );
}

function CategoriesBody({ onEdit }) {
  const { data, actor } = useFinance();
  const { busy, run } = useAction();
  const sorted = [...data.categories].sort((a, b) => (a.archived - b.archived) || (a.order || 50) - (b.order || 50));
  const group = (kind) => sorted.filter((c) => (kind === "income" ? c.kind === "income" : c.kind !== "income"));
  const table = (title, list) => (
    <Card title={title}>
      {list.length === 0 ? <Empty>None.</Empty> : list.map((c) => (
        <div className={"fin-cat-row" + (c.archived ? " is-muted" : "")} key={c.id}>
          <span className="fin-cell-main">{c.name}</span>
          <span className="fin-cat-meta">
            {c.kind === "both" && <Pill>In & out</Pill>}
            {c.monthlyBudget > 0 && <span className="fin-text-dim">Budget <Money value={c.monthlyBudget} /></span>}
            {c.archived && <Pill>Archived</Pill>}
            <button className="fin-icon-btn" onClick={() => onEdit(c)} title="Edit"><Pencil size={13} /></button>
          </span>
        </div>
      ))}
    </Card>
  );
  return (
    <>
      <div className="fin-two">
        {table("Spending categories", group("expense"))}
        {table("Income categories", group("income"))}
      </div>
      <div className="fin-footnote">
        Categories can be renamed or archived, never deleted, so old entries keep their category.{" "}
        <button className="fin-link" disabled={busy} onClick={() => run(() => seedDefaultCategories(actor, data.categories))}>Restore any missing default categories</button>
      </div>
    </>
  );
}

function CategoryForm({ cat, onClose }) {
  const { actor } = useFinance();
  const [f, setF] = useState({ name: "", kind: "expense", order: 50, monthlyBudget: 0, archived: false, ...cat });
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  return (
    <Modal title={cat.id ? `Edit ${cat.name}` : "Add category"} onClose={onClose}>
      <div className="fin-form">
        <Field label="Name"><input className="fin-input" value={f.name} onChange={set("name")} placeholder="e.g. Training & courses" /></Field>
        <Field label="Used for" half>
          <select className="fin-input" value={f.kind} onChange={set("kind")} disabled={cat.system}>
            <option value="expense">Spending</option><option value="income">Income</option><option value="both">Both</option>
          </select>
        </Field>
        <Field label="Sort order" half><input type="number" className="fin-input" value={f.order} onChange={set("order")} /></Field>
        {f.kind !== "income" && <Field label="Monthly budget (R)" hint="0 = no budget"><input type="number" className="fin-input" value={f.monthlyBudget} onChange={set("monthlyBudget")} /></Field>}
        {cat.id && <label className="fin-check"><input type="checkbox" checked={f.archived} onChange={set("archived")} /> Archived (hidden from forms)</label>}
      </div>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy || !f.name.trim()} onClick={() => run(() => saveCategory(actor, f), onClose)}>Save</button>
      </div>
    </Modal>
  );
}

// ---------------- Month lock ----------------

export function MonthLock() {
  return (
    <FinanceLayout section="settings" tab="lock" title="Month Lock">
      <MonthLockBody />
    </FinanceLayout>
  );
}

function MonthLockBody() {
  const { data, entries, lockedKeys } = useFinance();
  const [closing, setClosing] = useState(null);
  const current = monthKeyOf(new Date());
  const fromData = entries.map((e) => e.monthKey);
  const recent = Array.from({ length: 12 }, (_, i) => shiftMonth(current, -i));
  const months = [...new Set([...recent, ...fromData, ...lockedKeys])].filter((k) => k <= current).sort().reverse();
  const lockById = Object.fromEntries(data.locks.map((l) => [l.id, l]));

  return (
    <>
      <p className="fin-modal-text">
        Closing a month is <strong>permanent</strong>: nothing can be added to it or reversed into it again. Corrections go into the current month instead.
        Close a month once the bank statement is checked. The current month can't be closed until it ends.
      </p>
      <Card>
        {months.map((k) => {
          const t = totals(inMonth(entries, k));
          const lock = lockById[k];
          return (
            <div className="fin-lock-row" key={k}>
              <span className="fin-lock-month">{lock ? <Lock size={14} className="fin-lock-ico" /> : <Unlock size={14} className="fin-text-dim" />} {monthLabel(k, true)}</span>
              <span className="fin-lock-nums">in <Money value={t.in} tone="in" /> · out <Money value={t.out} tone="out" /></span>
              <span className="fin-lock-state">
                {lock ? <span className="fin-text-dim">Closed {day(lock.lockedAt)} by {lock.lockedByName}</span>
                  : k === current ? <span className="fin-text-dim">Current month</span>
                    : <button className="fin-btn small" onClick={() => setClosing(k)}>Close month</button>}
              </span>
            </div>
          );
        })}
      </Card>
      {closing && <CloseDialog monthKey={closing} onClose={() => setClosing(null)} />}
    </>
  );
}

function CloseDialog({ monthKey, onClose }) {
  const { actor } = useFinance();
  const [typed, setTyped] = useState("");
  const { busy, error, run } = useAction();
  return (
    <Modal title={`Close ${monthLabel(monthKey, true)}?`} onClose={onClose}>
      <p className="fin-modal-text">This can't be undone. No one will be able to post or reverse entries in {monthLabel(monthKey, true)} again. Type <strong>{monthKey}</strong> to confirm.</p>
      <Field label="Confirm"><input className="fin-input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={monthKey} /></Field>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn danger" disabled={busy || typed.trim() !== monthKey} onClick={() => run(() => lockMonth(actor, monthKey), onClose)}>Close month</button>
      </div>
    </Modal>
  );
}

// ---------------- Audit trail ----------------

export function AuditTrail() {
  return (
    <FinanceLayout section="settings" tab="audit" title="Audit Trail">
      <AuditBody />
    </FinanceLayout>
  );
}

function AuditBody() {
  const { data } = useFinance();
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    loadAudit(500).then(setList).catch((e) => { console.error(e); setErr("Could not load the audit trail."); });
  }, [data]);
  const shown = (list || []).filter((a) => !q || `${a.summary} ${a.byName} ${a.entity} ${a.action}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="fin-filters"><input className="fin-input" placeholder="Search the audit trail…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {err && <div className="fin-error">{err}</div>}
      <Card>
        {!list ? <Empty>Loading…</Empty> : shown.length === 0 ? <Empty>No audit entries.</Empty> : (
          <div className="fin-table-wrap">
            <table className="fin-table">
              <thead><tr><th>When</th><th>Who</th><th>Action</th><th>What</th></tr></thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.id}>
                    <td className="nowrap">{a.at?.toDate ? a.at.toDate().toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : "—"}</td>
                    <td>{a.byName}</td>
                    <td><Pill tone={a.action === "reverse" || a.action === "delete" ? "warn" : a.action === "lock" ? "info" : ""}>{a.action} {a.entity}</Pill></td>
                    <td>{a.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="fin-footnote">The audit trail is permanent. Nobody can edit or delete it. Showing the latest 500 entries.</div>
    </>
  );
}
