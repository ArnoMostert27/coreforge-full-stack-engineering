// src/finance/pages/Expenses.jsx
// One-off company purchases (not subscriptions). Paid from a company account,
// or paid personally by one of the team (then it's owed back as a reimbursement).

import { useState } from "react";
import { toDate } from "../../utils/dates";
import { Plus, StickyNote } from "lucide-react";
import { Link } from "react-router-dom";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { createExpense, updateExpenseNotes, todayInput, monthKeyOfInput } from "../services/financeDb";
import { Card, Empty, Modal, Field, Money, Pill, AccountSelect, CategorySelect, PersonSelect } from "../components/ui";
import { day } from "../components/format";
import { useAction } from "../components/useAction";
import { ASSET_TYPES } from "../components/format";

const STATUS = { posted: ["Paid", "ok"], owed: ["Owed back", "warn"], reimbursed: ["Paid back", "ok"], reversed: ["Reversed", "bad"], cancelled: ["Cancelled", ""] };

const ms = (v) => toDate(v)?.getTime() || 0;

function Expenses() {
  const [adding, setAdding] = useState(() => new URLSearchParams(window.location.search).get("new") === "1");
  return (
    <FinanceLayout section="money" tab="expenses" title="Expenses" actions={<button className="fin-btn" onClick={() => setAdding(true)}><Plus size={14} /> Add expense</button>}>
      <ExpensesBody />
      {adding && <ExpenseForm onClose={() => setAdding(false)} />}
    </FinanceLayout>
  );
}

