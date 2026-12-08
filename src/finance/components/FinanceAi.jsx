// src/finance/components/FinanceAi.jsx
// "Ask Finance AI" — same Claude key and the same R50 monthly cap as the Daily Briefing.

import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { useFinance } from "../context/useFinance";
import { buildFinanceAiContext } from "../services/financeCalc";
import { aiStatus, monthlySpendZar, askFinance } from "../../services/briefingAiService";

const SUGGESTIONS = [
  "What did we spend on AI this tax year?",
  "Which subscriptions could we cancel?",
  "How is this month compared to last month?",
  "Who do we still owe money to?",
];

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
  return <div className="fin-ai-text">{blocks.map((b, i) => (b.list ? <ul key={i}>{b.list.map((li, j) => <li key={j}>{inline(li)}</li>)}</ul> : <p key={i}>{inline(b.p)}</p>))}</div>;
}

function FinanceAi() {
  const { data, entries } = useFinance();
  const [ai, setAi] = useState({ checked: false, enabled: false, capZar: 50, usdToZar: 19 });
  const [spent, setSpent] = useState(null);
  const [chat, setChat] = useState([]);
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef(null);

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
    if (end.current) end.current.scrollIntoView({ block: "end" });
  }, [chat.length, asking]);

  const capReached = spent !== null && spent >= ai.capZar - 0.05;

  async function ask(text) {
    const question = String(text || q).trim();
    if (!question || asking) return;
    const next = [...chat, { role: "user", content: question }];
    setChat(next);
    setQ("");
    setAsking(true);
    setErr("");
    try {
      const r = await askFinance(buildFinanceAiContext(data, entries), next);
      setChat((c) => [...c, { role: "assistant", content: r.text }]);
      if (typeof r.spentZar === "number") setSpent(r.spentZar);
    } catch (e) {
      setErr(e.message);
      if (typeof e.spentZar === "number") setSpent(e.spentZar);
    } finally {
      setAsking(false);
    }
  }

  if (!ai.checked) return <div className="fin-ai-note">Checking AI…</div>;
  if (!ai.enabled) {
    return (
      <div className="fin-ai-note">
        {ai.reason === "not-configured" ? "The AI isn't set up yet. Add ANTHROPIC_API_KEY in Vercel." : "Finance AI runs on the live site. It isn't available in local development."}
      </div>
    );
  }

  return (
    <div className="fin-ai">
      <div className={"fin-ai-meter" + (capReached ? " is-out" : "")}>
        <span>AI this month (whole team)</span>
        <span>R{(spent || 0).toFixed(2)} / R{ai.capZar}</span>
      </div>
      <div className="fin-ai-chat">
        {chat.length === 0 && (
          <div className="fin-ai-suggest">
            {SUGGESTIONS.map((s) => <button key={s} className="fin-chip" onClick={() => ask(s)} disabled={capReached}>{s}</button>)}
          </div>
        )}
        {chat.map((m, i) => (
          <div key={i} className={"fin-ai-msg role-" + m.role}>{m.role === "assistant" ? <AiText text={m.content} /> : m.content}</div>
        ))}
        {asking && <div className="fin-ai-msg role-assistant"><span className="fin-typing"><i /><i /><i /></span></div>}
        {err && <div className="fin-error">{err}</div>}
        <div ref={end} />
      </div>
      <div className="fin-ai-ask">
        <textarea
          rows={2}
          value={q}
          maxLength={1500}
          disabled={asking || capReached}
          placeholder={capReached ? "Monthly AI budget reached" : "Ask about your finances…"}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); } }}
        />
        <button onClick={() => ask()} disabled={asking || capReached || !q.trim()} title="Ask"><Send size={15} /></button>
      </div>
      <div className="fin-footnote">Answers use only your finance data. Not tax advice — check big decisions with your accountant.</div>
    </div>
  );
}

export default FinanceAi;
