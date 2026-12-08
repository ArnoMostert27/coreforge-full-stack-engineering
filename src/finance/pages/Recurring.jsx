// src/finance/pages/Recurring.jsx
// Subscriptions (money out) and Recurring Income / retainers (money in).
// Same screen, two flavours. "Pay"/"Receive" posts the ledger entry and moves the due date on.

import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { COL, saveRecurring, deleteRecurring, settleRecurring, todayInput, dateToInput } from "../services/financeDb";
import { startOfDay } from "../services/financeCalc";
import { Card, Empty, Modal, Field, Money, Pill, AccountSelect, CategorySelect, PayDialog } from "../components/ui";
import { FREQUENCIES, freqLabel, day } from "../components/format";
import { useAction } from "../components/useAction";
import { toDate } from "../../utils/dates";

const PER_YEAR = { weekly: 52, monthly: 12, quarterly: 4, yearly: 1 };

const KINDS = {
  subscriptions: { col: COL.subscriptions, tab: "subscriptions", title: "Subscriptions", noun: "subscription", party: "Vendor", catKind: "expense", act: "Pay", tone: "out" },
  income: { col: COL.recurring, tab: "income", title: "Recurring Income", noun: "recurring income", party: "Client", catKind: "income", act: "Receive", tone: "in" },
};

function Recurring({ kind }) {
  const k = KINDS[kind];
  const [editing, setEditing] = useState(null);
  return (
    <FinanceLayout section="recurring" tab={k.tab} title={k.title} actions={<button className="fin-btn" onClick={() => setEditing({})}><Plus size={14} /> Add {k.noun}</button>}>
      <RecurringBody k={k} onEdit={setEditing} />
      {editing && <RecurringForm k={k} item={editing} onClose={() => setEditing(null)} />}
    </FinanceLayout>
  );
}

