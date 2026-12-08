// src/finance/components/TransactionForm.jsx
// "+ New transaction": money in, money out, or a transfer between accounts.

import { useState } from "react";
import { useFinance } from "../context/useFinance";
import { postTransaction, todayInput, monthKeyOfInput } from "../services/financeDb";
import { Modal, Field, AccountSelect, CategorySelect } from "./ui";
import { useAction } from "./useAction";

function TransactionForm({ onClose, initialType = "out" }) {
  const { actor, data, lockedKeys, activeAccounts } = useFinance();
  const [f, setF] = useState({ type: initialType, day: todayInput(), amount: "", accountId: activeAccounts[0]?.id || "", toAccountId: "", categoryId: "", description: "", party: "", incomeProjectId: "" });
  const { busy, error, run } = useAction();
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v && v.target ? v.target.value : v }));
  const locked = lockedKeys.has(monthKeyOfInput(f.day));
  const activeProjects = data.projects.filter((p) => p.status === "active");

  return (
    <Modal title="New transaction" onClose={onClose}>
      <div className="fin-segment">
        {[["in", "Money in"], ["out", "Money out"], ["transfer", "Transfer"]].map(([k, l]) => (
          <button key={k} className={"fin-segment-btn" + (f.type === k ? " is-active tone-" + k : "")} onClick={() => setF((x) => ({ ...x, type: k, categoryId: "" }))}>{l}</button>
        ))}
      </div>
      <div className="fin-form">
        <Field label="Date" half><input type="date" className="fin-input" value={f.day} onChange={set("day")} /></Field>
        <Field label="Amount (R)" half><input type="number" step="0.01" min="0" className="fin-input" value={f.amount} onChange={set("amount")} placeholder="0.00" /></Field>
        <Field label={f.type === "transfer" ? "From account" : "Account"} half={f.type === "transfer"}><AccountSelect value={f.accountId} onChange={set("accountId")} /></Field>
        {f.type === "transfer" && <Field label="To account" half><AccountSelect value={f.toAccountId} onChange={set("toAccountId")} exclude={f.accountId} includeEmpty /></Field>}
        {f.type !== "transfer" && <Field label="Category"><CategorySelect value={f.categoryId} onChange={set("categoryId")} kind={f.type === "in" ? "income" : "expense"} /></Field>}
        <Field label="Description"><input className="fin-input" value={f.description} onChange={set("description")} placeholder={f.type === "transfer" ? "e.g. Pay off credit card" : "What was it for?"} /></Field>
        {f.type !== "transfer" && <Field label={f.type === "in" ? "Received from" : "Paid to"} half><input className="fin-input" value={f.party} onChange={set("party")} placeholder="Optional" /></Field>}
        {f.type === "in" && activeProjects.length > 0 && (
          <Field label="Income project" half>
            <select className="fin-input" value={f.incomeProjectId} onChange={set("incomeProjectId")}>
              <option value="">None</option>
              {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}
      </div>
      {locked && <div className="fin-error">{monthKeyOfInput(f.day)} is closed. Pick a date in an open month.</div>}
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy || locked} onClick={() => run(() => postTransaction(actor, data.locks, f), onClose)}>
          {busy ? "Saving…" : "Post transaction"}
        </button>
      </div>
      <div className="fin-footnote">Transactions are permanent. They can't be edited or deleted — use a reversing entry to correct one.</div>
    </Modal>
  );
}

export default TransactionForm;
