// src/finance/pages/Reports.jsx
// Profit & Loss, Tax Year (Mar–Feb), Profit Split and Export.

import { useState } from "react";
import { Download, FileText, FileSpreadsheet } from "lucide-react";
import FinanceLayout from "../layout/FinanceLayout";
import { useFinance } from "../context/useFinance";
import { monthKeyOf } from "../services/financeDb";
import {
  totals, inMonth, inMonths, byCategory, taxYearStart, taxYearLabel, taxYearMonths, monthLabel, profitSplit, MONTHS_SHORT,
} from "../services/financeCalc";
import { exportTransactionsCsv, exportPnlCsv, exportSummaryPdf } from "../services/financeExport";
import { MonthPicker } from "./Dashboard";
import { Card, Empty, Money } from "../components/ui";
import { rand } from "../components/format";

function TaxYearPicker({ value, onChange }) {
  const current = taxYearStart();
  const years = [current, current - 1, current - 2, current - 3];
  return (
    <select className="fin-input fin-input-inline" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {years.map((y) => <option key={y} value={y}>Tax year {taxYearLabel(y)}</option>)}
    </select>
  );
}

// ---------------- Profit & Loss ----------------

export function ProfitLoss() {
  const [ty, setTy] = useState(taxYearStart());
  return (
    <FinanceLayout section="reports" tab="pnl" title="Profit & Loss" actions={<TaxYearPicker value={ty} onChange={setTy} />}>
      <PnlBody ty={ty} />
    </FinanceLayout>
  );
}

function PnlBody({ ty }) {
  const { entries } = useFinance();
  const months = taxYearMonths(ty);
  const now = monthKeyOf(new Date());
  const rows = months.map((k) => ({ k, ...totals(inMonth(entries, k)), future: k > now }));
  const max = Math.max(1, ...rows.map((r) => Math.max(r.in, r.out)));
  const t = totals(inMonths(entries, months));

  return (
    <>
      <div className="fin-stats">
        <div className="fin-stat tone-in"><span className="fin-stat-label">Money in · {taxYearLabel(ty)}</span><span className="fin-stat-value">{rand(t.in)}</span></div>
        <div className="fin-stat tone-out"><span className="fin-stat-label">Money out</span><span className="fin-stat-value">{rand(t.out)}</span></div>
        <div className={"fin-stat " + (t.profit >= 0 ? "tone-profit" : "tone-out")}><span className="fin-stat-label">Profit</span><span className="fin-stat-value">{rand(t.profit)}</span></div>
      </div>
      <Card title="Month by month">
        <div className="fin-chart">
          {rows.map((r, i) => (
            <div className={"fin-chart-col" + (r.future ? " is-future" : "")} key={r.k} title={`${monthLabel(r.k)} — in ${rand(r.in)}, out ${rand(r.out)}, profit ${rand(r.profit)}`}>
              <div className="fin-chart-bars">
                <span className="fin-chart-bar in" style={{ height: (r.in / max) * 100 + "%" }} />
                <span className="fin-chart-bar out" style={{ height: (r.out / max) * 100 + "%" }} />
              </div>
              <span className="fin-chart-label">{MONTHS_SHORT[(2 + i) % 12]}</span>
            </div>
          ))}
        </div>
        <div className="fin-legend"><span className="in">Money in</span><span className="out">Money out</span></div>
      </Card>
      <Card>
        <div className="fin-table-wrap">
          <table className="fin-table">
            <thead><tr><th>Month</th><th className="num">Money in</th><th className="num">Money out</th><th className="num">Profit</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.k} className={r.future ? "is-muted" : ""}>
                  <td>{monthLabel(r.k, true)}</td>
                  <td className="num"><Money value={r.in} tone="in" /></td>
                  <td className="num"><Money value={r.out} tone="out" /></td>
                  <td className="num"><Money value={r.profit} /></td>
                </tr>
              ))}
              <tr className="is-total">
                <td>Total</td><td className="num"><Money value={t.in} tone="in" /></td><td className="num"><Money value={t.out} tone="out" /></td><td className="num"><Money value={t.profit} /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

