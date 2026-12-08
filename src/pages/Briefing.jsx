// src/pages/Briefing.jsx
// Daily Briefing — what each person sees after login.
// The briefing itself is plain CoreForge data (always works, no cost).
// The AI summary and "Ask about your briefing" chat use Claude through
// /api/briefing-ai, capped at R50 a month.

import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Sparkles, Send, RefreshCw, AlertTriangle, CalendarClock, ListChecks, MessageSquareText, Receipt, Lightbulb, CheckCircle2, Wallet } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { useActor } from "../hooks/useActor";
import { loadBriefing, buildAiContext } from "../services/briefingService";
import { aiStatus, monthlySpendZar, askSummary, askQuestion, cachedSummary, saveSummary } from "../services/briefingAiService";
import { formatMoney } from "../utils/money";
import "./Briefing.css";

const SUGGESTIONS = [
  "What should I focus on first today?",
  "Give me more detail on my overdue tasks",
  "Explain the blockers on my work",
  "Summarise what's waiting for my approval",
];

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function shortDate(d) {
  return d ? d.toLocaleDateString(undefined, { day: "2-digit", month: "short" }) : "";
}

function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 60) return m + "m ago";
  const h = Math.round(m / 60);
  if (h < 24) return h + "h ago";
  return Math.round(h / 24) + "d ago";
}

// Minimal renderer for AI text: paragraphs, "- " bullets, **bold**.
function AiText({ text }) {
  const blocks = [];
  let list = null;
  String(text || "").split(/\n/).forEach((line) => {
    const l = line.trim();
    if (/^[-•]\s+/.test(l)) {
      if (!list) { list = []; blocks.push({ list }); }
      list.push(l.replace(/^[-•]\s+/, ""));
    } else {
      list = null;
      if (l) blocks.push({ p: l });
    }
  });
  const inline = (s) => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>));
  return (
    <div className="br-ai-text">
      {blocks.map((b, i) => (b.list ? <ul key={i}>{b.list.map((li, j) => <li key={j}>{inline(li)}</li>)}</ul> : <p key={i}>{inline(b.p)}</p>))}
    </div>
  );
}

