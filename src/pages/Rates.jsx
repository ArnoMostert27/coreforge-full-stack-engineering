// src/pages/Rates.jsx
// Rates (admins + managers).
//   Project types — one pricing sheet per project type, opened with its "Rates" button
//   Client rates  — the agreed rate for each client project
//   Fixed costs   — domains, hosting, databases, email, licences...

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Trash2, Printer, X, FileText, RefreshCw, Star } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { useActor } from "../hooks/useActor";
import { listClients } from "../services/clientService";
import { listProjects } from "../services/projectService";
import {
  listRateSheets, saveRateSheet, deleteRateSheet, seedStaticWebsiteSheet, emptySheet, SECTION_DEFAULTS,
  listProjectRates, saveProjectRate, deleteProjectRate, RATE_TYPES,
  listFixedCosts, saveFixedCost, deleteFixedCost, COST_TYPES, COST_FREQ,
} from "../services/rateService";
import "./Rates.css";

const TABS = [["sheets", "Project types"], ["clients", "Client rates"], ["costs", "Fixed costs"]];
const DAY = 86400000;

const money = (n) => "R" + Number(n || 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const label = (list, key) => (list.find(([k]) => k === key) || [key, key])[1];
const linesToList = (text) => String(text || "").split("\n").map((s) => s.trim()).filter(Boolean);

function monthlyOf(c) {
  if (c.frequency === "yearly") return (Number(c.cost) || 0) / 12;
  if (c.frequency === "monthly") return Number(c.cost) || 0;
  return 0;
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + "T00:00:00");
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((d - today) / DAY);
}

// ================= page =================

