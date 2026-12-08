// src/finance/pages/Planning.jsx
// Budgets per category (warning at 80%) and payments coming up.

import { useState } from "react";
import { Link } from "react-router-dom";
import { Pencil } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { setBudget, COL, settleRecurring } from "../services/financeDb";
import { budgetStatus, upcoming } from "../services/financeCalc";
import { MonthPicker } from "./Dashboard";
import { monthKeyOf } from "../services/financeDb";
import { Card, Empty, Modal, Field, Money, Pill, PayDialog } from "../components/ui";
import { day, freqLabel } from "../components/format";
import { useAction } from "../components/useAction";

export function Budgets() {
  const [month, setMonth] = useState(monthKeyOf(new Date()));
  return (
    <FinanceLayout section="planning" tab="budgets" title="Budgets" actions={<MonthPicker value={month} onChange={setMonth} />}>
      <BudgetsBody month={month} />
    </FinanceLayout>
  );
}

function BudgetsBody({ month }) {
  const { data, entries } = useFinance();
  const [editing, setEditing] = useState(null);
  const rows = budgetStatus(data, entries, month);
  const withBudget = rows.filter((r) => r.budget > 0);
  const totalBudget = withBudget.reduce((s, r) => s + r.budget, 0);
  const totalSpent = rows.reduce((s, r) => s + r.spent, 0);

  return (
    <>
      <div className="fin-summary-line">Spent <Money value={totalSpent} tone="out" /> this month · budgeted <Money value={totalBudget} /> across {withBudget.length} categories</div>
      <Card>
        {rows.map((r) => (
          <div className="fin-budget" key={r.category.id}>
            <div className="fin-budget-top">
              <span className="fin-budget-name">{r.category.name}</span>
              <span className="fin-budget-nums">
                <Money value={r.spent} /> {r.budget > 0 ? <>of <Money value={r.budget} /></> : <span className="fin-text-dim">no budget</span>}
                {r.level === "warn" && <Pill tone="warn">{r.pct}%</Pill>}
                {r.level === "over" && <Pill tone="bad">{r.pct}% · over</Pill>}
                {r.level === "ok" && <span className="fin-text-dim">{r.pct}%</span>}
                <button className="fin-icon-btn" title="Set budget" onClick={() => setEditing(r.category)}><Pencil size={13} /></button>
              </span>
            </div>
            {r.budget > 0 && (
              <div className="fin-bar"><span className={"fin-bar-fill level-" + r.level} style={{ width: Math.min(100, r.pct) + "%" }} /></div>
            )}
          </div>
        ))}
      </Card>
      <div className="fin-footnote">Bars turn orange at 80% and red at 100%. Over-budget categories also show on the Dashboard.</div>
      {editing && <BudgetDialog category={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function BudgetDialog({ category, onClose }) {
  const { actor } = useFinance();
  const [v, setV] = useState(category.monthlyBudget || "");
  const { busy, error, run } = useAction();
  return (
    <Modal title={`Budget — ${category.name}`} onClose={onClose}>
      <Field label="Monthly budget (R)" hint="Use 0 for no budget."><input type="number" step="1" className="fin-input" value={v} onChange={(e) => setV(e.target.value)} autoFocus /></Field>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy} onClick={() => run(() => setBudget(actor, category, v), onClose)}>Save</button>
      </div>
    </Modal>
  );
}

export function Upcoming() {
  return (
    <FinanceLayout section="planning" tab="upcoming" title="Upcoming">
      <UpcomingBody />
    </FinanceLayout>
  );
}

function UpcomingBody() {
  const { data, cat, actor } = useFinance();
  const [days, setDays] = useState(7);
  const [settling, setSettling] = useState(null);
  const list = upcoming(data, days);
  const outTotal = list.filter((u) => u.kind === "out").reduce((s, u) => s + Number(u.amount), 0);
  const inTotal = list.filter((u) => u.kind === "in").reduce((s, u) => s + Number(u.amount), 0);
  return (
    <>
      <div className="fin-filters">
        <div className="fin-segment small">
          {[7, 14, 30].map((d) => <button key={d} className={"fin-segment-btn" + (days === d ? " is-active" : "")} onClick={() => setDays(d)}>Next {d} days</button>)}
        </div>
        <span className="fin-summary-line">Going out <Money value={outTotal} tone="out" /> · coming in <Money value={inTotal} tone="in" /></span>
      </div>
      <Card>
        {list.length === 0 ? <Empty>Nothing due in the next {days} days.</Empty> : list.map((u) => (
          <div className="fin-up-row" key={u.kind + u.id}>
            <span className={"fin-up-day" + (u.overdue ? " is-overdue" : "")}>
              {u.overdue ? "Overdue" : u.daysLeft === 0 ? "Today" : u.daysLeft === 1 ? "Tomorrow" : day(u.due)}
            </span>
            <span className="fin-up-main">
              <span className="fin-cell-main">{u.name}</span>
              <span className="fin-cell-sub">{[cat[u.categoryId]?.name, freqLabel(u.frequency), u.party].filter(Boolean).join(" · ")}</span>
            </span>
            <Money value={u.kind === "out" ? -u.amount : u.amount} tone={u.kind === "out" ? "out" : "in"} />
            <button className="fin-btn small" onClick={() => setSettling(u)}>{u.kind === "out" ? "Mark paid" : "Mark received"}</button>
          </div>
        ))}
      </Card>
      <div className="fin-footnote">Subscriptions and recurring income due soon. Admins also see the next 7 days on their Daily Briefing. Manage them under <Link className="fin-link" to="/finance/recurring/subscriptions">Recurring</Link>.</div>
      {settling && (
        <PayDialog
          title={`${settling.kind === "out" ? "Pay" : "Receive"} — ${settling.name}`}
          amount={settling.amount}
          editableAmount
          defaultAccount={settling.accountId}
          confirmLabel={settling.kind === "out" ? "Mark paid" : "Mark received"}
          onConfirm={(p) => settleRecurring(actor, data.locks, settling.kind === "out" ? COL.subscriptions : COL.recurring, settling, p)}
          onClose={() => setSettling(null)}
        />
      )}
    </>
  );
}
