// src/finance/pages/Dashboard.jsx
// The Finance landing page.
//   • Quick actions: new invoice, record income, add expense
//   • 4 cards: Revenue, Expenses, Net cash flow (for a period) + Outstanding invoices (now)
//   • Revenue vs expenses (6 months) with monthly performance, and cash in accounts
//   • Recent transactions, upcoming client payments, overdue invoices, other things needing attention
// Revenue, profit (net cash flow) and cash in the bank are shown separately on purpose.

import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Lock, CalendarDays, FilePlus2, ArrowDownLeft, ShoppingBag } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import TransactionForm from "../components/TransactionForm";
import {
  totals, inMonth, attention, accountBalances, monthLabel, shiftMonth, outstandingInvoices, upcomingClientPayments,
  entriesForPeriod, taxYearStart, taxYearLabel, MONTHS_SHORT,
} from "../services/financeCalc";
import { monthKeyOf } from "../services/financeDb";
import { Stat, Card, Empty, Money, Pill } from "../components/ui";
import { rand, day } from "../components/format";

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
      {fin?.data && <DashboardBody month={month} data={fin.data} entries={fin.entries} cat={fin.cat} acc={fin.acc} />}
    </FinanceLayout>
  );
}

const PERIODS = [["month", "This month"], ["year", "Tax year"], ["all", "All time"]];

