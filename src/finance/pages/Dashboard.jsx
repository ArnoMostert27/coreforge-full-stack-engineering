// src/finance/pages/Dashboard.jsx
// Calm on purpose: 3 numbers, what needs attention, and where the money is.

import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ChevronLeft, ChevronRight, Lock, CalendarDays, ArrowUpRight, ArrowDownRight, TrendingUp, FileWarning, CalendarClock,
  Gauge, BadgePercent, ShieldAlert, Landmark, Banknote, CreditCard, PiggyBank, Wallet,
} from "lucide-react";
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
      <CalendarDays size={16} className="fin-month-cal" aria-hidden="true" />
      <button className="fin-icon-btn" onClick={() => onChange(shiftMonth(value, -1))} aria-label="Previous month"><ChevronLeft size={16} /></button>
      <span className="fin-month-label">{monthLabel(value, true)}</span>
      <button className="fin-icon-btn" onClick={() => onChange(shiftMonth(value, 1))} disabled={value >= current} aria-label="Next month"><ChevronRight size={16} /></button>
      {lockedKeys.has(value) && <Lock size={14} strokeWidth={2.2} className="fin-lock-ico" aria-label="Closed month" />}
    </div>
  );
}

function Dashboard() {
  const fin = useFinance();
  const [month, setMonth] = useState(monthKeyOf(new Date()));
  return (
    <FinanceLayout section="dashboard" title="Finance" actions={fin?.data && <MonthPicker value={month} onChange={setMonth} />}>
      {fin?.data && <DashboardBody month={month} data={fin.data} entries={fin.entries} />}
    </FinanceLayout>
  );
}

const ATTN_ICON = { invoice: FileWarning, due: CalendarClock, budget: Gauge, commission: BadgePercent, warranty: ShieldAlert };
const ACC_ICON = { bank: Landmark, cash: Banknote, card: CreditCard, savings: PiggyBank, other: Wallet };

function initials(name) {
  return String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
}

function DashboardBody({ month, data, entries }) {
  const [showAll, setShowAll] = useState(false);
  const t = totals(inMonth(entries, month));
  const prev = totals(inMonth(entries, shiftMonth(month, -1)));
  const last6 = Array.from({ length: 6 }, (_, i) => totals(inMonth(entries, shiftMonth(month, i - 5))));
  const items = attention(data, entries);
  const shown = showAll ? items : items.slice(0, 5);
  const bal = accountBalances(data, entries);
  const accounts = data.accounts.filter((a) => !a.archived);
  const share = accounts.reduce((s, a) => s + Math.abs(bal.byId[a.id] || 0), 0) || 1;

  // Delta vs last month. For money out, going up is bad.
  const delta = (now, before, upIsGood = true) => {
    if (!before) return null;
    const pct = Math.round(((now - before) / Math.abs(before)) * 1000) / 10;
    const up = pct >= 0;
    return { up, good: upIsGood ? up : !up, text: `${Math.abs(pct)}%` };
  };

  return (
    <div className="fin-dash">
      <div className="fin-stats">
        <Stat label="Money in this month" value={t.in} tone="in" icon={ArrowUpRight} spark={last6.map((x) => x.in)} delta={delta(t.in, prev.in)} sub="vs last month" />
        <Stat label="Money out this month" value={t.out} tone="out" icon={ArrowDownRight} spark={last6.map((x) => x.out)} delta={delta(t.out, prev.out, false)} sub="vs last month" />
        <Stat label="Profit this month" value={t.profit} tone="profit" icon={TrendingUp} spark={last6.map((x) => x.profit)} delta={delta(t.profit, prev.profit)} sub="vs last month" />
      </div>

      <div className="fin-dash-grid">
        <Card
          title={<>Needs attention {items.length > 0 && <span className="fin-count">{items.length}</span>}</>}
          action={items.length > 5 && <button className="fin-link" onClick={() => setShowAll((s) => !s)}>{showAll ? "Show less" : "View all →"}</button>}
        >
          {items.length === 0 ? (
            <Empty>Nothing needs attention. Nice.</Empty>
          ) : (
            shown.map((it, i) => {
              const Icon = ATTN_ICON[it.kind];
              return (
                <div className="fin-attn" key={i}>
                  {it.kind === "person" ? (
                    <span className="fin-attn-ico is-person">{initials(it.who)}</span>
                  ) : (
                    <span className={"fin-attn-ico tone-" + (it.kind === "budget" ? "gold" : it.tone)}>{Icon && <Icon size={18} strokeWidth={2} />}</span>
                  )}
                  <span className="fin-attn-main">
                    <span className="fin-attn-title">{it.title}</span>
                    {it.kind === "budget" ? (
                      <span className="fin-attn-bar"><i style={{ width: Math.min(100, it.pct) + "%" }} className={it.tone === "bad" ? "is-over" : ""} /></span>
                    ) : (
                      it.detail && <span className="fin-attn-detail">{it.detail}</span>
                    )}
                  </span>
                  {it.kind === "budget" && <span className="fin-attn-figure">{it.detail}</span>}
                  <Link to={it.link} className={"fin-btn small" + (it.action === "Pay" ? " primary" : " glass")}>{it.action === "Pay" ? "Mark paid" : it.action}</Link>
                </div>
              );
            })
          )}
        </Card>

        <Card title="Accounts" action={<Link className="fin-link" to="/finance/money/accounts">Manage →</Link>}>
          {accounts.length === 0 ? (
            <Empty>No accounts yet. <Link className="fin-link" to="/finance/money/accounts">Add your bank, cash and card accounts</Link>.</Empty>
          ) : (
            <>
              <div className="fin-acc-hero">
                <span className="fin-stat-label">Total balance</span>
                <span className="fin-acc-hero-value">{rand(bal.total)}</span>
                <span className="fin-acc-split">
                  {accounts.map((a, i) => (
                    <i key={a.id} style={{ flex: Math.abs(bal.byId[a.id] || 0) || 0.0001 }} className={(bal.byId[a.id] || 0) < 0 ? "is-neg" : "c" + (i % 3)} title={a.name} />
                  ))}
                </span>
              </div>
              {accounts.map((a) => {
                const Icon = ACC_ICON[a.type] || Wallet;
                const v = bal.byId[a.id] || 0;
                return (
                  <div className="fin-acc-row" key={a.id}>
                    <span className={"fin-acc-ico type-" + a.type}><Icon size={18} strokeWidth={2} /></span>
                    <span className="fin-acc-name">
                      {a.name}
                      <span className="fin-acc-type">{a.type}{a.number ? ` · ****${a.number}` : ""}</span>
                      <span className="fin-acc-bar"><i style={{ width: Math.round((Math.abs(v) / share) * 100) + "%" }} className={v < 0 ? "is-neg" : ""} /></span>
                    </span>
                    <Money value={v} tone={v < 0 ? "out" : "in"} />
                  </div>
                );
              })}
              {bal.unassigned > 0 && (
                <div className="fin-acc-row is-warn">
                  <span className="fin-acc-ico"><FileWarning size={18} /></span>
                  <span className="fin-acc-name">Invoice payments (no account set)<Link className="fin-acc-type" to="/finance/settings/general">Set account →</Link></span>
                  <Money value={bal.unassigned} />
                </div>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

export default Dashboard;
