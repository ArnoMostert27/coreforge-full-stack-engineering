// src/pages/MonthlyReview.jsx
// One-click pack for the first-Friday monthly review:
//   ideas to discuss, overdue work, decisions, meetings & minutes approval,
//   announcements and (admins) the month's finance summary.
// "Draft summary with AI" writes a short review using the same R50 cap.

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Printer, Sparkles } from "lucide-react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import AppLayout from "../components/AppLayout";
import { taskAssigneeIds, taskAssigneeNames } from "../utils/taskPeople";
import { useActor } from "../hooks/useActor";
import { cached } from "../utils/readCache";
import { listTasks } from "../services/taskService";
import { listIdeas, nextReviewDate } from "../services/ideaService";
import { listDecisions } from "../services/decisionService";
import { listMeetings } from "../services/meetingService";
import { listAnnouncements } from "../services/announcementService";
import { listInvoices } from "../services/invoiceService";
import { listPayments } from "../services/paymentService";
import { listClients } from "../services/clientService";
import { listUsers } from "../services/userService";
import { askAssistant, aiStatus } from "../services/briefingAiService";
import { toDate, toDisplay } from "../utils/dates";
import { amountPaidForInvoice, outstanding } from "../utils/payment";
import "./MonthlyReview.css";

const rand = (n) => {
  const v = Number(n) || 0;
  const [i, d] = Math.abs(v).toFixed(2).split(".");
  return (v < 0 ? "−" : "") + "R" + i.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + "." + d;
};
const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const labelOf = (k) => { const [y, m] = k.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("en-ZA", { month: "long", year: "numeric" }); };
const shift = (k, n) => { const [y, m] = k.split("-").map(Number); return keyOf(new Date(y, m - 1 + n, 1)); };
const inMonth = (v, k) => { const d = toDate(v); return !!d && keyOf(d) === k; };

const allDocs = (name) => getDocs(collection(db, name)).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })));

// Turn **bold** from the AI into real bold text.
function boldify(text) {
  return String(text || "").split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>
  );
}