function RecurringBody({ k, onEdit }) {
  const fin = useFinance();
  const { data, cat, acc, actor } = fin;
  const [paying, setPaying] = useState(null);
  const [removing, setRemoving] = useState(null);
  const list = (k.col === COL.subscriptions ? data.subscriptions : data.recurring)
    .map((s) => ({ ...s, due: toDate(s.nextDue) }))
    .sort((a, b) => (a.status === "active" ? 0 : 1) - (b.status === "active" ? 0 : 1) || (a.due || 0) - (b.due || 0));
  const active = list.filter((s) => s.status === "active");
  const monthly = active.reduce((sum, s) => sum + (Number(s.amount) * (PER_YEAR[s.frequency] || 12)) / 12, 0);
  const today = startOfDay();

  return (
    <>
      <div className="fin-summary-line">
        {active.length} active · about <Money value={monthly} tone={k.tone} /> a month · <Money value={monthly * 12} tone={k.tone} /> a year
      </div>
      <Card>
        {list.length === 0 ? (
          <Empty>{k.col === COL.subscriptions ? "No subscriptions yet. Add Microsoft 365, Canva, the Claude API and the rest." : "No recurring income yet. Add monthly retainers from clients."}</Empty>
        ) : (
          <div className="fin-table-wrap">
            <table className="fin-table">
              <thead><tr><th>Name</th><th>Category</th><th>Repeats</th><th>Next due</th><th>Account</th><th className="num">Amount</th><th /></tr></thead>
              <tbody>
                {list.map((s) => {
                  const overdue = s.status === "active" && s.due && s.due < today;
                  return (
                    <tr key={s.id} className={s.status !== "active" ? "is-muted" : ""}>
                      <td>
                        <div className="fin-cell-main">{s.name}</div>
                        <div className="fin-cell-sub">{[s.party, s.lastPaidAt && `last ${k.act === "Pay" ? "paid" : "received"} ${day(s.lastPaidAt)}`].filter(Boolean).join(" · ")}</div>
                      </td>
                      <td>{cat[s.categoryId]?.name || "—"}</td>
                      <td>{freqLabel(s.frequency)}</td>
                      <td className="nowrap">
                        {s.status === "active" ? <span className={overdue ? "fin-text-bad" : ""}>{day(s.due)}{overdue && " · overdue"}</span> : <Pill>{s.status}</Pill>}
                      </td>
                      <td>{acc[s.accountId]?.name || "—"}</td>
                      <td className="num"><Money value={s.amount} /></td>
                      <td className="actions nowrap">
                        {s.status === "active" && <button className="fin-btn small" onClick={() => setPaying(s)}>{k.act}</button>}
                        <button className="fin-icon-btn" title="Edit" onClick={() => onEdit({ ...s, nextDueDay: dateToInput(s.due), startDay: dateToInput(toDate(s.startDate)) })}><Pencil size={14} /></button>
                        <button className="fin-icon-btn" title="Remove" onClick={() => setRemoving(s)}><Trash2 size={14} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="fin-footnote">{k.act} posts a ledger entry and moves the next due date forward by one period. Paused or cancelled items stay listed for the record.</div>

      {paying && (
        <PayDialog
          title={`${k.act} — ${paying.name}`}
          text={`Due ${day(paying.due)}. Change the amount if this period was different.`}
          amount={paying.amount}
          editableAmount
          defaultAccount={paying.accountId}
          confirmLabel={k.act === "Pay" ? "Mark paid" : "Mark received"}
          onConfirm={(p) => settleRecurring(actor, data.locks, k.col, paying, p)}
          onClose={() => setPaying(null)}
        />
      )}
      {removing && <RemoveDialog k={k} item={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}

function RemoveDialog({ k, item, onClose }) {
  const { actor } = useFinance();
  const { busy, error, run } = useAction();
  return (
    <Modal title={`Remove ${item.name}?`} onClose={onClose}>
      <p className="fin-modal-text">This removes the {k.noun} from the list. Payments already posted stay in the ledger. To keep it for the record, edit it and set it to Cancelled instead.</p>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Keep it</button>
        <button className="fin-btn danger" disabled={busy} onClick={() => run(() => deleteRecurring(actor, k.col, item), onClose)}>Remove</button>
      </div>
    </Modal>
  );
}

function RecurringForm({ k, item, onClose }) {
  const { actor, activeAccounts, data } = useFinance();
  const [f, setF] = useState({
    name: "", party: "", amount: "", categoryId: k.catKind === "income" ? "retainer" : "", accountId: activeAccounts[0]?.id || "",
    frequency: "monthly", nextDueDay: todayInput(), startDay: todayInput(), status: "active", notes: "", incomeProjectId: "", ...item,
  });
  const { busy, error, run } = useAction();
  const set = (key) => (e) => setF((x) => ({ ...x, [key]: e && e.target ? e.target.value : e }));
  return (
    <Modal title={item.id ? `Edit ${k.noun}` : `Add ${k.noun}`} onClose={onClose} wide>
      <div className="fin-form">
        <Field label="Name" half><input className="fin-input" value={f.name} onChange={set("name")} placeholder={k.col === COL.subscriptions ? "e.g. Microsoft 365" : "e.g. Athena monthly retainer"} /></Field>
        <Field label={k.party} half><input className="fin-input" value={f.party} onChange={set("party")} placeholder="Optional" /></Field>
        <Field label="Amount (R)" half><input type="number" step="0.01" className="fin-input" value={f.amount} onChange={set("amount")} /></Field>
        <Field label="Repeats" half>
          <select className="fin-input" value={f.frequency} onChange={set("frequency")}>{FREQUENCIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </Field>
        <Field label="Started" half><input type="date" className="fin-input" value={f.startDay} onChange={set("startDay")} /></Field>
        <Field label="Next due" half><input type="date" className="fin-input" value={f.nextDueDay} onChange={set("nextDueDay")} /></Field>
        <Field label="Category" half><CategorySelect value={f.categoryId} onChange={set("categoryId")} kind={k.catKind} /></Field>
        <Field label={k.catKind === "income" ? "Paid into" : "Paid from"} half><AccountSelect value={f.accountId} onChange={set("accountId")} /></Field>
        {k.col === COL.recurring && (
          <Field label="Income project" half>
            <select className="fin-input" value={f.incomeProjectId || ""} onChange={set("incomeProjectId")}>
              <option value="">None</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Status" half>
          <select className="fin-input" value={f.status} onChange={set("status")}><option value="active">Active</option><option value="paused">Paused</option><option value="cancelled">Cancelled</option></select>
        </Field>
        <Field label="Notes"><input className="fin-input" value={f.notes} onChange={set("notes")} placeholder="Optional — login owner, plan, cancel-by date…" /></Field>
      </div>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy || !f.categoryId || !f.accountId} onClick={() => run(() => saveRecurring(actor, k.col, f), onClose)}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </Modal>
  );
}

export default Recurring;
