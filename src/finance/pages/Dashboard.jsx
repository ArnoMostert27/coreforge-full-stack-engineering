// src/finance/pages/Dashboard.jsx
// Calm on purpose: 3 numbers, what needs attention, and where the money is.

import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Lock } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { totals, inMonth, attention, accountBalances, monthLabel, shiftMonth } from "../services/financeCalc";
import { monthKeyOf } from "../services/financeDb";
import { Stat, Card, Empty, Money } from "../components/ui";
import { rand } from "../components/format";

export function MonthPicker({ value, onChange }) {
  const lockedKeys = useFinance()?.lockedKeys || new Set();
  const current = monthKeyOf(new Date());
  return (
    <div className="fin-month">
      <button className="fin-icon-btn" onClick={() => onChange(shiftMonth(value, -1))} title="Previous month"><ChevronLeft size={16} /></button>
      <span className="fin-month-label">
        {monthLabel(value, true)}
        {lockedKeys.has(value) && <Lock size={13} strokeWidth={2.2} className="fin-lock-ico" title="Closed month" />}
      </span>
      <button className="fin-icon-btn" onClick={() => onChange(shiftMonth(value, 1))} disabled={value >= current} title="Next month"><ChevronRight size={16} /></button>
    </div>
  );
}

function Dashboard() {
  const { data, entries } = useFinance() || {};
  const [month, setMonth] = useState(monthKeyOf(new Date()));
  const [showAll, setShowAll] = useState(false);

  return (
    <FinanceLayout section="dashboard" title="Finance" actions={data && <MonthPicker value={month} onChange={setMonth} />}>
      {data && <DashboardBody month={month} showAll={showAll} setShowAll={setShowAll} data={data} entries={entries} />}
    </FinanceLayout>
  );
}

function DashboardBody({ month, showAll, setShowAll, data, entries }) {
  const t = totals(inMonth(entries, month));
  const prev = totals(inMonth(entries, shiftMonth(month, -1)));
  const items = attention(data, entries);
  const bal = accountBalances(data, entries);
  const shown = showAll ? items : items.slice(0, 5);
  const accounts = data.accounts.filter((a) => !a.archived);
  const delta = (a, b) => (b ? `${a >= b ? "▲" : "▼"} ${rand(Math.abs(a - b))} vs last month` : "");

  return (
    <div className="fin-dash">
      <div className="fin-stats">
        <Stat label="Money in" value={t.in} tone="in" sub={delta(t.in, prev.in)} />
        <Stat label="Money out" value={t.out} tone="out" sub={delta(t.out, prev.out)} />
        <Stat label="Profit" value={t.profit} tone={t.profit >= 0 ? "profit" : "out"} sub={delta(t.profit, prev.profit)} />
      </div>

      <div className="fin-dash-grid">
        <Card title="Needs attention" action={items.length > 5 && <button className="fin-link" onClick={() => setShowAll((s) => !s)}>{showAll ? "Show less" : `Show all ${items.length}`}</button>}>
          {items.length === 0 ? (
            <Empty>Nothing needs attention. Nice.</Empty>
          ) : (
            shown.map((it, i) => (
              <Link to={it.link} className="fin-attn" key={i}>
                <span className={"fin-attn-dot tone-" + it.tone} />
                <span className="fin-attn-main">
                  <span className="fin-attn-title">{it.title}</span>
                  {it.detail && <span className="fin-attn-detail">{it.detail}</span>}
                </span>
                <span className="fin-attn-action">{it.action} →</span>
              </Link>
            ))
          )}
        </Card>

        <Card title="Accounts" action={<Link className="fin-link" to="/finance/money/accounts">Manage →</Link>}>
          {accounts.length === 0 ? (
            <Empty>No accounts yet. <Link className="fin-link" to="/finance/money/accounts">Add your bank, cash and card accounts</Link>.</Empty>
          ) : (
            <>
              {accounts.map((a) => (
                <div className="fin-acc-row" key={a.id}>
                  <span className="fin-acc-name">{a.name}<span className="fin-acc-type">{a.type}</span></span>
                  <Money value={bal.byId[a.id]} />
                </div>
              ))}
              {bal.unassigned > 0 && (
                <div className="fin-acc-row is-warn">
                  <span className="fin-acc-name">Invoice payments (no account set)<Link className="fin-acc-type" to="/finance/settings/general">Set account →</Link></span>
                  <Money value={bal.unassigned} />
                </div>
              )}
              <div className="fin-acc-total">
                <span>Total</span>
                <Money value={bal.total} />
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

export default Dashboard;