function ExpensesBody() {
  const { data, cat, acc } = useFinance();
  const [notes, setNotes] = useState(null);
  const [q, setQ] = useState("");
  const list = [...data.expenses]
    .sort((a, b) => ms(b.date) - ms(a.date))
    .filter((e) => !q || `${e.description} ${e.supplier} ${cat[e.categoryId]?.name}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="fin-filters"><input className="fin-input" placeholder="Search expenses…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <Card>
        {list.length === 0 ? (
          <Empty>No expenses yet. Log one-off purchases here — subscriptions go under Recurring.</Empty>
        ) : (
          <div className="fin-table-wrap">
            <table className="fin-table">
              <thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Paid with</th><th>Status</th><th className="num">Amount</th><th /></tr></thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id}>
                    <td className="nowrap">{day(e.date)}</td>
                    <td>
                      <div className="fin-cell-main">{e.description}</div>
                      <div className="fin-cell-sub">{[e.supplier, e.notes].filter(Boolean).join(" · ")}{e.assetId && <> · <Link className="fin-link" to="/finance/planning/assets">Asset</Link></>}</div>
                    </td>
                    <td>{cat[e.categoryId]?.name || "—"}</td>
                    <td>{e.paidWith === "personal" ? `${e.personName} (personal)` : acc[e.accountId]?.name || "—"}</td>
                    <td><Pill tone={STATUS[e.status]?.[1]}>{STATUS[e.status]?.[0] || e.status}</Pill></td>
                    <td className="num"><Money value={e.amount} /></td>
                    <td className="actions"><button className="fin-icon-btn" title="Notes" onClick={() => setNotes(e)}><StickyNote size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="fin-footnote">Expenses can't be edited once posted. To cancel one, reverse its entry on the Transactions tab.</div>
      {notes && <NotesDialog expense={notes} onClose={() => setNotes(null)} />}
    </>
  );
}

function NotesDialog({ expense, onClose }) {
  const { actor } = useFinance();
  const [text, setText] = useState(expense.notes || "");
  const { busy, error, run } = useAction();
  return (
    <Modal title={`Notes — ${expense.description}`} onClose={onClose}>
      <Field label="Notes"><textarea className="fin-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Receipt number, where the slip is kept…" /></Field>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy} onClick={() => run(() => updateExpenseNotes(actor, expense, text), onClose)}>Save</button>
      </div>
    </Modal>
  );
}

function ExpenseForm({ onClose }) {
  const { actor, data, lockedKeys, activeAccounts, people } = useFinance();
  const [f, setF] = useState({ day: todayInput(), description: "", supplier: "", amount: "", categoryId: "", paidWith: "account", accountId: activeAccounts[0]?.id || "", personEmail: "", personName: "", notes: "" });
  const [asAsset, setAsAsset] = useState(false);
  const [asset, setAsset] = useState({ type: "laptop", serial: "", holderEmail: "", holderName: "", warrantyEndDay: "", warrantyProvider: "" });
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const locked = f.paidWith === "account" && lockedKeys.has(monthKeyOfInput(f.day));
  const hardwareish = ["hardware", "tech"].includes(f.categoryId);

  return (
    <Modal title="Add expense" onClose={onClose} wide>
      <div className="fin-form">
        <Field label="Date" half><input type="date" className="fin-input" value={f.day} onChange={set("day")} /></Field>
        <Field label="Amount (R)" half><input type="number" step="0.01" className="fin-input" value={f.amount} onChange={set("amount")} placeholder="0.00" /></Field>
        <Field label="Description"><input className="fin-input" value={f.description} onChange={set("description")} placeholder="e.g. Logitech MX Keys keyboard" /></Field>
        <Field label="Supplier" half><input className="fin-input" value={f.supplier} onChange={set("supplier")} placeholder="e.g. Takealot" /></Field>
        <Field label="Category" half><CategorySelect value={f.categoryId} onChange={(v) => setF((x) => ({ ...x, categoryId: v }))} /></Field>
        <Field label="Paid with">
          <div className="fin-segment small">
            <button className={"fin-segment-btn" + (f.paidWith === "account" ? " is-active" : "")} onClick={() => setF((x) => ({ ...x, paidWith: "account" }))}>Company account</button>
            <button className={"fin-segment-btn" + (f.paidWith === "personal" ? " is-active" : "")} onClick={() => setF((x) => ({ ...x, paidWith: "personal" }))}>Someone's own money</button>
          </div>
        </Field>
        {f.paidWith === "account" ? (
          <Field label="Account"><AccountSelect value={f.accountId} onChange={(v) => setF((x) => ({ ...x, accountId: v }))} /></Field>
        ) : (
          <Field label="Who paid?" hint="It's logged as owed back to them (Owed → Reimbursements). The ledger entry is posted when you pay them back.">
            <PersonSelect value={f.personEmail} onChange={(email, name) => setF((x) => ({ ...x, personEmail: email, personName: name }))} />
          </Field>
        )}
        <Field label="Notes"><input className="fin-input" value={f.notes} onChange={set("notes")} placeholder="Optional — receipt no., where the slip is" /></Field>
        <label className="fin-check"><input type="checkbox" checked={asAsset} onChange={(e) => setAsAsset(e.target.checked)} /> Add to the asset register {hardwareish && !asAsset && <span className="fin-hint"> — suggested for hardware/tech</span>}</label>
        {asAsset && (
          <div className="fin-subform">
            <Field label="Asset type" half>
              <select className="fin-input" value={asset.type} onChange={(e) => setAsset((a) => ({ ...a, type: e.target.value }))}>{ASSET_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </Field>
            <Field label="Serial number" half><input className="fin-input" value={asset.serial} onChange={(e) => setAsset((a) => ({ ...a, serial: e.target.value }))} /></Field>
            <Field label="Who has it" half>
              <select className="fin-input" value={asset.holderEmail} onChange={(e) => setAsset((a) => ({ ...a, holderEmail: e.target.value, holderName: people.find((p) => p.email === e.target.value)?.name || "" }))}>
                <option value="">Office / unassigned</option>{people.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Warranty ends" half><input type="date" className="fin-input" value={asset.warrantyEndDay} onChange={(e) => setAsset((a) => ({ ...a, warrantyEndDay: e.target.value }))} /></Field>
            <Field label="Warranty provider"><input className="fin-input" value={asset.warrantyProvider} onChange={(e) => setAsset((a) => ({ ...a, warrantyProvider: e.target.value }))} placeholder="e.g. Dell / Takealot" /></Field>
          </div>
        )}
      </div>
      {locked && <div className="fin-error">{monthKeyOfInput(f.day)} is closed. Pick a date in an open month.</div>}
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy || locked} onClick={() => run(() => createExpense(actor, data.locks, { ...f, asset: asAsset ? asset : null }), onClose)}>{busy ? "Saving…" : "Save expense"}</button>
      </div>
    </Modal>
  );
}

export default Expenses;