export default function Rates() {
  const actor = useActor();
  const [tab, setTab] = useState("sheets");
  const [sheets, setSheets] = useState([]);
  const [rates, setRates] = useState([]);
  const [costs, setCosts] = useState([]);
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [viewing, setViewing] = useState(null);   // sheet shown as the formatted rate card
  const [editingSheet, setEditingSheet] = useState(null);
  const [editingRate, setEditingRate] = useState(null);
  const [editingCost, setEditingCost] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      let [s, r, c] = await Promise.all([listRateSheets(), listProjectRates(), listFixedCosts()]);
      if (s.length === 0) {
        // First visit: pre-load the approved Static Website sheet.
        await seedStaticWebsiteSheet(actor);
        s = await listRateSheets();
      }
      setSheets(s);
      setRates(r);
      setCosts(c);
    } catch (err) {
      console.error(err);
      setError(err?.code === "permission-denied" ? "Your Firestore rules don't allow the rates collections yet. Add the rateSheets / projectRates / fixedCosts rules." : "Could not load rates. Try again in a moment.");
    } finally {
      setLoading(false);
    }
    // Names for the client / project pickers. Not essential, so failures are ignored.
    listClients().then(setClients).catch(() => {});
    listProjects().then(setProjects).catch(() => {});
  }, [actor]);

  const allowed = actor.role === "admin" || actor.role === "manager";
  useEffect(() => { if (allowed) load(); }, [load, allowed]);

  const sheetName = useMemo(() => Object.fromEntries(sheets.map((s) => [s.id, s.title])), [sheets]);

  async function removeSheet(s) {
    if (!window.confirm(`Delete the "${s.title}" rate sheet? This cannot be undone.`)) return;
    await deleteRateSheet(s.id);
    load();
  }
  async function removeRate(r) {
    if (!window.confirm(`Delete the rate for ${r.client} — ${r.project}?`)) return;
    await deleteProjectRate(r.id);
    load();
  }
  async function removeCost(c) {
    if (!window.confirm(`Delete the fixed cost "${c.item}"?`)) return;
    await deleteFixedCost(c.id);
    load();
  }

  if (!allowed) {
    return (
      <AppLayout>
        <div className="rt-page"><h1 className="rt-title">Rates</h1><p className="rt-status">Rates are for admins and managers only.</p></div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="rt-page">
        <div className="page-title">Rates</div>
        <header className="rt-head">
          <div>
            <h1 className="rt-title">Pricing &amp; running costs</h1>
            <p className="rt-lead">Rate cards for quoting, agreed client rates and the fixed costs behind each project.</p>
          </div>
          <div className="rt-head-actions">
            <button className="rt-btn" onClick={load} disabled={loading}><RefreshCw size={14} /> Refresh</button>
            {tab === "sheets" && <button className="rt-btn is-primary" onClick={() => setEditingSheet(emptySheet())}><Plus size={14} /> New project type</button>}
            {tab === "clients" && <button className="rt-btn is-primary" onClick={() => setEditingRate({ rateType: "hourly", status: "active" })}><Plus size={14} /> Add client rate</button>}
            {tab === "costs" && <button className="rt-btn is-primary" onClick={() => setEditingCost({ type: "domain", frequency: "yearly", billedTo: "client" })}><Plus size={14} /> Add fixed cost</button>}
          </div>
        </header>

        <nav className="rt-tabs">
          {TABS.map(([k, l]) => (
            <button key={k} className={`rt-tab${tab === k ? " is-active" : ""}`} onClick={() => setTab(k)}>{l}</button>
          ))}
        </nav>

        {error && <p className="rt-status is-error">{error}</p>}
        {loading && !error && <p className="rt-status">Loading rates…</p>}

        {!loading && !error && tab === "sheets" && (
          <SheetsGrid sheets={sheets} onOpen={setViewing} onEdit={setEditingSheet} onDelete={removeSheet} />
        )}
        {!loading && !error && tab === "clients" && (
          <ClientRates rates={rates} sheetName={sheetName} onEdit={setEditingRate} onDelete={removeRate} />
        )}
        {!loading && !error && tab === "costs" && (
          <FixedCosts costs={costs} onEdit={setEditingCost} onDelete={removeCost} />
        )}
      </div>

      {viewing && <RateCard sheet={viewing} onClose={() => setViewing(null)} onEdit={() => { setEditingSheet(viewing); setViewing(null); }} />}
      {editingSheet && (
        <SheetEditor sheet={editingSheet} onClose={() => setEditingSheet(null)}
          onSave={async (s) => { await saveRateSheet(s, actor); setEditingSheet(null); load(); }} />
      )}
      {editingRate && (
        <RateForm rate={editingRate} sheets={sheets} clients={clients} projects={projects} onClose={() => setEditingRate(null)}
          onSave={async (r) => { await saveProjectRate(r, actor); setEditingRate(null); load(); }} />
      )}
      {editingCost && (
        <CostForm cost={editingCost} clients={clients} projects={projects} onClose={() => setEditingCost(null)}
          onSave={async (c) => { await saveFixedCost(c, actor); setEditingCost(null); load(); }} />
      )}
    </AppLayout>
  );
}

// ================= project types =================