// ---------------- Tax year by category ----------------

export function TaxYear() {
  const [ty, setTy] = useState(taxYearStart());
  return (
    <FinanceLayout section="reports" tab="tax-year" title="Tax Year" actions={<TaxYearPicker value={ty} onChange={setTy} />}>
      <TaxYearBody ty={ty} />
    </FinanceLayout>
  );
}

function TaxYearBody({ ty }) {
  const { entries, cat } = useFinance();
  const cur = byCategory(inMonths(entries, taxYearMonths(ty)));
  const prev = byCategory(inMonths(entries, taxYearMonths(ty - 1)));
  const ids = [...new Set([...Object.keys(cur), ...Object.keys(prev)])];
  const income = ids.filter((id) => cat[id]?.kind === "income");
  const expense = ids.filter((id) => !income.includes(id));
  const sum = (list, map, key) => list.reduce((s, id) => s + (map[id]?.[key] || 0), 0);
  const t = totals(inMonths(entries, taxYearMonths(ty)));

  const section = (title, list, key) => (
    <Card title={title}>
      {list.length === 0 ? <Empty>Nothing yet.</Empty> : (
        <table className="fin-table">
          <thead><tr><th>Category</th><th className="num">{taxYearLabel(ty)}</th><th className="num">{taxYearLabel(ty - 1)}</th><th className="num">Change</th></tr></thead>
          <tbody>
            {list.sort((a, b) => (cur[b]?.[key] || 0) - (cur[a]?.[key] || 0)).map((id) => {
              const a = cur[id]?.[key] || 0;
              const b = prev[id]?.[key] || 0;
              return (
                <tr key={id}>
                  <td>{cat[id]?.name || id}</td>
                  <td className="num"><Money value={a} /></td>
                  <td className="num fin-text-dim"><Money value={b} /></td>
                  <td className="num">{b ? `${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 100)}%` : "—"}</td>
                </tr>
              );
            })}
            <tr className="is-total"><td>Total</td><td className="num"><Money value={sum(list, cur, key)} /></td><td className="num"><Money value={sum(list, prev, key)} /></td><td /></tr>
          </tbody>
        </table>
      )}
    </Card>
  );

  return (
    <>
      <div className="fin-summary-line">
        Tax year {taxYearLabel(ty)} runs 1 March {ty} to end February {ty + 1}. Profit so far <Money value={t.profit} />.
      </div>
      <div className="fin-two">
        {section("Income by category", income, "in")}
        {section("Spending by category", expense, "out")}
      </div>
      <div className="fin-footnote">For SARS returns, give your accountant the Export files. This view is for planning, not tax advice.</div>
    </>
  );
}

// ---------------- Profit split ----------------

export function ProfitSplit() {
  const [mode, setMode] = useState("month");
  const [month, setMonth] = useState(monthKeyOf(new Date()));
  const [ty, setTy] = useState(taxYearStart());
  return (
    <FinanceLayout
      section="reports" tab="split" title="Profit Split"
      actions={
        <>
          <div className="fin-segment small">
            <button className={"fin-segment-btn" + (mode === "month" ? " is-active" : "")} onClick={() => setMode("month")}>Month</button>
            <button className={"fin-segment-btn" + (mode === "year" ? " is-active" : "")} onClick={() => setMode("year")}>Tax year</button>
          </div>
          {mode === "month" ? <MonthPicker value={month} onChange={setMonth} /> : <TaxYearPicker value={ty} onChange={setTy} />}
        </>
      }
    >
      <SplitBody months={mode === "month" ? [month] : taxYearMonths(ty)} label={mode === "month" ? monthLabel(month, true) : `tax year ${taxYearLabel(ty)}`} />
    </FinanceLayout>
  );
}

const SPLIT_COLORS = ["#F26D11", "#A0A1A4", "#E08A4A", "#5E656C", "#C9CACC", "#8A4A1C"];