function MonthlyReview() {
  const actor = useActor();
  const isAdmin = actor.role === "admin";
  const [month, setMonth] = useState(() => shift(keyOf(new Date()), -1));
  const [raw, setRaw] = useState(null);
  const [error, setError] = useState("");
  const [ai, setAi] = useState({ enabled: false, text: "", busy: false, error: "" });

  useEffect(() => {
    const fin = (p) => (isAdmin ? p.catch(() => []) : Promise.resolve([]));
    Promise.all([
      cached("tasks", listTasks), cached("ideas", listIdeas), cached("decisions", listDecisions).catch(() => []),
      cached("meetings", listMeetings).catch(() => []), cached("announcements", listAnnouncements).catch(() => []),
      cached("minutes-all", () => allDocs("meetingMinutes")).catch(() => []), cached("users", listUsers),
      fin(cached("invoices", listInvoices)), fin(cached("payments", listPayments)), fin(cached("clients", listClients)),
      fin(cached("fin-tx", () => allDocs("finTransactions"))),
    ])
      .then(([tasks, ideas, decisions, meetings, announcements, minutes, users, invoices, payments, clients, finTx]) =>
        setRaw({ tasks, ideas, decisions, meetings, announcements, minutes, users, invoices, payments, clients, finTx }))
      .catch((err) => { console.error(err); setError("Could not load the review pack."); });
    aiStatus().then((s) => setAi((a) => ({ ...a, enabled: !!s.enabled })));
  }, [isAdmin]);

  const pack = useMemo(() => {
    if (!raw) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const userName = {};
    raw.users.forEach((u) => { userName[u.id] = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.displayName || u.email; });
    const overdue = raw.tasks
      .filter((t) => t.status !== "done" && toDate(t.dueDate) && toDate(t.dueDate) < today)
      .map((t) => ({ id: t.id, title: t.title, who: taskAssigneeIds(t).map((id, i) => taskAssigneeNames(t)[i] || userName[id]).filter(Boolean).join(", ") || "Unassigned", due: toDate(t.dueDate) }))
      .sort((a, b) => a.due - b.due);
    const decisions = raw.decisions.filter((d) => inMonth(d.date || d.createdAt, month));
    const meetings = raw.meetings.filter((m) => inMonth(m.date, month)).sort((a, b) => toDate(a.date) - toDate(b.date)).map((m) => {
      const mins = raw.minutes.filter((x) => x.meetingId === m.id);
      return { ...m, minutesCount: mins.length, approved: mins.filter((x) => x.approvalStatus === "approved").length, actions: mins.map((x) => x.actionItems).filter(Boolean).join("\n") };
    });
    const announcements = raw.announcements.filter((a) => inMonth(a.publishDate || a.createdAt, month));
    let finance = null;
    if (isAdmin) {
      let moneyIn = 0;
      let moneyOut = 0;
      raw.finTx.filter((t) => t.monthKey === month && t.type !== "transfer").forEach((t) => {
        const kind = t.reversalOf ? (t.type === "in" ? "out" : "in") : t.type;
        const amt = (t.reversalOf ? -1 : 1) * Number(t.amount || 0);
        if (kind === "in") moneyIn += amt; else moneyOut += amt;
      });
      raw.payments.filter((p) => inMonth(p.paymentDate, month)).forEach((p) => { moneyIn += Number(p.amount || 0); });
      const clientName = Object.fromEntries(raw.clients.map((c) => [c.id, c.companyName]));
      const open = raw.invoices
        .filter((i) => !["paid", "cancelled", "draft"].includes(i.status))
        .map((i) => ({ number: i.invoiceNumber, client: clientName[i.clientId], owing: outstanding(i.total, amountPaidForInvoice(raw.payments, i.id)), due: toDate(i.dueDate) }))
        .filter((i) => i.owing > 0);
      finance = { moneyIn, moneyOut, net: moneyIn - moneyOut, owing: open.reduce((s, i) => s + i.owing, 0), overdue: open.filter((i) => i.due && i.due < today) };
    }
    return { overdue, decisions, meetings, announcements, ideas: raw.ideas, finance, reviewDate: nextReviewDate() };
  }, [raw, month, isAdmin]);

  async function draft() {
    if (!pack) return;
    setAi((a) => ({ ...a, busy: true, error: "" }));
    const context = JSON.stringify({
      reviewOf: labelOf(month),
      ideasToDiscuss: pack.ideas.map((i) => ({ title: i.title, type: i.category, by: i.authorName, proposal: String(i.proposal || "").slice(0, 200) })),
      overdueWork: pack.overdue.map((t) => ({ task: t.title, owner: t.who, due: toDisplay(t.due) })),
      decisionsThisMonth: pack.decisions.map((d) => ({ title: d.title, owner: d.owner, status: d.status, description: String(d.description || "").slice(0, 200) })),
      meetingsThisMonth: pack.meetings.map((m) => ({ title: m.title, date: toDisplay(m.date), minutes: m.minutesCount, approved: m.approved, actionItems: m.actions.slice(0, 400) })),
      announcements: pack.announcements.map((a) => a.title),
      finance: pack.finance ? { moneyIn: Math.round(pack.finance.moneyIn), moneyOut: Math.round(pack.finance.moneyOut), net: Math.round(pack.finance.net), stillOwedByClients: Math.round(pack.finance.owing), overdueInvoices: pack.finance.overdue.length } : "not visible for this role",
    });
    try {
      const r = await askAssistant(context, [{ role: "user", content: `Write the CoreForge monthly review for ${labelOf(month)}: a 3-sentence overview, then short bullet sections "Wins", "Concerns", "Decisions", "Ideas to discuss" and "Actions for next month" (owner + what). Under 250 words.` }]);
      setAi((a) => ({ ...a, busy: false, text: r.text }));
    } catch (err) {
      setAi((a) => ({ ...a, busy: false, error: err.message }));
    }
  }

  return (
    <AppLayout>
      <div className="page-title">Monthly review</div>
      <div className="mr-head">
        <div>
          <h1 className="mr-title">{labelOf(month)} review</h1>
          <p className="mr-lead">Pack for the first-Friday meeting{pack ? ` · next review ${toDisplay(pack.reviewDate)}` : ""}.</p>
        </div>
        <div className="mr-actions">
          <div className="mr-month">
            <button onClick={() => setMonth((m) => shift(m, -1))} aria-label="Previous month"><ChevronLeft size={16} /></button>
            <span>{labelOf(month)}</span>
            <button onClick={() => setMonth((m) => shift(m, 1))} disabled={month >= keyOf(new Date())} aria-label="Next month"><ChevronRight size={16} /></button>
          </div>
          <button className="mr-btn" onClick={() => window.print()}><Printer size={14} /> Print / PDF</button>
          <button className="mr-btn primary" onClick={draft} disabled={!ai.enabled || ai.busy || !pack}><Sparkles size={14} /> {ai.busy ? "Drafting…" : "Draft summary with AI"}</button>
        </div>
      </div>

      {error && <div className="mr-status is-error">{error}</div>}
      {!pack && !error && <div className="mr-status">Building the pack…</div>}

      {(ai.text || ai.error) && (
        <section className="mr-card mr-ai">
          <div className="mr-card-title"><Sparkles size={14} /> AI draft — edit before sharing</div>
          {ai.error ? <div className="mr-status is-error">{ai.error}</div> : <div className="mr-ai-text">{boldify(ai.text)}</div>}
        </section>
      )}

      {pack && (
        <div className="mr-grid">
          <section className="mr-card">
            <div className="mr-card-title">Ideas to discuss <span className="mr-count">{pack.ideas.length}</span></div>
            {pack.ideas.length === 0 ? <div className="mr-empty">No ideas logged.</div> : pack.ideas.map((i) => (
              <div className="mr-row" key={i.id}><span className="mr-row-main"><b>{i.title}</b><span>{i.category} · by {i.authorName}</span></span></div>
            ))}
            <Link className="mr-link" to="/improvements">Improvements & Innovation →</Link>
          </section>

          <section className="mr-card">
            <div className="mr-card-title">Overdue work <span className={"mr-count" + (pack.overdue.length ? " bad" : "")}>{pack.overdue.length}</span></div>
            {pack.overdue.length === 0 ? <div className="mr-empty">Nothing overdue. </div> : pack.overdue.slice(0, 12).map((t) => (
              <Link className="mr-row" to={"/tasks?comms=" + t.id} key={t.id}><span className="mr-row-main"><b>{t.title}</b><span>{t.who} · due {toDisplay(t.due)}</span></span></Link>
            ))}
          </section>

          <section className="mr-card">
            <div className="mr-card-title">Decisions made <span className="mr-count">{pack.decisions.length}</span></div>
            {pack.decisions.length === 0 ? <div className="mr-empty">No decisions logged this month.</div> : pack.decisions.map((d) => (
              <div className="mr-row" key={d.id}><span className="mr-row-main"><b>{d.title}</b><span>{[d.owner, d.status].filter(Boolean).join(" · ")}</span></span></div>
            ))}
          </section>

          <section className="mr-card">
            <div className="mr-card-title">Meetings held <span className="mr-count">{pack.meetings.length}</span></div>
            {pack.meetings.length === 0 ? <div className="mr-empty">No meetings this month.</div> : pack.meetings.map((m) => (
              <Link className="mr-row" to={"/meetings?minutes=" + m.id} key={m.id}>
                <span className="mr-row-main"><b>{m.title}</b><span>{toDisplay(m.date)} · {m.minutesCount} minutes</span></span>
                <span className={"mr-pill" + (m.minutesCount && m.approved === m.minutesCount ? " ok" : " warn")}>{m.minutesCount ? `${m.approved}/${m.minutesCount} approved` : "No minutes"}</span>
              </Link>
            ))}
          </section>

          <section className="mr-card">
            <div className="mr-card-title">Announcements <span className="mr-count">{pack.announcements.length}</span></div>
            {pack.announcements.length === 0 ? <div className="mr-empty">None this month.</div> : pack.announcements.map((a) => (
              <div className="mr-row" key={a.id}><span className="mr-row-main"><b>{a.title}</b><span>{(a.ackEmails || []).length} acknowledged</span></span></div>
            ))}
          </section>

          {pack.finance && (
            <section className="mr-card">
              <div className="mr-card-title">Finance · {labelOf(month)}</div>
              <div className="mr-fin">
                <div><span>Money in</span><b className="in">{rand(pack.finance.moneyIn)}</b></div>
                <div><span>Money out</span><b className="out">{rand(pack.finance.moneyOut)}</b></div>
                <div><span>Net</span><b>{rand(pack.finance.net)}</b></div>
                <div><span>Owed by clients now</span><b>{rand(pack.finance.owing)}</b></div>
              </div>
              {pack.finance.overdue.length > 0 && <div className="mr-empty bad">{pack.finance.overdue.length} overdue invoice{pack.finance.overdue.length === 1 ? "" : "s"}.</div>}
              <Link className="mr-link" to="/finance/reports/pnl">Finance reports →</Link>
            </section>
          )}
        </div>
      )}
    </AppLayout>
  );
}

export default MonthlyReview;
