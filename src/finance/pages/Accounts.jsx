// src/finance/pages/Accounts.jsx
// Bank, cash and card accounts with live balances.

import { useState } from "react";
import { Plus, Pencil } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { saveAccount } from "../services/financeDb";
import { accountBalances } from "../services/financeCalc";
import { Card, Empty, Modal, Field, Money, Pill } from "../components/ui";
import { useAction } from "../components/useAction";

const TYPES = [["bank", "Bank account"], ["cash", "Cash"], ["card", "Credit card"], ["savings", "Savings"], ["other", "Other"]];

function Accounts() {
  const [editing, setEditing] = useState(null);
  return (
    <FinanceLayout section="money" tab="accounts" title="Accounts" actions={<button className="fin-btn" onClick={() => setEditing({})}><Plus size={14} /> Add account</button>}>
      <AccountsBody onEdit={setEditing} />
      {editing && <AccountForm account={editing} onClose={() => setEditing(null)} />}
    </FinanceLayout>
  );
}

function AccountsBody({ onEdit }) {
  const { data, entries } = useFinance();
  const bal = accountBalances(data, entries);
  const list = [...data.accounts].sort((a, b) => (a.archived - b.archived) || a.name.localeCompare(b.name));
  return (
    <>
      <div className="fin-acc-cards">
        {list.length === 0 && <Card><Empty>No accounts yet. Add your business bank account, petty cash and any company card.</Empty></Card>}
        {list.map((a) => (
          <div className={"fin-acc-card" + (a.archived ? " is-archived" : "")} key={a.id}>
            <div className="fin-acc-card-top">
              <span className="fin-acc-card-name">{a.name}</span>
              <button className="fin-icon-btn" onClick={() => onEdit(a)} title="Edit"><Pencil size={14} /></button>
            </div>
            <div className="fin-acc-card-meta">{TYPES.find((t) => t[0] === a.type)?.[1] || a.type}{a.number ? ` · ****${a.number.slice(-4)}` : ""}{a.archived && <Pill>Archived</Pill>}</div>
            <div className="fin-acc-card-bal"><Money value={bal.byId[a.id]} /></div>
            <div className="fin-acc-card-sub">Opening balance <Money value={a.openingBalance || 0} /></div>
          </div>
        ))}
      </div>
      {list.length > 0 && (
        <div className="fin-summary-line">Total across active accounts: <Money value={bal.total} /></div>
      )}
    </>
  );
}

function AccountForm({ account, onClose }) {
  const { actor } = useFinance();
  const [f, setF] = useState({ name: "", type: "bank", number: "", openingBalance: 0, archived: false, ...account });
  const { busy, error, run } = useAction();
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  return (
    <Modal title={account.id ? "Edit account" : "Add account"} onClose={onClose}>
      <div className="fin-form">
        <Field label="Name"><input className="fin-input" value={f.name} onChange={set("name")} placeholder="e.g. Business Cheque" /></Field>
        <Field label="Type" half>
          <select className="fin-input" value={f.type} onChange={set("type")}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </Field>
        <Field label="Last 4 digits" half hint="Optional. Never the full account number."><input className="fin-input" value={f.number} maxLength={4} onChange={set("number")} /></Field>
        <Field label="Opening balance (R)" hint="The balance on the day you start using CoreForge Finance. Use a minus for a card that's owing.">
          <input type="number" step="0.01" className="fin-input" value={f.openingBalance} onChange={set("openingBalance")} />
        </Field>
        {account.id && (
          <label className="fin-check"><input type="checkbox" checked={f.archived} onChange={set("archived")} /> Archived (hidden from forms; history stays)</label>
        )}
      </div>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy || !f.name.trim()} onClick={() => run(() => saveAccount(actor, { ...f, number: String(f.number || "").slice(-4) }), onClose)}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </Modal>
  );
}

export default Accounts;
