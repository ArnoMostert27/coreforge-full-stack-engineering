// src/finance/components/ui.jsx
// Small building blocks shared by every Finance page.

import { useState } from "react";
import { rand } from "./format";
import { useAction } from "./useAction";
import { X } from "lucide-react";
import { useFinance } from "../context/useFinance";
import { todayInput } from "../services/financeDb";

export function Money({ value, tone, sign }) {
  const t = tone || (value < 0 ? "bad" : "");
  return <span className={"fin-money" + (t ? " tone-" + t : "")}>{rand(value, { sign })}</span>;
}

// Small area sparkline for the stat cards (decorative).
export function Spark({ values = [], color = "#ff7a1a", id }) {
  const v = values.length > 1 ? values : [0, 0];
  const max = Math.max(...v), min = Math.min(...v);
  const span = max - min || 1;
  const W = 120, H = 44;
  const pts = v.map((y, i) => [(i / (v.length - 1)) * W, H - 4 - ((y - min) / span) * (H - 10)]);
  const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
  const gid = "sp-" + id;
  return (
    <svg className="fin-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.35" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${W} ${H} L0 ${H}Z`} fill={`url(#${gid})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
    </svg>
  );
}

const TONE_COLOR = { in: "#3fd68f", out: "#ff5a5f", profit: "#ff7a1a", neutral: "#ffb52e" };

export function Stat({ label, value, tone, sub, icon: Icon, spark, delta }) {
  return (
    <div className={"fin-stat" + (tone ? " tone-" + tone : "")}>
      <div className="fin-stat-head">
        <span className="fin-stat-label">{label}</span>
        {Icon && <span className="fin-stat-icon"><Icon size={18} strokeWidth={2} /></span>}
      </div>
      <span className="fin-stat-value">{rand(value)}</span>
      <div className="fin-stat-foot">
        <span className="fin-stat-sub">
          {delta && <span className={"fin-delta " + (delta.good ? "is-good" : "is-bad")}>{delta.up ? "▲" : "▼"} {delta.text}</span>}
          {sub}
        </span>
        {spark && <Spark values={spark} color={TONE_COLOR[tone] || TONE_COLOR.neutral} id={label.replace(/\W/g, "")} />}
      </div>
    </div>
  );
}

export function Card({ title, action, children, className = "" }) {
  return (
    <section className={"fin-card " + className}>
      {(title || action) && (
        <div className="fin-card-head">
          <span className="fin-card-title">{title}</span>
          {action}
        </div>
      )}
      <div className="fin-card-body">{children}</div>
    </section>
  );
}

export function Empty({ children }) {
  return <div className="fin-empty">{children}</div>;
}

export function Pill({ tone, children }) {
  return <span className={"fin-pill" + (tone ? " tone-" + tone : "")}>{children}</span>;
}

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="fin-modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={"fin-modal" + (wide ? " is-wide" : "")}>
        <div className="fin-modal-head">
          <span>{title}</span>
          <button className="fin-icon-btn" onClick={onClose} title="Close"><X size={16} /></button>
        </div>
        <div className="fin-modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, hint, children, half }) {
  return (
    <label className={"fin-field" + (half ? " is-half" : "")}>
      <span className="fin-label">{label}</span>
      {children}
      {hint && <span className="fin-hint">{hint}</span>}
    </label>
  );
}

export function AccountSelect({ value, onChange, includeEmpty, exclude }) {
  const { activeAccounts } = useFinance();
  return (
    <select className="fin-input" value={value || ""} onChange={(e) => onChange(e.target.value)}>
      {(includeEmpty || !value) && <option value="">{activeAccounts.length ? "Choose account…" : "Add an account first (Money → Accounts)"}</option>}
      {activeAccounts.filter((a) => a.id !== exclude).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
  );
}

export function CategorySelect({ value, onChange, kind = "expense" }) {
  const { expenseCats, incomeCats } = useFinance();
  const list = kind === "income" ? incomeCats : kind === "all" ? [...expenseCats, ...incomeCats] : expenseCats;
  return (
    <select className="fin-input" value={value || ""} onChange={(e) => onChange(e.target.value)}>
      {!value && <option value="">Choose category…</option>}
      {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}

export function PersonSelect({ value, onChange }) {
  const { people } = useFinance();
  return (
    <select className="fin-input" value={value || ""} onChange={(e) => onChange(e.target.value, people.find((p) => p.email === e.target.value)?.name || "")}>
      <option value="">Choose person…</option>
      {people.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}
    </select>
  );
}

// Small dialog: pick the date and account for a payment, then confirm.
export function PayDialog({ title, text, amount, defaultAccount, confirmLabel = "Confirm", onConfirm, onClose, editableAmount }) {
  const [dayValue, setDay] = useState(todayInput());
  const { activeAccounts } = useFinance();
  const [accountId, setAccount] = useState(defaultAccount || activeAccounts[0]?.id || "");
  const [amt, setAmt] = useState(amount);
  const { busy, error, run } = useAction();
  return (
    <Modal title={title} onClose={onClose}>
      {text && <p className="fin-modal-text">{text}</p>}
      <div className="fin-form">
        <Field label="Date" half><input type="date" className="fin-input" value={dayValue} onChange={(e) => setDay(e.target.value)} /></Field>
        <Field label="Amount (R)" half>
          <input type="number" step="0.01" className="fin-input" value={amt} onChange={(e) => setAmt(e.target.value)} disabled={!editableAmount} />
        </Field>
        <Field label="Account"><AccountSelect value={accountId} onChange={setAccount} /></Field>
      </div>
      {error && <div className="fin-error">{error}</div>}
      <div className="fin-modal-actions">
        <button className="fin-btn ghost" onClick={onClose}>Cancel</button>
        <button className="fin-btn primary" disabled={busy || !accountId} onClick={() => run(() => onConfirm({ day: dayValue, accountId, amount: Number(amt) }), onClose)}>
          {busy ? "Saving…" : confirmLabel}
        </button>
      </div>
      <div className="fin-footnote">This posts a permanent ledger entry. Mistakes are fixed with a reversing entry.</div>
    </Modal>
  );
}
