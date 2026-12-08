// src/pages/Assistant.jsx
// Business Assistant — ask anything about CoreForge in plain language.
// Uses Claude through /api/briefing-ai (mode "assistant"), the same key and the
// same R50 monthly cap as the Daily Briefing and Finance AI.
// It only sees what the person's role can open; finance is admins only.

import { useEffect, useRef, useState } from "react";
import { Bot, Send, RefreshCw, Plus, Eye, Sparkles } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { useActor } from "../hooks/useActor";
import { loadAssistantContext, sourcesFor } from "../services/assistantService";
import { aiStatus, monthlySpendZar, askAssistant } from "../services/briefingAiService";
import "./Assistant.css";

const SUGGESTIONS = {
  admin: [
    "Which projects are behind schedule?",
    "How much do clients still owe us, and who is overdue?",
    "What did we decide in the last monthly meeting?",
    "Who has the most open tasks right now?",
    "Which subscriptions renew this month?",
    "Summarise last month in five bullet points.",
  ],
  manager: [
    "Which client contracts end or renew in the next 60 days?",
    "What did we decide in the last monthly meeting?",
    "Summarise the latest announcements.",
    "Which meetings are coming up this week?",
  ],
  developer: [
    "What are my open tasks, most urgent first?",
    "Which projects are behind schedule?",
    "What changed in the last deployments?",
    "What do our docs say about the deployment process?",
  ],
};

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
  return <div className="as-text">{blocks.map((b, i) => (b.list ? <ul key={i}>{b.list.map((li, j) => <li key={j}>{inline(li)}</li>)}</ul> : <p key={i}>{inline(b.p)}</p>))}</div>;
}

const storeKey = (email) => "cf-assistant-" + email;

function Assistant() {
  const actor = useActor();
  const role = actor.role || "developer";
  const [ai, setAi] = useState({ checked: false, enabled: false, capZar: 50, usdToZar: 19 });
  const [spent, setSpent] = useState(null);
  const [context, setContext] = useState("");
  const [loadedAt, setLoadedAt] = useState(null);
  const [loadingCtx, setLoadingCtx] = useState(true);
  const [chat, setChat] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(storeKey(actor.email)) || "[]"); } catch { return []; }
  });
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef(null);

  function fetchContext() {
    return loadAssistantContext(actor)
      .then((c) => { setContext(c); setLoadedAt(new Date()); })
      .catch((e) => { console.error(e); setErr("Could not load CoreForge data."); })
      .finally(() => setLoadingCtx(false));
  }

  useEffect(() => {
    if (actor.email) fetchContext();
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

  useEffect(() => {
    try { sessionStorage.setItem(storeKey(actor.email), JSON.stringify(chat.slice(-30))); } catch { /* storage off */ }
    if (end.current) end.current.scrollIntoView({ block: "end" });
  }, [chat, asking, actor.email]);

  const capReached = spent !== null && spent >= ai.capZar - 0.05;
  const ready = ai.enabled && !!context && !capReached;

  async function ask(text) {
    const question = String(text || q).trim();
    if (!question || asking || !ready) return;
    const next = [...chat, { role: "user", content: question }];
    setChat(next);
    setQ("");
    setAsking(true);
    setErr("");
    try {
      const r = await askAssistant(context, next);
      setChat((c) => [...c, { role: "assistant", content: r.text }]);
      if (typeof r.spentZar === "number") setSpent(r.spentZar);
    } catch (e) {
      setErr(e.message);
      if (typeof e.spentZar === "number") setSpent(e.spentZar);
    } finally {
      setAsking(false);
    }
  }

  function refresh() {
    setLoadingCtx(true);
    fetchContext();
  }

  const sources = sourcesFor(role);
  const firstName = (actor.name || "").split(" ")[0];

  return (
    <AppLayout>
      <div className="page-title">Business Assistant</div>
      <div className="as-head">
        <div>
          <h1 className="as-title">Ask anything about CoreForge{firstName ? `, ${firstName}` : ""}.</h1>
          <p className="as-lead">Projects, tasks, clients, meetings, decisions, docs{role === "admin" ? ", invoices and finance" : ""} — answered from your own data.</p>
        </div>
      </div>

      <div className="as-layout">
        <section className="as-chat-card">
          <div className="as-chat">
            {chat.length === 0 && (
              <div className="as-empty">
                <span className="as-empty-icon"><Bot size={26} strokeWidth={1.6} /></span>
                <div className="as-empty-title">What would you like to know?</div>
                <div className="as-suggest">
                  {(SUGGESTIONS[role] || SUGGESTIONS.developer).map((s) => (
                    <button key={s} className="as-chip" onClick={() => ask(s)} disabled={!ready || asking}>{s}</button>
                  ))}
                </div>
              </div>
            )}
            {chat.map((m, i) => (
              <div key={i} className={"as-msg role-" + m.role}>
                {m.role === "assistant" && <span className="as-avatar"><Sparkles size={14} /></span>}
                <div className="as-bubble">{m.role === "assistant" ? <AiText text={m.content} /> : m.content}</div>
              </div>
            ))}
            {asking && (
              <div className="as-msg role-assistant">
                <span className="as-avatar"><Sparkles size={14} /></span>
                <div className="as-bubble"><span className="as-typing"><i /><i /><i /></span></div>
              </div>
            )}
            {err && <div className="as-error">{err}</div>}
            <div ref={end} />
          </div>

          <div className="as-ask">
            <textarea
              rows={2}
              value={q}
              maxLength={1800}
              disabled={!ready || asking}
              placeholder={
                !ai.checked ? "Checking AI…"
                  : !ai.enabled ? (ai.reason === "not-configured" ? "AI isn't set up yet (add the Anthropic key in Vercel)." : "The assistant runs on the live site, not in local development.")
                    : capReached ? "This month's AI budget (R50) is used up. It resets on the 1st."
                      : loadingCtx ? "Loading CoreForge data…"
                        : "Ask about projects, clients, tasks, meetings…"
              }
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } }}
            />
            <button onClick={() => ask()} disabled={!ready || asking || !q.trim()} aria-label="Ask"><Send size={16} /></button>
          </div>
          <div className="as-foot">Answers come only from CoreForge data you're allowed to see. AI can make mistakes — check anything important.</div>
        </section>

        <aside className="as-side">
          <div className="as-panel">
            <div className="as-panel-title"><Eye size={14} /> What I can see</div>
            <div className="as-sources">
              {sources.map((s) => <span key={s} className="as-source">{s}</span>)}
            </div>
            <div className="as-panel-meta">
              {loadingCtx ? "Loading data…" : loadedAt ? `Data loaded ${loadedAt.toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" })}` : ""}
            </div>
            <button className="as-btn" onClick={refresh} disabled={loadingCtx}><RefreshCw size={13} /> Refresh data</button>
          </div>

          <div className="as-panel">
            <div className="as-panel-title">AI budget this month</div>
            <div className="as-meter"><i style={{ width: Math.min(100, ((spent || 0) / ai.capZar) * 100) + "%" }} className={capReached ? "is-out" : ""} /></div>
            <div className="as-panel-meta">R{(spent || 0).toFixed(2)} of R{ai.capZar} · shared by the whole team</div>
          </div>

          <button className="as-btn wide" onClick={() => { setChat([]); setErr(""); }} disabled={!chat.length || asking}><Plus size={14} /> New chat</button>
        </aside>
      </div>
    </AppLayout>
  );
}

export default Assistant;
