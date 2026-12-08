// src/finance/layout/FinanceLayout.jsx
// The Finance app's own shell: its own sidebar, a "Back to CoreForge" button,
// tabs for the current section, and the slide-out Finance AI panel.

import { useState } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Settings, Sparkles, Plus, X } from "lucide-react";
import { SECTIONS } from "./sections";
import { useFinance } from "../context/useFinance";
import TransactionForm from "../components/TransactionForm";
import FinanceAi from "../components/FinanceAi";
import "../styles/finance.css";


function FinanceLayout({ section = "dashboard", tab, title, actions, children }) {
  const navigate = useNavigate();
  const fin = useFinance();
  const [newTx, setNewTx] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const current = SECTIONS.find((s) => s.key === section);
  const main = SECTIONS.filter((s) => s.key !== "settings");
  const settings = SECTIONS.find((s) => s.key === "settings");

  return (
    <div className={"fin-shell" + (aiOpen ? " ai-open" : "")}>
      <aside className="fin-rail">
        <Link to="/finance" className="fin-brand">
          <span className="fin-brand-mark">CF</span>
          <span className="fin-brand-text">
            <span className="fin-brand-name">CoreForge</span>
            <span className="fin-brand-app">Finance</span>
          </span>
        </Link>

        <button className="fin-back" onClick={() => navigate("/briefing")}>
          <ArrowLeft size={15} strokeWidth={2} /> Back to CoreForge
        </button>

        <nav className="fin-nav">
          {main.map((s) => {
            const Icon = s.icon;
            return (
              <NavLink key={s.key} to={s.to} end={s.key === "dashboard"} className={() => "fin-nav-item" + (s.key === section ? " is-active" : "")}>
                <Icon size={17} strokeWidth={1.8} /> <span>{s.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="fin-rail-foot">
          <NavLink to={settings.to} className={() => "fin-nav-item" + (section === "settings" ? " is-active" : "")}>
            <Settings size={17} strokeWidth={1.8} /> <span>Settings</span>
          </NavLink>
          <div className="fin-version">Admins only · Finance v1.0</div>
        </div>
      </aside>

      <div className="fin-main">
        <header className="fin-top">
          <div>
            <h1 className="fin-title">{title || current?.label}</h1>
          </div>
          <div className="fin-top-actions">
            {actions}
            <button className="fin-btn ghost" onClick={() => setAiOpen((o) => !o)} title="Ask Finance AI">
              <Sparkles size={14} strokeWidth={2} /> Ask AI
            </button>
            <button className="fin-btn primary" onClick={() => setNewTx(true)} disabled={!fin?.data}>
              <Plus size={14} strokeWidth={2.2} /> New transaction
            </button>
          </div>
        </header>

        {current?.tabs.length > 0 && (
          <div className="fin-tabs">
            {current.tabs.map(([key, label]) => (
              <NavLink key={key} to={`${current.to}/${key}`} className={() => "fin-tab" + (tab === key ? " is-active" : "")}>{label}</NavLink>
            ))}
          </div>
        )}

        <main className="fin-content">
          {fin?.loading && !fin?.data && <div className="fin-status">Loading finance…</div>}
          {fin?.error && <div className="fin-status is-error">{fin.error}</div>}
          {fin?.data && children}
        </main>
      </div>

      {aiOpen && (
        <aside className="fin-ai-panel">
          <div className="fin-ai-panel-head">
            <span><Sparkles size={15} strokeWidth={2} /> Ask Finance AI</span>
            <button className="fin-icon-btn" onClick={() => setAiOpen(false)} title="Close"><X size={16} /></button>
          </div>
          {fin?.data ? <FinanceAi /> : <div className="fin-status">Loading…</div>}
        </aside>
      )}

      {newTx && fin?.data && <TransactionForm onClose={() => setNewTx(false)} />}
    </div>
  );
}

export default FinanceLayout;