function SplitBody({ months, label }) {
  const { entries, data } = useFinance();
  const t = totals(inMonths(entries, months));
  const shares = profitSplit(t.profit, data.settings.split);
  const totalPct = data.settings.split.reduce((s, x) => s + Number(x.pct || 0), 0);
  return (
    <>
      <div className="fin-summary-line">Profit for {label}: <Money value={t.profit} /> {t.profit <= 0 && "— nothing to split."}</div>
      <Card>
        <div className="fin-split-bar">
          {shares.map((s, i) => <span key={s.key} style={{ width: s.pct + "%", background: SPLIT_COLORS[i % SPLIT_COLORS.length] }} title={`${s.label} ${s.pct}%`} />)}
        </div>
        <div className="fin-split-grid">
          {shares.map((s, i) => (
            <div className="fin-split-item" key={s.key}>
              <span className="fin-split-dot" style={{ background: SPLIT_COLORS[i % SPLIT_COLORS.length] }} />
              <span className="fin-split-name">{s.label}</span>
              <span className="fin-split-pct">{s.pct}%</span>
              <span className="fin-split-amt"><Money value={s.amount} /></span>
            </div>
          ))}
        </div>
      </Card>
      {totalPct !== 100 && <div className="fin-error">The shares add up to {totalPct}%, not 100%. Fix them under Settings → General.</div>}
      <div className="fin-footnote">This shows each share of the profit. Paying owners out is a separate decision (and may have tax implications) — post any payout as a Money-out transaction.</div>
    </>
  );
}

// ---------------- Export ----------------

export function Export() {
  return (
    <FinanceLayout section="reports" tab="export" title="Export">
      <ExportBody />
    </FinanceLayout>
  );
}

function ExportBody() {
  const fin = useFinance();
  const { entries, data } = fin;
  const [range, setRange] = useState("taxyear");
  const [ty, setTy] = useState(taxYearStart());
  const [month, setMonth] = useState(monthKeyOf(new Date()));
  const months = range === "taxyear" ? taxYearMonths(ty) : [month];
  const label = range === "taxyear" ? `Tax year ${taxYearLabel(ty)}` : monthLabel(month, true);
  const fileLabel = range === "taxyear" ? `TY${taxYearLabel(ty).replace("/", "-")}` : month;
  const count = inMonths(entries, months).length;

  return (
    <>
      <Card title="What to export">
        <div className="fin-filters">
          <div className="fin-segment small">
            <button className={"fin-segment-btn" + (range === "taxyear" ? " is-active" : "")} onClick={() => setRange("taxyear")}>Tax year</button>
            <button className={"fin-segment-btn" + (range === "month" ? " is-active" : "")} onClick={() => setRange("month")}>One month</button>
          </div>
          {range === "taxyear" ? <TaxYearPicker value={ty} onChange={setTy} /> : <MonthPicker value={month} onChange={setMonth} />}
          <span className="fin-summary-line">{count} ledger entries in {label}</span>
        </div>
      </Card>
      <div className="fin-export-grid">
        <button className="fin-export" onClick={() => exportTransactionsCsv(entries, months, fin, fileLabel)} disabled={!count}>
          <FileSpreadsheet size={22} /><span className="fin-export-title">Transactions (CSV)</span><span className="fin-export-sub">Every ledger entry, incl. reversals and invoice payments. Opens in Excel.</span>
        </button>
        <button className="fin-export" onClick={() => exportPnlCsv(entries, months, fin, fileLabel)} disabled={!count}>
          <Download size={22} /><span className="fin-export-title">Profit & Loss (CSV)</span><span className="fin-export-sub">Month by month with a column per category.</span>
        </button>
        <button className="fin-export" onClick={() => exportSummaryPdf(entries, months, fin, data.settings.split, label, fileLabel)} disabled={!count}>
          <FileText size={22} /><span className="fin-export-title">Summary (PDF)</span><span className="fin-export-sub">Totals, P&L by month, categories and profit split.</span>
        </button>
      </div>
    </>
  );
}
