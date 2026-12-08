// src/finance/pages/Transactions.jsx
// The ledger. Read-only rows; the only action is "Reverse".

import { useMemo, useState } from "react";
import { RotateCcw, Lock } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { reverseTransaction } from "../services/financeDb";
import { totals } from "../services/financeCalc";
import { Card, Empty, Pill, Modal, Field, Money } from "../components/ui";
import { day, rand } from "../components/format";
import { useAction } from "../components/useAction";

const SOURCE_LABEL = {
  manual: "Manual", expense: "Expense", subscription: "Subscription", "recurring-income": "Recurring income",
  "income-project": "Income project", commission: "Commission", reimbursement: "Reimbursement", reversal: "Reversal", payment: "Invoice payment",
};

function Transactions() {
  return (
    <FinanceLayout section="money" tab="transactions" title="Transactions">
      <TransactionsBody />
    </FinanceLayout>
  );
}

function TransactionsBody() {
  const { entries, cat, acc, lockedKeys, data } = useFinance();
  const [filter, setFilter] = useState({ q: "", type: "", accountId: "", categoryId: "", month: "" });
  const [reversing, setReversing] = useState(null);
  const set = (k) => (e) => setFilter((f) => ({ ...f, [k]: e.target.value }));
  const months = useMemo(() => [...new Set(entries.map((e) => e.monthKey))].sort().reverse(), [entries]);

  const list = entries.filter((e) => {
    if (filter.type && e.type !== filter.type) return false;
    if (filter.accountId && e.accountId !== filter.accountId && e.toAccountId !== filter.accountId) return false;
    if (filter.categoryId && e.categoryId !== filter.categoryId) return false;
    if (filter.month && e.monthKey !== filter.month) return false;
    if (filter.q) {
      const hay = `${e.description} ${e.party} ${cat[e.categoryId]?.name || ""}`.toLowerCase();
      if (!hay.includes(filter.q.toLowerCase())) return false;
    }
    return true;
  });
  const t = totals(list);

  return (
    <>
      <div className="fin-filters">
        <input className="fin-input" placeholder="Search description, party, category…" value={filter.q} onChange={set("q")} />
        <select className="fin-input" value={filter.type} onChange={set("type")}>
          <option value="">All types</option><option value="in">Money in</option><option value="out">Money out</option><option value="transfer">Transfers</option>
        </select>
        <select className="fin-input" value={filter.month} onChange={set("month")}>
          <option value="">All months</option>{months.map((m) => <option key={m} value={m}>{m}{lockedKeys.has(m) ? " 🔒" : ""}</option>)}
        </select>
        <select className="fin-input" value={filter.accountId} onChange={set("accountId")}>
          <option value="">All accounts</option>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select className="fin-input" value={filter.categoryId} onChange={set("categoryId")}>
          <option value="">All categories</option>{data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="fin-summary-line">
        {list.length} entries · in <Money value={t.in} tone="in" /> · out <Money value={t.out} tone="out" /> · net <Money value={t.profit} />
      </div>

      <Card>
        {list.length === 0 ? (
          <Empty>No transactions match.</Empty>
        ) : (
          <div className="fin-table-wrap">
            <table className="fin-table">
              <thead>
                <tr><th>Date</th><th>Description</th><th>Category</th><th>Account</th><th>Source</th><th className="num">Amount</th><th /></tr>
              </thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id} className={e.reversedBy ? "is-reversed" : e.reversalOf ? "is-reversal" : ""}>
                    <td className="nowrap">{day(e.date)}{lockedKeys.has(e.monthKey) && <Lock size={11} className="fin-lock-ico" />}</td>
                    <td>
                      <div className="fin-cell-main">{e.description || "—"}</div>
                      <div className="fin-cell-sub">{[e.party, e.createdByName && `by ${e.createdByName}`].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td>{e.type === "transfer" ? <Pill>Transfer</Pill> : cat[e.categoryId]?.name || "—"}</td>
                    <td className="nowrap">{e.type === "transfer" ? `${acc[e.accountId]?.name || "?"} → ${acc[e.toAccountId]?.name || "?"}` : acc[e.accountId]?.name || (e.virtual ? "Not set" : "—")}</td>
                    <td>
                      <Pill tone={e.virtual ? "info" : e.reversalOf ? "warn" : ""}>{SOURCE_LABEL[e.source] || e.source}</Pill>
                      {e.reversedBy && <Pill tone="bad">Reversed</Pill>}
                    </td>
                    <td className="num"><Money value={e.type === "out" ? -e.amount : e.amount} tone={e.type === "in" ? "in" : e.type === "out" ? "out" : ""} /></td>
                    <td className="actions">
                      {!e.virtual && !e.reversedBy && !e.reversalOf && (
                        <button className="fin-icon-btn" title="Reverse this transaction" onClick={() => setReversing(e)}><RotateCcw size={14} /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="fin-footnote">Entries can't be edited or deleted. Use ↺ Reverse to cancel one — both entries stay visible. Invoice payments come from the Payments tab.</div>
      {reversing && <ReverseDialog tx={reversing} onClose={() => setReversing(null)} />}
    </>
  );
}

function ReverseDialog({ tx, onClose }) {
  const { actor, data } = useFinance();
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  return (
    <Modal title="Reverse transaction" onClose={onClose}>
      <p className="fin-modal-text">
        This posts an opposite entry of <strong>{rand(tx.amount)}</strong> dated today, and marks “{tx.description || "this transaction"}” as reversed.
        Both stay in the ledger.
        {tx.source === "subscription" && " The subscription's next due date doesn't move back — edit it on the Subscriptions tab if needed."}
        {(tx.source === "commission" || tx.source === "reimbursement") && " The linked item goes back to “owed”."}
      </p>
      <Field label="Reason"><input className="fin-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Captured twice" /></Field>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn danger" disabled={busy || !reason.trim()} onClick={() => run(() => reverseTransaction(actor, data.locks, tx, reason.trim(), data), onClose)}>
          {busy ? "Reversing…" : "Reverse"}
        </button>
      </div>
    </Modal>
  );
}

export default Transactions;
