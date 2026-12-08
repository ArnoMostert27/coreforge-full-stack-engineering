// src/components/AiPanel.jsx
// Slide-out "Ask AI" panel available on every CoreForge page (opened from the top bar).
// It is the Business Assistant: company-wide, role-aware, same R50 cap.
//
// Read-quota friendly: CoreForge data is loaded only when the panel opens, then
// cached for 10 minutes and shared across pages. Chat history is shared with the
// full Business Assistant page for this browser tab.

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles, Send, X, Maximize2, RefreshCw } from "lucide-react";
import { useActor } from "../hooks/useActor";
import { loadAssistantContext } from "../services/assistantService";
import { aiStatus, monthlySpendZar, askAssistant } from "../services/briefingAiService";
import "./AiPanel.css";

const CACHE_MS = 10 * 60 * 1000;
let cache = { key: "", at: 0, text: "" };

async function getContext(actor, force) {
  const key = actor.email + "|" + actor.role;
  if (!force && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.text;
  const text = await loadAssistantContext(actor);
  cache = { key, at: Date.now(), text };
  return text;
}

const SUGGESTIONS = {
  admin: ["What needs my attention today?", "Which projects are behind schedule?", "Who owes us money?", "Summarise this week's meetings."],
  manager: ["What needs my attention today?", "Which contracts renew soon?", "Summarise the latest announcements."],
  developer: ["What are my open tasks, most urgent first?", "Which projects are behind schedule?", "What changed in the last deployments?"],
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
  return <div className="aip-text">{blocks.map((b, i) => (b.list ? <ul key={i}>{b.list.map((li, j) => <li key={j}>{inline(li)}</li>)}</ul> : <p key={i}>{inline(b.p)}</p>))}</div>;
}

const storeKey = (email) => "cf-assistant-" + email;

function AiPanel({ onClose }) {
  const actor = useActor();
  const role = actor.role || "developer";
  const [ai, setAi] = useState({ checked: false, enabled: false, capZar: 50, usdToZar: 19 });
  const [spent, setSpent] = useState(null);
  const [context, setContext] = useState("");
  const [loadingCtx, setLoadingCtx] = useState(true);
  const [chat, setChat] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(storeKey(actor.email)) || "[]"); } catch { return []; }
  });
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef(null);

  function load(force) {
    return getContext(actor, force)
      .then(setContext)
      .catch((e) => {
        console.error(e);
        setErr(e?.code === "resource-exhausted" ? "Firebase's free daily read limit is used up. It resets around 10:00 (SA time)." : "Could not load CoreForge data.");
      })
      .finally(() => setLoadingCtx(false));
  }

  useEffect(() => {
    let alive = true;
    aiStatus().then((s) => {
      if (!alive) return;
      setAi({ ...s, checked: true, capZar: s.capZar || 50, usdToZar: s.usdToZar || 19 });
      if (s.enabled) {
        monthlySpendZar(s.usdToZar || 19).then((z) => alive && setSpent(z));
        load(false);
      } else {
        setLoadingCtx(false);
      }
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try { sessionStorage.setItem(storeKey(actor.email), JSON.stringify(chat.slice(-30))); } catch { /* storage off */ }
    if (end.current) end.current.scrollIntoView({ block: "end" });
  }, [chat, asking, actor.email]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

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

  const placeholder = !ai.checked ? "Checking AI…"
    : !ai.enabled ? (ai.reason === "not-configured" ? "AI isn't set up yet (add the Anthropic key in Vercel)." : "AI runs on the live site, not in local development.")
      : capReached ? "This month's AI budget (R50) is used up."
        : loadingCtx ? "Loading CoreForge data…"
          : "Ask anything about CoreForge…";

  return (
    <aside className="aip" role="dialog" aria-label="Ask AI">
      <div className="aip-head">
        <span className="aip-title"><Sparkles size={15} /> Ask AI</span>
        <span className="aip-head-actions">
          {ai.enabled && <span className={"aip-budget" + (capReached ? " is-out" : "")}>R{(spent || 0).toFixed(2)} / R{ai.capZar}</span>}
          <button className="aip-icon" onClick={() => { setLoadingCtx(true); load(true); }} title="Refresh data" disabled={loadingCtx || !ai.enabled}><RefreshCw size={14} /></button>
          <Link className="aip-icon" to="/assistant" title="Open full Business Assistant" onClick={onClose}><Maximize2 size={14} /></Link>
          <button className="aip-icon" onClick={onClose} title="Close" aria-label="Close"><X size={16} /></button>
        </span>
      </div>

      <div className="aip-chat">
        {chat.length === 0 && (
          <div className="aip-suggest">
            <div className="aip-label">Try asking</div>
            {(SUGGESTIONS[role] || SUGGESTIONS.developer).map((s) => (
              <button key={s} className="aip-chip" onClick={() => ask(s)} disabled={!ready || asking}>{s}</button>
            ))}
          </div>
        )}
        {chat.map((m, i) => (
          <div key={i} className={"aip-msg role-" + m.role}>{m.role === "assistant" ? <AiText text={m.content} /> : m.content}</div>
        ))}
        {asking && <div className="aip-msg role-assistant"><span className="aip-typing"><i /><i /><i /></span></div>}
        {err && <div className="aip-error">{err}</div>}
        <div ref={end} />
      </div>

      <div className="aip-ask">
        <textarea
          rows={2}
          value={q}
          maxLength={1800}
          disabled={!ready || asking}
          placeholder={placeholder}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } }}
        />
        <button onClick={() => ask()} disabled={!ready || asking || !q.trim()} aria-label="Ask"><Send size={15} /></button>
      </div>
      <div className="aip-foot">
        {chat.length > 0 && <button className="aip-link" onClick={() => setChat([])}>New chat</button>}
        <span>Answers use only CoreForge data you can see. AI can make mistakes.</span>
      </div>
    </aside>
  );
}

export default AiPanel;