function SheetsGrid({ sheets, onOpen, onEdit, onDelete }) {
  if (sheets.length === 0) return <p className="rt-status">No project types yet.</p>;
  return (
    <div className="rt-sheet-grid">
      {sheets.map((s) => {
        const pk = (s.packages || []).filter((p) => p.name);
        const from = pk[0]?.price?.split("–")[0]?.trim();
        return (
          <article key={s.id} className="rt-sheet-card">
            <div className="rt-sheet-icon"><FileText size={18} /></div>
            <h3>{s.title}</h3>
            <p className="rt-sheet-meta">
              {pk.length} package{pk.length === 1 ? "" : "s"}
              {from ? ` · from ${from}` : ""}
              {s.recommended?.name ? ` · ${s.recommended.name} ${s.recommended.price || ""}` : ""}
            </p>
            <div className="rt-sheet-actions">
              <button className="rt-btn is-primary" onClick={() => onOpen(s)}>Rates</button>
              <button className="rt-icon" title="Edit" onClick={() => onEdit(s)}><Pencil size={14} /></button>
              <button className="rt-icon is-danger" title="Delete" onClick={() => onDelete(s)}><Trash2 size={14} /></button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

// The formatted rate card — the layout the team approved.
function RateCard({ sheet, onClose, onEdit }) {
  const sec = { ...SECTION_DEFAULTS, ...(sheet.sections || {}) };
  const packages = (sheet.packages || []).filter((p) => p.name);
  const services = (sheet.services || []).filter((p) => p.name);
  const monthly = (sheet.monthly || []).filter((p) => p.name);
  const rec = sheet.recommended || {};
  const extra = sheet.extraCosts || [];
  const terms = sheet.paymentTerms || [];

  const blocks = [];
  if (packages.length) blocks.push(["packages", (
    <table className="rc-table"><thead><tr><th>Package</th><th>Description</th><th>Price</th></tr></thead>
      <tbody>{packages.map((p, i) => <tr key={i}><td className="rc-strong">{p.name}</td><td>{p.description}</td><td className="rc-price">{p.price}</td></tr>)}</tbody></table>
  )]);
  if (services.length) blocks.push(["services", (
    <table className="rc-table"><thead><tr><th>Service</th><th>Price</th></tr></thead>
      <tbody>{services.map((p, i) => <tr key={i}><td className="rc-strong">{p.name}</td><td className="rc-price">{p.price}</td></tr>)}</tbody></table>
  )]);
  if (monthly.length) blocks.push(["monthly", (
    <table className="rc-table"><thead><tr><th>Service</th><th>Monthly Price</th></tr></thead>
      <tbody>{monthly.map((p, i) => <tr key={i}><td className="rc-strong">{p.name}</td><td className="rc-price">{p.price}</td></tr>)}</tbody></table>
  )]);
  if (rec.name) blocks.push(["recommended", (
    <div className="rc-rec">
      <div className="rc-rec-top"><Star size={16} /><h4>{rec.name}</h4></div>
      <div className="rc-rec-price">{rec.price}<span>{rec.priceNote}</span></div>
      {rec.includes?.length > 0 && (<><p className="rc-sub">Includes:</p><ul>{rec.includes.map((x, i) => <li key={i}>{x}</li>)}</ul></>)}
      {rec.optionalName && (
        <div className="rc-rec-opt"><b>{rec.optionalName}: {rec.optionalPrice}</b>{rec.optionalNote && <span>{rec.optionalNote}</span>}</div>
      )}
    </div>
  )]);
  if (extra.length) blocks.push(["extraCosts", (<>{sheet.extraCostsIntro && <p>{sheet.extraCostsIntro}</p>}<ul>{extra.map((x, i) => <li key={i}>{x}</li>)}</ul></>)]);
  if (terms.length) blocks.push(["paymentTerms", (<>{sheet.paymentTermsIntro && <p>{sheet.paymentTermsIntro}</p>}<ul>{terms.map((x, i) => <li key={i}>{x}</li>)}</ul></>)]);

  return (
    <div className="rt-overlay rc-print-root" onClick={onClose}>
      <div className="rc-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="rc-tools">
          <button className="rt-btn" onClick={() => window.print()}><Printer size={14} /> Print / PDF</button>
          <button className="rt-btn" onClick={onEdit}><Pencil size={14} /> Edit</button>
          <button className="rt-icon" onClick={onClose} title="Close"><X size={16} /></button>
        </div>
        <div className="rc-doc">
          <p className="rc-brand">CoreForge</p>
          <h2 className="rc-heading">{(sheet.heading || sheet.title || "").toUpperCase()}</h2>
          {sheet.currency && <p className="rc-currency">Currency: {sheet.currency}</p>}
          {blocks.map(([key, body], i) => (
            <section key={key} className="rc-section">
              <h3><span>{i + 1}.</span> {sec[key]}</h3>
              {body}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

// Rows editor for the three price tables.
function RowsEditor({ rows, onChange, withDescription }) {
  const set = (i, k, v) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="rt-rows">
      {rows.map((r, i) => (
        <div key={i} className={`rt-row${withDescription ? " has-desc" : ""}`}>
          <input placeholder="Name" value={r.name || ""} onChange={(e) => set(i, "name", e.target.value)} />
          {withDescription && <input placeholder="Description" value={r.description || ""} onChange={(e) => set(i, "description", e.target.value)} />}
          <input placeholder="R0 – R0" value={r.price || ""} onChange={(e) => set(i, "price", e.target.value)} />
          <button type="button" className="rt-icon is-danger" title="Remove row" onClick={() => onChange(rows.filter((_, j) => j !== i))}><X size={14} /></button>
        </div>
      ))}
      <button type="button" className="rt-link" onClick={() => onChange([...rows, withDescription ? { name: "", description: "", price: "" } : { name: "", price: "" }])}><Plus size={12} /> Add row</button>
    </div>
  );
}

function SheetEditor({ sheet, onClose, onSave }) {
  const [s, setS] = useState(() => {
    const base = emptySheet();
    return { ...base, ...sheet, sections: { ...SECTION_DEFAULTS, ...(sheet.sections || {}) }, recommended: { ...base.recommended, ...(sheet.recommended || {}) } };
  });
  const [includesText, setIncludesText] = useState((s.recommended.includes || []).join("\n"));
  const [extraText, setExtraText] = useState((s.extraCosts || []).join("\n"));
  const [termsText, setTermsText] = useState((s.paymentTerms || []).join("\n"));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const up = (k, v) => setS((x) => ({ ...x, [k]: v }));
  const upSec = (k, v) => setS((x) => ({ ...x, sections: { ...x.sections, [k]: v } }));
  const upRec = (k, v) => setS((x) => ({ ...x, recommended: { ...x.recommended, [k]: v } }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await onSave({
        ...s,
        heading: s.heading || `${s.title} Pricing`,
        order: Number(s.order) || 50,
        recommended: { ...s.recommended, includes: linesToList(includesText) },
        extraCosts: linesToList(extraText),
        paymentTerms: linesToList(termsText),
      });
    } catch (ex) {
      setErr(ex.message || "Could not save.");
      setBusy(false);
    }
  }

  const secTitle = (k, n) => (
    <div className="rt-sec-title"><span>{n}.</span><input value={s.sections[k]} onChange={(e) => upSec(k, e.target.value)} /></div>
  );

  return (
    <div className="rt-overlay" onClick={onClose}>
      <form className="rt-modal is-wide" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="rt-modal-head">
          <h2>{s.id ? `Edit ${s.title}` : "New project type"}</h2>
          <button type="button" className="rt-icon" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="rt-form-grid">
          <label>Project type<input required value={s.title} onChange={(e) => up("title", e.target.value)} placeholder="e.g. Web App Development" /></label>
          <label>Sheet heading<input value={s.heading} onChange={(e) => up("heading", e.target.value)} placeholder="e.g. Web App Development Pricing" /></label>
          <label>Currency<input value={s.currency} onChange={(e) => up("currency", e.target.value)} /></label>
          <label>Order on page<input type="number" value={s.order} onChange={(e) => up("order", e.target.value)} /></label>
        </div>

        {secTitle("packages", 1)}
        <RowsEditor rows={s.packages || []} withDescription onChange={(v) => up("packages", v)} />

        {secTitle("services", 2)}
        <RowsEditor rows={s.services || []} onChange={(v) => up("services", v)} />

        {secTitle("monthly", 3)}
        <RowsEditor rows={s.monthly || []} onChange={(v) => up("monthly", v)} />

        {secTitle("recommended", 4)}
        <div className="rt-form-grid">
          <label>Package name<input value={s.recommended.name} onChange={(e) => upRec("name", e.target.value)} /></label>
          <label>Price<input value={s.recommended.price} onChange={(e) => upRec("price", e.target.value)} /></label>
          <label>Price note<input value={s.recommended.priceNote} onChange={(e) => upRec("priceNote", e.target.value)} /></label>
          <label className="is-full">Includes (one per line)<textarea rows={6} value={includesText} onChange={(e) => setIncludesText(e.target.value)} /></label>
          <label>Optional plan<input value={s.recommended.optionalName} onChange={(e) => upRec("optionalName", e.target.value)} /></label>
          <label>Optional price<input value={s.recommended.optionalPrice} onChange={(e) => upRec("optionalPrice", e.target.value)} /></label>
          <label className="is-full">Optional plan note<input value={s.recommended.optionalNote} onChange={(e) => upRec("optionalNote", e.target.value)} /></label>
        </div>

        {secTitle("extraCosts", 5)}
        <div className="rt-form-grid">
          <label className="is-full">Intro line<input value={s.extraCostsIntro} onChange={(e) => up("extraCostsIntro", e.target.value)} /></label>
          <label className="is-full">Items (one per line)<textarea rows={5} value={extraText} onChange={(e) => setExtraText(e.target.value)} /></label>
        </div>

        {secTitle("paymentTerms", 6)}
        <div className="rt-form-grid">
          <label className="is-full">Intro line<input value={s.paymentTermsIntro} onChange={(e) => up("paymentTermsIntro", e.target.value)} /></label>
          <label className="is-full">Terms (one per line)<textarea rows={4} value={termsText} onChange={(e) => setTermsText(e.target.value)} /></label>
        </div>

        <p className="rt-hint">Empty sections are left off the rate card, and the numbers close up.</p>
        {err && <p className="rt-status is-error">{err}</p>}
        <div className="rt-modal-foot">
          <button type="button" className="rt-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="rt-btn is-primary" disabled={busy}>{busy ? "Saving…" : "Save rate sheet"}</button>
        </div>
      </form>
    </div>
  );
}

// ================= client rates =================

function ClientRates({ rates, sheetName, onEdit, onDelete }) {
  const sorted = [...rates].sort((a, b) => (a.status === b.status ? String(a.client).localeCompare(String(b.client)) : a.status === "active" ? -1 : 1));
  const active = rates.filter((r) => r.status === "active");
  const retainers = active.filter((r) => r.rateType === "retainer").reduce((s, r) => s + (Number(r.rate) || 0), 0);
  return (
    <>
      <div className="rt-stats">
        <Stat label="Active client rates" value={active.length} />
        <Stat label="Monthly retainers" value={money(retainers)} />
        <Stat label="Paused / ended" value={rates.length - active.length} />
      </div>
      {sorted.length === 0 ? <p className="rt-status">No client rates yet. Add the agreed rate for each client project.</p> : (
        <div className="rt-table-wrap">
          <table className="rt-table">
            <thead><tr><th>Client</th><th>Project</th><th>Project type</th><th>Rate type</th><th className="num">Rate</th><th>Start</th><th>Status</th><th>Notes</th><th /></tr></thead>
            <tbody>
              {sorted.map((r) => (
                <tr key={r.id}>
                  <td className="rt-strong">{r.client}</td>
                  <td>{r.project}</td>
                  <td>{sheetName[r.sheetId] || "—"}</td>
                  <td>{label(RATE_TYPES, r.rateType)}</td>
                  <td className="num">{money(r.rate)}{r.rateType === "hourly" ? "/h" : r.rateType === "daily" ? "/day" : r.rateType === "retainer" ? "/mo" : ""}</td>
                  <td>{r.startDate || "—"}</td>
                  <td><span className={`rt-pill st-${r.status}`}>{r.status}</span></td>
                  <td className="rt-notes">{r.notes}</td>
                  <td className="rt-actions">
                    <button className="rt-icon" onClick={() => onEdit(r)} title="Edit"><Pencil size={14} /></button>
                    <button className="rt-icon is-danger" onClick={() => onDelete(r)} title="Delete"><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function RateForm({ rate, sheets, clients, projects, onClose, onSave }) {
  const [r, setR] = useState({ ...rate });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const up = (k, v) => setR((x) => ({ ...x, [k]: v }));
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try { await onSave(r); } catch (ex) { setErr(ex.message || "Could not save."); setBusy(false); }
  }
  return (
    <div className="rt-overlay" onClick={onClose}>
      <form className="rt-modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="rt-modal-head"><h2>{r.id ? "Edit client rate" : "Add client rate"}</h2><button type="button" className="rt-icon" onClick={onClose}><X size={16} /></button></div>
        <div className="rt-form-grid">
          <label>Client<input required list="rt-clients" value={r.client || ""} onChange={(e) => up("client", e.target.value)} /></label>
          <label>Project<input required list="rt-projects" value={r.project || ""} onChange={(e) => up("project", e.target.value)} /></label>
          <label>Project type<select value={r.sheetId || ""} onChange={(e) => up("sheetId", e.target.value)}><option value="">—</option>{sheets.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
          <label>Rate type<select value={r.rateType} onChange={(e) => up("rateType", e.target.value)}>{RATE_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Rate (R)<input type="number" min="0" step="0.01" value={r.rate ?? ""} onChange={(e) => up("rate", e.target.value)} /></label>
          <label>Start date<input type="date" value={r.startDate || ""} onChange={(e) => up("startDate", e.target.value)} /></label>
          <label>Status<select value={r.status} onChange={(e) => up("status", e.target.value)}><option value="active">Active</option><option value="paused">Paused</option><option value="ended">Ended</option></select></label>
          <label className="is-full">Notes<textarea rows={3} value={r.notes || ""} onChange={(e) => up("notes", e.target.value)} placeholder="e.g. includes 2 revision rounds, VAT excluded" /></label>
        </div>
        <datalist id="rt-clients">{clients.map((c) => <option key={c.id} value={c.companyName || c.name} />)}</datalist>
        <datalist id="rt-projects">{projects.map((p) => <option key={p.id} value={p.name} />)}</datalist>
        {err && <p className="rt-status is-error">{err}</p>}
        <div className="rt-modal-foot"><button type="button" className="rt-btn" onClick={onClose}>Cancel</button><button type="submit" className="rt-btn is-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
      </form>
    </div>
  );
}

// ================= fixed costs =================

function FixedCosts({ costs, onEdit, onDelete }) {
  const [filter, setFilter] = useState("all");
  const shown = costs.filter((c) => filter === "all" || c.type === filter)
    .sort((a, b) => String(a.renewalDate || "9999").localeCompare(String(b.renewalDate || "9999")));
  const monthly = costs.reduce((s, c) => s + monthlyOf(c), 0);
  const company = costs.filter((c) => c.billedTo === "company").reduce((s, c) => s + monthlyOf(c), 0);
  const soon = costs.filter((c) => { const d = daysUntil(c.renewalDate); return d !== null && d >= 0 && d <= 30; }).length;

  return (
    <>
      <div className="rt-stats">
        <Stat label="Running cost / month" value={money(monthly)} />
        <Stat label="Per year" value={money(monthly * 12)} />
        <Stat label="Carried by CoreForge / month" value={money(company)} />
        <Stat label="Renewing in 30 days" value={soon} tone={soon ? "warn" : ""} />
      </div>
      <div className="rt-filter">
        <button className={filter === "all" ? "is-active" : ""} onClick={() => setFilter("all")}>All</button>
        {COST_TYPES.map(([k, l]) => <button key={k} className={filter === k ? "is-active" : ""} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      {shown.length === 0 ? <p className="rt-status">No fixed costs here yet. Add domains, hosting, databases and other running costs.</p> : (
        <div className="rt-table-wrap">
          <table className="rt-table">
            <thead><tr><th>Item</th><th>Type</th><th>Provider</th><th className="num">Cost</th><th>Frequency</th><th>Renews</th><th>Client / project</th><th>Paid by</th><th /></tr></thead>
            <tbody>
              {shown.map((c) => {
                const d = daysUntil(c.renewalDate);
                const flag = d === null ? "" : d < 0 ? "is-late" : d <= 30 ? "is-soon" : "";
                const charge = c.billedTo === "client" && c.markupPct ? (Number(c.cost) || 0) * (1 + c.markupPct / 100) : null;
                return (
                  <tr key={c.id}>
                    <td className="rt-strong">{c.item}{c.notes && <small>{c.notes}</small>}</td>
                    <td>{label(COST_TYPES, c.type)}</td>
                    <td>{c.provider || "—"}</td>
                    <td className="num">{money(c.cost)}{charge !== null && <small>charge {money(charge)}</small>}</td>
                    <td>{label(COST_FREQ, c.frequency)}</td>
                    <td className={flag}>{c.renewalDate || "—"}{d !== null && d >= 0 && d <= 30 && <small>in {d} day{d === 1 ? "" : "s"}</small>}{d !== null && d < 0 && <small>overdue</small>}</td>
                    <td>{[c.client, c.project].filter(Boolean).join(" — ") || "—"}</td>
                    <td><span className={`rt-pill bill-${c.billedTo}`}>{c.billedTo === "company" ? "CoreForge" : "Client"}</span></td>
                    <td className="rt-actions">
                      <button className="rt-icon" onClick={() => onEdit(c)} title="Edit"><Pencil size={14} /></button>
                      <button className="rt-icon is-danger" onClick={() => onDelete(c)} title="Delete"><Trash2 size={14} /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function CostForm({ cost, clients, projects, onClose, onSave }) {
  const [c, setC] = useState({ ...cost });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const up = (k, v) => setC((x) => ({ ...x, [k]: v }));
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try { await onSave(c); } catch (ex) { setErr(ex.message || "Could not save."); setBusy(false); }
  }
  return (
    <div className="rt-overlay" onClick={onClose}>
      <form className="rt-modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="rt-modal-head"><h2>{c.id ? "Edit fixed cost" : "Add fixed cost"}</h2><button type="button" className="rt-icon" onClick={onClose}><X size={16} /></button></div>
        <div className="rt-form-grid">
          <label className="is-full">Item<input required value={c.item || ""} onChange={(e) => up("item", e.target.value)} placeholder="e.g. client-site.co.za domain" /></label>
          <label>Type<select value={c.type} onChange={(e) => up("type", e.target.value)}>{COST_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Provider<input value={c.provider || ""} onChange={(e) => up("provider", e.target.value)} placeholder="e.g. Domains.co.za, Vercel, Firebase" /></label>
          <label>Cost (R)<input type="number" min="0" step="0.01" value={c.cost ?? ""} onChange={(e) => up("cost", e.target.value)} /></label>
          <label>Frequency<select value={c.frequency} onChange={(e) => up("frequency", e.target.value)}>{COST_FREQ.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label>Renewal date<input type="date" value={c.renewalDate || ""} onChange={(e) => up("renewalDate", e.target.value)} /></label>
          <label>Paid by<select value={c.billedTo} onChange={(e) => up("billedTo", e.target.value)}><option value="client">Client (passed on)</option><option value="company">CoreForge</option></select></label>
          <label>Client<input list="rt-clients2" value={c.client || ""} onChange={(e) => up("client", e.target.value)} /></label>
          <label>Project<input list="rt-projects2" value={c.project || ""} onChange={(e) => up("project", e.target.value)} /></label>
          {c.billedTo === "client" && <label>Markup %<input type="number" min="0" step="1" value={c.markupPct ?? ""} onChange={(e) => up("markupPct", e.target.value)} placeholder="0" /></label>}
          <label className="is-full">Notes<textarea rows={2} value={c.notes || ""} onChange={(e) => up("notes", e.target.value)} /></label>
        </div>
        <datalist id="rt-clients2">{clients.map((x) => <option key={x.id} value={x.companyName || x.name} />)}</datalist>
        <datalist id="rt-projects2">{projects.map((x) => <option key={x.id} value={x.name} />)}</datalist>
        {err && <p className="rt-status is-error">{err}</p>}
        <div className="rt-modal-foot"><button type="button" className="rt-btn" onClick={onClose}>Cancel</button><button type="submit" className="rt-btn is-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div>
      </form>
    </div>
  );
}

function Stat({ label: l, value, tone }) {
  return (
    <div className={`rt-stat${tone ? " tone-" + tone : ""}`}>
      <span className="rt-stat-label"><i />{l}</span>
      <b>{value}</b>
    </div>
  );
}
