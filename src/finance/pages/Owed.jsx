// src/finance/pages/Owed.jsx
// Money we owe out:
//   • Commissions — we pay some clients a commission (fixed or % of a deal).
//   • Reimbursements — a team member paid with their own money; we owe it back.

import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { COL, saveCommission, payCommission, createReimbursement, payReimbursement, deleteOwed, todayInput, dateToInput } from "../services/financeDb";
import { Card, Empty, Modal, Field, Money, Pill, CategorySelect, PersonSelect, PayDialog } from "../components/ui";
import { day, rand } from "../components/format";
import { useAction } from "../components/useAction";
import { toDate } from "../../utils/dates";

export function Commissions() {
  const [editing, setEditing] = useState(null);
  return (
    <FinanceLayout section="owed" tab="commissions" title="Commissions" actions={<button className="fin-btn" onClick={() => setEditing({})}><Plus size={14} /> Add commission</button>}>
      <CommissionsBody onEdit={setEditing} />
      {editing && <CommissionForm item={editing} onClose={() => setEditing(null)} />}
    </FinanceLayout>
  );
}

const ms = (v) => toDate(v)?.getTime() || 0;

function CommissionsBody({ onEdit }) {
  const { data, actor } = useFinance();
  const [paying, setPaying] = useState(null);
  const [removing, setRemoving] = useState(null);
  const list = [...data.commissions].sort((a, b) => (a.status === "owed" ? 0 : 1) - (b.status === "owed" ? 0 : 1) || ms(b.createdAt) - ms(a.createdAt));
  const owed = list.filter((c) => c.status === "owed").reduce((s, c) => s + Number(c.amount), 0);
  const paidYear = list.filter((c) => c.status === "paid").reduce((s, c) => s + Number(c.amount), 0);
  return (
    <>
      <div className="fin-summary-line">Owed now <Money value={owed} tone={owed ? "out" : ""} /> · paid to date <Money value={paidYear} /></div>
      <Card>
        {list.length === 0 ? <Empty>No commissions yet. Add one when a client earns commission from us.</Empty> : (
          <div className="fin-table-wrap">
            <table className="fin-table">
              <thead><tr><th>Client</th><th>Project / deal</th><th>Basis</th><th>Due</th><th>Status</th><th className="num">Amount</th><th /></tr></thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td><div className="fin-cell-main">{c.clientName}</div>{c.notes && <div className="fin-cell-sub">{c.notes}</div>}</td>
                    <td>{c.projectName || "—"}</td>
                    <td>{c.basis === "percent" ? `${c.percent}% of ${rand(c.baseAmount)}` : "Fixed"}</td>
                    <td className="nowrap">{c.dueDate ? day(c.dueDate) : "—"}</td>
                    <td>{c.status === "owed" ? <Pill tone="warn">Owed</Pill> : <Pill tone="ok">Paid {day(c.paidAt)}</Pill>}</td>
                    <td className="num"><Money value={c.amount} /></td>
                    <td className="actions nowrap">
                      {c.status === "owed" && (
                        <>
                          <button className="fin-btn small" onClick={() => setPaying(c)}>Pay</button>
                          <button className="fin-icon-btn" title="Edit" onClick={() => onEdit({ ...c, dueDay: dateToInput(toDate(c.dueDate)) })}><Pencil size={14} /></button>
                          <button className="fin-icon-btn" title="Remove" onClick={() => setRemoving(c)}><Trash2 size={14} /></button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="fin-footnote">Paying posts the money out under the Commission category. Paid commissions are locked; reverse the ledger entry to undo one.</div>
      {paying && <PayDialog title={`Pay commission — ${paying.clientName}`} amount={paying.amount} confirmLabel="Mark paid" onConfirm={(p) => payCommission(actor, data.locks, paying, p)} onClose={() => setPaying(null)} />}
      {removing && <RemoveOwed col={COL.commissions} label="commission" item={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}

function CommissionForm({ item, onClose }) {
  const { actor, data } = useFinance();
  const [f, setF] = useState({ clientName: "", projectName: "", basis: "fixed", amount: "", percent: "", baseAmount: "", dueDay: "", notes: "", ...item });
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const calc = f.basis === "percent" ? ((Number(f.baseAmount) || 0) * (Number(f.percent) || 0)) / 100 : Number(f.amount) || 0;
  return (
    <Modal title={item.id ? "Edit commission" : "Add commission"} onClose={onClose}>
      <div className="fin-form">
        <Field label="Client (who gets the commission)"><input className="fin-input" value={f.clientName} onChange={set("clientName")} list="fin-clients" /></Field>
        <datalist id="fin-clients">{data.clients.map((c) => <option key={c.id} value={c.companyName} />)}</datalist>
        <Field label="Project / deal it's for"><input className="fin-input" value={f.projectName} onChange={set("projectName")} placeholder="Optional" /></Field>
        <Field label="Basis">
          <div className="fin-segment small">
            <button className={"fin-segment-btn" + (f.basis === "fixed" ? " is-active" : "")} onClick={() => setF((x) => ({ ...x, basis: "fixed" }))}>Fixed amount</button>
            <button className={"fin-segment-btn" + (f.basis === "percent" ? " is-active" : "")} onClick={() => setF((x) => ({ ...x, basis: "percent" }))}>% of a deal</button>
          </div>
        </Field>
        {f.basis === "fixed" ? (
          <Field label="Amount (R)"><input type="number" step="0.01" className="fin-input" value={f.amount} onChange={set("amount")} /></Field>
        ) : (
          <>
            <Field label="Deal value (R)" half><input type="number" step="0.01" className="fin-input" value={f.baseAmount} onChange={set("baseAmount")} /></Field>
            <Field label="Commission %" half><input type="number" step="0.1" className="fin-input" value={f.percent} onChange={set("percent")} /></Field>
          </>
        )}
        <Field label="Due date" half><input type="date" className="fin-input" value={f.dueDay} onChange={set("dueDay")} /></Field>
        <Field label="Commission" half><div className="fin-calc"><Money value={calc} /></div></Field>
        <Field label="Notes"><input className="fin-input" value={f.notes} onChange={set("notes")} /></Field>
      </div>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy} onClick={() => run(() => saveCommission(actor, f), onClose)}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </Modal>
  );
}

export function Reimbursements() {
  const [adding, setAdding] = useState(false);
  return (
    <FinanceLayout section="owed" tab="reimbursements" title="Reimbursements" actions={<button className="fin-btn" onClick={() => setAdding(true)}><Plus size={14} /> Add reimbursement</button>}>
      <ReimbursementsBody />
      {adding && <ReimbursementForm onClose={() => setAdding(false)} />}
    </FinanceLayout>
  );
}

function ReimbursementsBody() {
  const { data, cat, actor } = useFinance();
  const [paying, setPaying] = useState(null);
  const [removing, setRemoving] = useState(null);
  const list = [...data.reimbursements].sort((a, b) => (a.status === "owed" ? 0 : 1) - (b.status === "owed" ? 0 : 1) || ms(b.date) - ms(a.date));
  const perPerson = {};
  list.filter((r) => r.status === "owed").forEach((r) => { perPerson[r.personName] = (perPerson[r.personName] || 0) + Number(r.amount); });
  return (
    <>
      <div className="fin-owed-people">
        {Object.keys(perPerson).length === 0 ? <span className="fin-summary-line">Nobody is owed anything right now.</span> : Object.entries(perPerson).map(([n, a]) => (
          <div className="fin-owed-person" key={n}><span>Owed to {n}</span><Money value={a} tone="out" /></div>
        ))}
      </div>
      <Card>
        {list.length === 0 ? <Empty>No reimbursements. When someone pays with their own money, add it here (or tick “Someone's own money” on an expense).</Empty> : (
          <div className="fin-table-wrap">
            <table className="fin-table">
              <thead><tr><th>Date</th><th>Person</th><th>What for</th><th>Category</th><th>Status</th><th className="num">Amount</th><th /></tr></thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id}>
                    <td className="nowrap">{day(r.date)}</td>
                    <td>{r.personName}</td>
                    <td>{r.description}{r.expenseId && <span className="fin-cell-sub"> · from an expense</span>}</td>
                    <td>{cat[r.categoryId]?.name || "—"}</td>
                    <td>{r.status === "owed" ? <Pill tone="warn">Owed</Pill> : <Pill tone="ok">Paid back {day(r.paidAt)}</Pill>}</td>
                    <td className="num"><Money value={r.amount} /></td>
                    <td className="actions nowrap">
                      {r.status === "owed" && (
                        <>
                          <button className="fin-btn small" onClick={() => setPaying(r)}>Pay back</button>
                          <button className="fin-icon-btn" title="Remove" onClick={() => setRemoving(r)}><Trash2 size={14} /></button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="fin-footnote">Paying back posts the money out under the original category (e.g. Fuel), so your spending reports stay accurate.</div>
      {paying && <PayDialog title={`Pay back ${paying.personName}`} text={paying.description} amount={paying.amount} confirmLabel="Mark paid back" onConfirm={(p) => payReimbursement(actor, data.locks, paying, p)} onClose={() => setPaying(null)} />}
      {removing && <RemoveOwed col={COL.reimbursements} label="reimbursement" item={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}

function ReimbursementForm({ onClose }) {
  const { actor } = useFinance();
  const [f, setF] = useState({ day: todayInput(), personEmail: "", personName: "", description: "", amount: "", categoryId: "" });
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e && e.target ? e.target.value : e }));
  return (
    <Modal title="Add reimbursement" onClose={onClose}>
      <div className="fin-form">
        <Field label="Who paid?"><PersonSelect value={f.personEmail} onChange={(email, name) => setF((x) => ({ ...x, personEmail: email, personName: name }))} /></Field>
        <Field label="What for"><input className="fin-input" value={f.description} onChange={set("description")} placeholder="e.g. Fuel to client meeting" /></Field>
        <Field label="Date" half><input type="date" className="fin-input" value={f.day} onChange={set("day")} /></Field>
        <Field label="Amount (R)" half><input type="number" step="0.01" className="fin-input" value={f.amount} onChange={set("amount")} /></Field>
        <Field label="Category"><CategorySelect value={f.categoryId} onChange={set("categoryId")} /></Field>
      </div>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy || !f.categoryId || !f.description.trim()} onClick={() => run(() => createReimbursement(actor, f), onClose)}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </Modal>
  );
}

function RemoveOwed({ col, label, item, onClose }) {
  const { actor } = useFinance();
  const { busy, error, run } = useAction();
  return (
    <Modal title={`Remove this ${label}?`} onClose={onClose}>
      <p className="fin-modal-text">Only unpaid items can be removed. This is logged in the audit trail.</p>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Keep it</button>
        <button className="fin-btn danger" disabled={busy} onClick={() => run(() => deleteOwed(actor, col, item, label), onClose)}>Remove</button>
      </div>
    </Modal>
  );
}