function DashboardBody({ month, data, entries, cat, acc }) {
  const [period, setPeriod] = useState("month");
  const [recording, setRecording] = useState(false);

  const t = totals(entriesForPeriod(entries, period, month));
  const prev = period === "month" ? totals(inMonth(entries, shiftMonth(month, -1))) : null;
  const outstanding = outstandingInvoices(data);
  const owingTotal = outstanding.reduce((s, i) => s + i.owing, 0);
  const overdue = outstanding.filter((i) => i.overdue);
  const upcoming = upcomingClientPayments(data, 30);
  const recent = entries.slice(0, 6);
  const other = attention(data, entries).filter((a) => a.kind !== "invoice");
  const bal = accountBalances(data, entries);
  const accounts = data.accounts.filter((a) => !a.archived);

  const six = Array.from({ length: 6 }, (_, i) => {
    const k = shiftMonth(month, i - 5);
    return { k, ...totals(inMonth(entries, k)) };
  });
  const max = Math.max(1, ...six.map((m) => Math.max(m.in, m.out)));

  const periodNote = period === "month" ? monthLabel(month, true) : period === "year" ? `Tax year ${taxYearLabel(taxYearStart(new Date(month + "-01T12:00:00")))}` : "Since you started";
  const delta = (now, before, upIsGood = true) => {
    if (!prev || !before) return null;
    const pct = Math.round(((now - before) / Math.abs(before)) * 1000) / 10;
    const up = pct >= 0;
    return { up, good: upIsGood ? up : !up, text: `${Math.abs(pct)}%` };
  };

  return (
    <div className="fin-dash">
      <div className="fin-dash-bar">
        <div className="fin-quick">
          <Link className="fin-btn" to="/finance/money/invoices?new=1"><FilePlus2 size={15} /> New invoice</Link>
          <button className="fin-btn" onClick={() => setRecording(true)}><ArrowDownLeft size={15} /> Record income</button>
          <Link className="fin-btn" to="/finance/money/expenses?new=1"><ShoppingBag size={15} /> Add expense</Link>
        </div>
        <div className="fin-segment small" role="group" aria-label="Period">
          {PERIODS.map(([k, l]) => (
            <button key={k} className={"fin-segment-btn" + (period === k ? " is-active" : "")} onClick={() => setPeriod(k)}>{l}</button>
          ))}
        </div>
      </div>

      <div className="fin-stats four">
        <Stat label="Total revenue" value={t.in} tone="in" note={`All recorded income · ${periodNote}`} delta={delta(t.in, prev?.in)} sub={prev?.in ? "vs last month" : null} />
        <Stat label="Total expenses" value={t.out} tone="out" note={`All recorded expenses · ${periodNote}`} delta={delta(t.out, prev?.out, false)} sub={prev?.out ? "vs last month" : null} />
        <Stat label="Outstanding invoices" value={owingTotal} tone="warn" note="Money still owed by clients">
          {outstanding.length} {outstanding.length === 1 ? "invoice" : "invoices"}{overdue.length > 0 && <span className="fin-text-bad"> · {overdue.length} overdue</span>}
        </Stat>
        <Stat label="Net cash flow" value={t.profit} tone={t.profit >= 0 ? "profit" : "out"} note={`Recorded cash movement · ${periodNote}`} delta={delta(t.profit, prev?.profit)} sub={prev?.profit ? "vs last month" : null} />
      </div>

      <div className="fin-dash-grid">
        <Card title="Revenue vs expenses · last 6 months" action={<Link className="fin-link" to="/finance/reports/pnl">Full report →</Link>}>
          <div className="fin-chart six" role="img" aria-label="Revenue and expenses per month for the last six months">
            {six.map((m) => (
              <div className="fin-chart-col" key={m.k} title={`${monthLabel(m.k)} — revenue ${rand(m.in)}, expenses ${rand(m.out)}`}>
                <div className="fin-chart-bars">
                  <span className="fin-chart-bar in" style={{ height: (m.in / max) * 100 + "%" }} />
                  <span className="fin-chart-bar out" style={{ height: (m.out / max) * 100 + "%" }} />
                </div>
                <span className="fin-chart-label">{MONTHS_SHORT[Number(m.k.slice(5)) - 1]}</span>
              </div>
            ))}
          </div>
          <div className="fin-legend"><span className="in">Revenue</span><span className="out">Expenses</span></div>
          <table className="fin-table fin-perf">
            <thead><tr><th>Month</th><th className="num">Revenue</th><th className="num">Expenses</th><th className="num">Net</th><th className="num">Margin</th></tr></thead>
            <tbody>
              {[...six].reverse().map((m) => (
                <tr key={m.k}>
                  <td>{monthLabel(m.k)}</td>
                  <td className="num"><Money value={m.in} /></td>
                  <td className="num"><Money value={m.out} /></td>
                  <td className="num"><Money value={m.profit} tone={m.profit < 0 ? "out" : m.profit > 0 ? "in" : ""} /></td>
                  <td className="num fin-text-dim">{m.in > 0 ? Math.round((m.profit / m.in) * 100) + "%" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Cash in accounts" action={<Link className="fin-link" to="/finance/money/accounts">Manage →</Link>}>
          {accounts.length === 0 ? (
            <Empty>No accounts yet. <Link className="fin-link" to="/finance/money/accounts">Add your bank, cash and card accounts</Link>.</Empty>
          ) : (
            <>
              <div className="fin-acc-hero">
                <span className="fin-acc-hero-value">{rand(bal.total)}</span>
                <span className="fin-stat-note">What's actually in the accounts right now</span>
              </div>
              {accounts.map((a) => (
                <div className="fin-acc-row" key={a.id}>
                  <span className="fin-acc-name">{a.name}<span className="fin-acc-type">{a.type}{a.number ? ` · ****${a.number}` : ""}</span></span>
                  <Money value={bal.byId[a.id] || 0} tone={(bal.byId[a.id] || 0) < 0 ? "out" : ""} />
                </div>
              ))}
              {bal.unassigned > 0 && (
                <div className="fin-acc-row is-warn">
                  <span className="fin-acc-name">Invoice payments (no account set)<Link className="fin-acc-type" to="/finance/settings/general">Set account →</Link></span>
                  <Money value={bal.unassigned} />
                </div>
              )}
            </>
          )}
        </Card>
      </div>

      <div className="fin-dash-grid even">
        <Card title="Recent transactions" action={<Link className="fin-link" to="/finance/money/transactions">All transactions →</Link>}>
          {recent.length === 0 ? <Empty>No transactions yet.</Empty> : recent.map((e) => (
            <div className="fin-row" key={e.id}>
              <span className="fin-row-date">{day(e.date)}</span>
              <span className="fin-row-main">
                <span className={"fin-cell-main" + (e.reversedBy ? " is-struck" : "")}>{e.description || "—"}</span>
                <span className="fin-cell-sub">{e.type === "transfer" ? `${acc[e.accountId]?.name || "?"} → ${acc[e.toAccountId]?.name || "?"}` : [cat[e.categoryId]?.name, e.party].filter(Boolean).join(" · ")}</span>
              </span>
              <Money value={e.type === "out" ? -e.amount : e.amount} tone={e.type === "in" ? "in" : e.type === "out" ? "out" : ""} />
            </div>
          ))}
        </Card>

        <Card title="Upcoming client payments · 30 days" action={<Link className="fin-link" to="/finance/money/invoices">Invoices →</Link>}>
          {upcoming.length === 0 ? <Empty>No client payments due in the next 30 days.</Empty> : upcoming.map((u) => (
            <div className="fin-row" key={u.id}>
              <span className="fin-row-date">{day(u.due)}</span>
              <span className="fin-row-main">
                <span className="fin-cell-main">{u.name}</span>
                <span className="fin-cell-sub">{[u.party, u.kind === "retainer" ? "Retainer" : "Invoice"].filter(Boolean).join(" · ")}</span>
              </span>
              <Money value={u.amount} tone="in" />
            </div>
          ))}
        </Card>
      </div>

      <div className="fin-dash-grid even">
        <Card title={<>Overdue invoices {overdue.length > 0 && <span className="fin-count bad">{overdue.length}</span>}</>} action={<Link className="fin-link" to="/finance/money/invoices">Invoices →</Link>}>
          {overdue.length === 0 ? <Empty>No overdue invoices.</Empty> : overdue.map((i) => (
            <div className="fin-row" key={i.id}>
              <span className="fin-row-date fin-text-bad">{i.daysOverdue}d late</span>
              <span className="fin-row-main">
                <span className="fin-cell-main">{i.invoiceNumber || "Invoice"}{i.client ? " · " + i.client : ""}</span>
                <span className="fin-cell-sub">Due {day(i.due)}</span>
              </span>
              <Money value={i.owing} tone="out" />
            </div>
          ))}
        </Card>

        <Card title="Also needs attention" action={<Link className="fin-link" to="/finance/planning/upcoming">Upcoming →</Link>}>
          {other.length === 0 ? <Empty>Nothing else needs attention.</Empty> : other.slice(0, 6).map((it, i) => (
            <Link to={it.link} className="fin-row is-link" key={i}>
              <span className="fin-row-main">
                <span className="fin-cell-main">{it.title}</span>
                {it.detail && <span className="fin-cell-sub">{it.detail}</span>}
              </span>
              <Pill tone={it.tone === "bad" ? "bad" : "warn"}>{it.action}</Pill>
            </Link>
          ))}
        </Card>
      </div>

      {recording && <TransactionForm initialType="in" onClose={() => setRecording(false)} />}
    </div>
  );
}

export default Dashboard;