function Briefing() {
  const actor = useActor();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [ai, setAi] = useState({ enabled: false, checked: false, capZar: 50, usdToZar: 19 });
  const [spent, setSpent] = useState(null);
  const [summary, setSummary] = useState("");
  const [summaryState, setSummaryState] = useState("idle"); // idle | loading | error
  const [summaryError, setSummaryError] = useState("");

  const [chat, setChat] = useState([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [chatError, setChatError] = useState("");
  const chatEnd = useRef(null);
  const contextRef = useRef("");

  function fetchBriefing() {
    return loadBriefing(actor)
      .then((b) => {
        contextRef.current = buildAiContext(b);
        setData(b);
        setError("");
      })
      .catch((err) => {
        console.error(err);
        setError("Could not load your briefing.");
      })
      .finally(() => setLoading(false));
  }

  function load() {
    setLoading(true);
    fetchBriefing();
  }

  useEffect(() => {
    if (actor.email) fetchBriefing();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor.email, actor.role]);

  useEffect(() => {
    let alive = true;
    aiStatus().then((s) => {
      if (!alive) return;
      setAi({ ...s, checked: true, capZar: s.capZar || 50, usdToZar: s.usdToZar || 19 });
      if (s.enabled) monthlySpendZar(s.usdToZar || 19).then((z) => alive && setSpent(z));
    });
    return () => { alive = false; };
  }, []);

  // Morning summary: reuse today's cached one when the briefing hasn't changed.
  async function generateSummary(force = false) {
    const ctx = contextRef.current;
    if (!ctx) return;
    if (!force) {
      const cached = cachedSummary(actor.email, ctx);
      if (cached) { setSummary(cached); return; }
    }
    setSummaryState("loading");
    setSummaryError("");
    try {
      const r = await askSummary(ctx);
      setSummary(r.text);
      saveSummary(actor.email, ctx, r.text);
      if (typeof r.spentZar === "number") setSpent(r.spentZar);
      setSummaryState("idle");
    } catch (err) {
      setSummaryError(err.message);
      if (typeof err.spentZar === "number") setSpent(err.spentZar);
      setSummaryState("error");
    }
  }

  useEffect(() => {
    if (ai.enabled && data) generateSummary(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ai.enabled, data]);

  useEffect(() => {
    if (chatEnd.current) chatEnd.current.scrollIntoView({ block: "end" });
  }, [chat.length, asking]);

  async function ask(text) {
    const q = String(text || question).trim();
    if (!q || asking) return;
    const next = [...chat, { role: "user", content: q }];
    setChat(next);
    setQuestion("");
    setAsking(true);
    setChatError("");
    try {
      const r = await askQuestion(contextRef.current, next);
      setChat((c) => [...c, { role: "assistant", content: r.text }]);
      if (typeof r.spentZar === "number") setSpent(r.spentZar);
    } catch (err) {
      setChatError(err.message);
      if (typeof err.spentZar === "number") setSpent(err.spentZar);
    } finally {
      setAsking(false);
    }
  }

  const firstName = (actor.name || "").split(" ")[0];
  const c = data?.counts || {};
  const capReached = spent !== null && spent >= ai.capZar - 0.05;

  return (
    <AppLayout>
      <div className="br-head">
        <div>
          <div className="page-title">Daily Briefing</div>
          <h1 className="br-hello">{greeting()}{firstName ? ", " + firstName : ""}.</h1>
          <div className="br-date">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
        </div>
        <button className="br-refresh" onClick={load} disabled={loading} title="Reload briefing"><RefreshCw size={14} strokeWidth={2} /> Refresh</button>
      </div>

      {loading && !data && <div className="br-status">Preparing your briefing…</div>}
      {error && <div className="br-status br-error">{error}</div>}

      {data && (
        <div className="br-layout">
          <div className="br-main">
            <div className="br-headline">{data.headline}</div>

            {ai.enabled && (
              <div className="br-summary">
                <div className="br-summary-top">
                  <span className="br-ai-badge"><Sparkles size={13} strokeWidth={2} /> AI summary</span>
                  <button className="br-link" onClick={() => generateSummary(true)} disabled={summaryState === "loading" || capReached}>Regenerate</button>
                </div>
                {summaryState === "loading" && <div className="br-typing"><span /><span /><span /></div>}
                {summaryState === "error" && <div className="br-ai-error">{summaryError}</div>}
                {summaryState !== "loading" && summary && <AiText text={summary} />}
              </div>
            )}

            <div className="br-stats">
              <Stat label="Overdue" value={c.overdue} tone={c.overdue ? "bad" : ""} />
              <Stat label="Due today" value={c.dueToday} tone={c.dueToday ? "warn" : ""} />
              <Stat label="On schedule" value={c.schedule} />
              <Stat label="Approvals" value={c.approvals} tone={c.approvals ? "warn" : ""} />
              <Stat label="Blockers" value={c.blockers} tone={c.blockers ? "bad" : ""} />
              {data.canSeeFinance && <Stat label="Overdue invoices" value={c.invoices} tone={c.invoices ? "bad" : ""} />}
            </div>

            <div className="br-grid">
              <Card icon={ListChecks} title="My tasks" link="/tasks" empty={!c.overdue && !c.dueToday && !c.upcoming} emptyText="No dated tasks this week.">
                {data.tasks.overdue.map((t) => <TaskRow key={t.id} t={t} tag={`Overdue · ${shortDate(t.due)}`} tone="bad" />)}
                {data.tasks.dueToday.map((t) => <TaskRow key={t.id} t={t} tag="Today" tone="warn" />)}
                {data.tasks.upcoming.map((t) => <TaskRow key={t.id} t={t} tag={shortDate(t.due)} />)}
                {data.tasks.undated.length > 0 && <div className="br-more">+ {data.tasks.undated.length} open {data.tasks.undated.length === 1 ? "task" : "tasks"} without a due date</div>}
              </Card>

              <Card icon={CalendarClock} title="Today's schedule" link="/calendar" empty={!data.schedule.length} emptyText="Nothing scheduled today.">
                {data.schedule.map((s, i) => (
                  <Link className="br-row" to={s.link} key={i}>
                    <span className="br-time">{s.time || "All day"}</span>
                    <span className="br-row-main"><span className="br-row-title">{s.title}</span>{s.detail && <span className="br-row-sub">{s.detail}</span>}</span>
                    <span className="br-tag">{s.kind}</span>
                  </Link>
                ))}
              </Card>

              <Card icon={CheckCircle2} title="Waiting for your approval" link="/calendar" empty={!data.approvals.length} emptyText="No calendar requests waiting on you.">
                {data.approvals.map((a) => (
                  <Link className="br-row" to={"/calendar?entry=" + a.id} key={a.id}>
                    <span className="br-row-main"><span className="br-row-title">{a.title}</span><span className="br-row-sub">from {a.from} · {shortDate(a.date)}{a.time ? " " + a.time : ""}</span></span>
                    <span className="br-tag tone-warn">Respond</span>
                  </Link>
                ))}
              </Card>

              <Card icon={MessageSquareText} title="Blockers & task comms" link="/tasks" empty={!data.blockers.length && !data.recentComms.length} emptyText="No blockers or new comms on your tasks.">
                {data.blockers.map((x) => (
                  <Link className="br-row" to={"/tasks?comms=" + x.taskId} key={"b" + x.taskId}>
                    <AlertTriangle size={14} className="br-ico-bad" />
                    <span className="br-row-main"><span className="br-row-title">{x.task}</span><span className="br-row-sub">{x.message}</span></span>
                    <span className="br-tag tone-bad">Blocked</span>
                  </Link>
                ))}
                {data.recentComms.map((x, i) => (
                  <Link className="br-row" to={"/tasks?comms=" + x.taskId} key={"c" + i}>
                    <span className="br-row-main"><span className="br-row-title">{x.task}</span><span className="br-row-sub">{x.by}: {x.message}</span></span>
                    <span className="br-tag">{ago(x.at)}</span>
                  </Link>
                ))}
              </Card>

              {data.canSeeFinance && (
                <Card icon={Receipt} title="Overdue invoices" link="/finance/money/invoices" empty={!data.overdueInvoices.length} emptyText="No overdue invoices.">
                  {data.overdueInvoices.map((i) => (
                    <Link className="br-row" to="/finance/money/invoices" key={i.id}>
                      <span className="br-row-main"><span className="br-row-title">{i.number}{i.client ? " · " + i.client : ""}</span><span className="br-row-sub">{i.daysOverdue} {i.daysOverdue === 1 ? "day" : "days"} overdue</span></span>
                      <span className="br-amount">{formatMoney(i.outstanding, i.currency)}</span>
                    </Link>
                  ))}
                </Card>
              )}

              {data.canSeeFinance && (
                <Card icon={Wallet} title="Payments due · next 7 days" link="/finance/planning/upcoming" empty={!data.paymentsDue.length} emptyText="No subscriptions or retainers due this week.">
                  {data.paymentsDue.map((p) => (
                    <Link className="br-row" to="/finance/planning/upcoming" key={p.kind + p.id}>
                      <span className="br-row-main"><span className="br-row-title">{p.name}</span><span className="br-row-sub">{p.kind === "out" ? "We pay" : "We receive"} · {p.overdue ? "overdue" : shortDate(p.due)}</span></span>
                      <span className={"br-amount" + (p.kind === "in" ? " is-in" : "")}>{formatMoney(p.amount)}</span>
                    </Link>
                  ))}
                </Card>
              )}

              <Card icon={Lightbulb} title={"Ideas for the review · " + shortDate(data.ideas.review)} link="/improvements" empty={!data.ideas.items.length} emptyText="No ideas logged for the next review yet.">
                {data.ideas.items.slice(0, 6).map((x, i) => (
                  <Link className="br-row" to="/improvements" key={i}>
                    <span className="br-row-main"><span className="br-row-title">{x.title}</span><span className="br-row-sub">by {x.by}</span></span>
                    <span className="br-tag">{x.category}</span>
                  </Link>
                ))}
              </Card>
            </div>
          </div>

          <aside className="br-ai">
            <div className="br-ai-head">
              <span className="br-ai-title"><Sparkles size={15} strokeWidth={2} /> Ask about your briefing</span>
              {ai.enabled && spent !== null && (
                <span className={"br-budget" + (capReached ? " is-out" : "")} title="AI spend this month (all users)">R{spent.toFixed(2)} / R{ai.capZar}</span>
              )}
            </div>

            {!ai.checked && <div className="br-ai-note">Checking AI…</div>}
            {ai.checked && !ai.enabled && (
              <div className="br-ai-note">
                {ai.reason === "not-configured"
                  ? "The AI assistant isn't set up yet. An admin needs to add the Anthropic key in Vercel."
                  : "The AI assistant runs on the live site. It isn't available in local development."}
              </div>
            )}

            {ai.enabled && (
              <>
                <div className="br-chat">
                  {chat.length === 0 && (
                    <div className="br-suggest">
                      <div className="br-suggest-label">Try asking</div>
                      {SUGGESTIONS.map((s) => (
                        <button key={s} className="br-chip" onClick={() => ask(s)} disabled={asking || capReached}>{s}</button>
                      ))}
                    </div>
                  )}
                  {chat.map((m, i) => (
                    <div key={i} className={"br-msg role-" + m.role}>
                      {m.role === "assistant" ? <AiText text={m.content} /> : m.content}
                    </div>
                  ))}
                  {asking && <div className="br-msg role-assistant"><div className="br-typing"><span /><span /><span /></div></div>}
                  {chatError && <div className="br-ai-error">{chatError}</div>}
                  <div ref={chatEnd} />
                </div>
                <div className="br-ask">
                  <textarea
                    rows={2}
                    value={question}
                    placeholder={capReached ? "Monthly AI budget reached" : "Ask for more detail on anything in your briefing…"}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } }}
                    disabled={asking || capReached}
                    maxLength={1500}
                  />
                  <button onClick={() => ask()} disabled={asking || capReached || !question.trim()} title="Ask"><Send size={15} strokeWidth={2} /></button>
                </div>
                <div className="br-ai-foot">Answers use only your briefing data. AI can make mistakes — check anything important.</div>
              </>
            )}
          </aside>
        </div>
      )}
    </AppLayout>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div className={"br-stat" + (tone ? " tone-" + tone : "")}>
      <span className="br-stat-value">{value || 0}</span>
      <span className="br-stat-label">{label}</span>
    </div>
  );
}

function Card({ icon: Icon, title, link, empty, emptyText, children }) {
  return (
    <section className="br-card">
      <div className="br-card-head">
        <span className="br-card-title"><Icon size={15} strokeWidth={2} /> {title}</span>
        <Link className="br-link" to={link}>Open →</Link>
      </div>
      <div className="br-card-body">{empty ? <div className="br-empty">{emptyText}</div> : children}</div>
    </section>
  );
}

function TaskRow({ t, tag, tone }) {
  return (
    <Link className="br-row" to={"/tasks?comms=" + t.id}>
      <span className={"br-prio prio-" + t.priority} title={t.priority + " priority"} />
      <span className="br-row-main"><span className="br-row-title">{t.title}</span><span className="br-row-sub">{[t.project, t.status].filter(Boolean).join(" · ")}</span></span>
      <span className={"br-tag" + (tone ? " tone-" + tone : "")}>{tag}</span>
    </Link>
  );
}

export default Briefing;
