// src/finance/layout/FinanceLayout.jsx
// The Finance app's own shell: logo sidebar (6 sections), big title header with
// month picker / New Transaction / admin badge, section tabs, brand footer,
// and the slide-out Finance AI panel. Glass-on-ember look (styles/finance.css).

import { useState } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronsLeft, ChevronsRight, Sparkles, Plus, X, ShieldCheck } from "lucide-react";
import { SECTIONS } from "./sections";
import { useFinance } from "../context/useFinance";
import TransactionForm from "../components/TransactionForm";
import FinanceAi from "../components/FinanceAi";
import QuotaBanner from "../../components/QuotaBanner";
import logo from "../../assets/coreforge-logo-finance.png";
import { useThemeLogo } from "../../theme";
import "../styles/finance.css";

function initials(name) {
  return String(name || "?").split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
}

function FinanceLayout({ section = "dashboard", tab, title, actions, children }) {
  const navigate = useNavigate();
  const fin = useFinance();
  const [newTx, setNewTx] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const themeLogo = useThemeLogo(); // null on Ember → original logo
  const actor = fin?.actor || {};
  const current = SECTIONS.find((s) => s.key === section);
  const main = SECTIONS.filter((s) => s.key !== "settings");
  const settings = SECTIONS.find((s) => s.key === "settings");

  return (
    <div className={"fin-shell" + (aiOpen ? " ai-open" : "") + (collapsed ? " is-collapsed" : "")}>
      <div className="fin-backdrop" aria-hidden="true"><i className="cf-decal cf-decal-a" /><i className="cf-decal cf-decal-b" /></div>

      <aside className="fin-rail">
        <div className="fin-brand">
          <button className="fin-collapse" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? "Expand menu" : "Collapse menu"}>
            {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
          </button>
          <Link to="/finance" className="fin-logo-link" aria-label="Finance dashboard">
            <img src={themeLogo ? (collapsed ? themeLogo.mark : themeLogo.logo) : logo} alt="Core Forge — We build. You grow." className={"fin-logo" + (themeLogo ? " is-themed" : "")} />
          </Link>
        </div>

        <button className="fin-back" onClick={() => navigate("/briefing")} title="Back to CoreForge">
          <ArrowLeft size={16} strokeWidth={2} /> <span>Back to CoreForge</span>
        </button>

        <nav className="fin-nav" aria-label="Finance">
          <div className="fin-nav-label">Finance</div>
          {main.map((s) => {
            const Icon = s.icon;
            return (
              <NavLink key={s.key} to={s.to} end={s.key === "dashboard"} title={s.label} className={() => "fin-nav-item" + (s.key === section ? " is-active" : "")}>
                <Icon size={17} strokeWidth={1.8} /> <span>{s.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="fin-rail-foot">
          <NavLink to={settings.to} title="Settings" className={() => "fin-nav-item" + (section === "settings" ? " is-active" : "")}>
            <settings.icon size={17} strokeWidth={1.8} /> <span>Settings</span>
          </NavLink>
          <span className="fin-online"><i /> <span>System Online</span></span>
        </div>
      </aside>

      <div className="fin-main">
        <header className="fin-top">
          <div className="fin-top-titles">
            <h1 className="fin-title">{title || current?.label || "Finance"}</h1>
            <div className="fin-subtitle">{current?.subtitle}</div>
          </div>
          <div className="fin-top-actions">
            {actions}
            <button className="fin-btn glass" onClick={() => setAiOpen((o) => !o)} title="Ask Finance AI">
              <Sparkles size={15} strokeWidth={2} /> Ask AI
            </button>
            <button className="fin-btn primary" onClick={() => setNewTx(true)} disabled={!fin?.data}>
              <Plus size={15} strokeWidth={2.4} /> New Transaction
            </button>
            <span className="fin-admin" title={actor.email}>
              <span className="fin-admin-avatar">{initials(actor.name || actor.email)}</span>
              <span className="fin-admin-role">{(actor.role || "admin").toUpperCase()}</span>
            </span>
          </div>
        </header>

        {current?.tabs.length > 0 && (
          <div className="fin-tabs">
            {current.tabs.map(([key, label]) => (
              <NavLink key={key} to={`${current.to}/${key}`} className={() => "fin-tab" + (tab === key ? " is-active" : "")}>{label}</NavLink>
            ))}
          </div>
        )}

        <QuotaBanner />
        <main className="fin-content">
          {fin?.loading && !fin?.data && <div className="fin-status">Loading finance…</div>}
          {fin?.error && <div className="fin-status is-error">{fin.error}</div>}
          {fin?.data && children}
        </main>

        <footer className="fin-footer">
          <span><b className="fin-footer-brand">CORE <em>FORGE</em></b> <span className="fin-footer-sep">|</span> Finance v1.0.0</span>
          <span className="fin-footer-tag">Engineering Performance. Forging Digital Futures.</span>
          <span className="fin-footer-secure"><ShieldCheck size={13} /> Secure • Confidential</span>
        </footer>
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
