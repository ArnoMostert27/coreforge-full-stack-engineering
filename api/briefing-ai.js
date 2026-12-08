/* global process */
// api/briefing-ai.js — Vercel serverless function (Node).
// Holds the Anthropic key server-side, answers Daily Briefing questions with
// Claude, and enforces a hard monthly spend cap in Rand.
//
//   GET  /api/briefing-ai  -> { enabled, model, capZar, usdToZar }
//   POST /api/briefing-ai  -> { text, costUsd, spentZar, capZar }
//        headers: Authorization: Bearer <Firebase ID token>
//        body:    { mode: "summary" | "chat", context: string, messages: [{ role, content }] }
//
// Vercel environment variables (Project → Settings → Environment Variables):
//   ANTHROPIC_API_KEY          required — from console.anthropic.com
//   CF_AI_MONTHLY_CAP_ZAR      optional — default 50
//   CF_USD_TO_ZAR              optional — default 19 (set a little above the real
//                              rate so the cap is reached early rather than late)
//   CF_AI_MODEL                optional — default claude-haiku-5-5
//   CF_AI_PRICE_IN_PER_MTOK    optional — USD per million input tokens, default 0.10
//   CF_AI_PRICE_OUT_PER_MTOK   optional — USD per million output tokens, default 0.50
//
// Spend is recorded in Firestore at aiUsage/{YYYY-MM} (SAST month).
// No npm dependencies: everything uses fetch.

const FIREBASE_WEB_API_KEY = process.env.FIREBASE_WEB_API_KEY || "AIzaSyCc7b6zUAM-kH8cInHfLNMTSItERvgnAlU";
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "coreforge-69912";

const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || "";
const MODEL = process.env.CF_AI_MODEL || "claude-haiku-5-5";
const PRICE_IN = Number(process.env.CF_AI_PRICE_IN_PER_MTOK || 0.1);
const PRICE_OUT = Number(process.env.CF_AI_PRICE_OUT_PER_MTOK || 0.5);
const CAP_ZAR = Number(process.env.CF_AI_MONTHLY_CAP_ZAR || 50);
const USD_TO_ZAR = Number(process.env.CF_USD_TO_ZAR || 19);

const MAX_CONTEXT_CHARS = 60000;
const MAX_MESSAGES = 16;
const MAX_MESSAGE_CHARS = 2000;
const MAX_TOKENS = { summary: 260, chat: 700, finance: 800, assistant: 900 };

const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

function monthKey() {
  // South African month (UTC+2)
  return new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 7);
}

function usdToZar(usd) {
  return usd * USD_TO_ZAR;
}

async function verifyUser(idToken) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_WEB_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (!r.ok) return null;
  const j = await r.json();
  const u = j.users && j.users[0];
  return u && u.email ? { uid: u.localId, email: u.email.toLowerCase() } : null;
}

async function readSpendUsd(idToken, month) {
  const r = await fetch(`${DOCS}/aiUsage/${month}`, { headers: { Authorization: `Bearer ${idToken}` } });
  if (r.status === 404) return 0;
  if (!r.ok) {
    let detail = "";
    try { detail = (await r.json())?.error?.status || ""; } catch { /* not JSON */ }
    const e = new Error("usage-read-" + r.status);
    e.code = r.status + (detail ? " " + detail : "");
    throw e;
  }
  const j = await r.json();
  const f = (j.fields && j.fields.costUsd) || {};
  return Number(f.doubleValue ?? f.integerValue ?? 0);
}

async function recordSpend(idToken, month, { costUsd, inputTokens, outputTokens, email }) {
  const name = `projects/${PROJECT_ID}/databases/(default)/documents/aiUsage/${month}`;
  const body = {
    writes: [{
      update: { name, fields: { month: { stringValue: month }, lastUsedBy: { stringValue: email } } },
      updateMask: { fieldPaths: ["month", "lastUsedBy"] },
      updateTransforms: [
        { fieldPath: "costUsd", increment: { doubleValue: costUsd } },
        { fieldPath: "inputTokens", increment: { integerValue: String(inputTokens) } },
        { fieldPath: "outputTokens", increment: { integerValue: String(outputTokens) } },
        { fieldPath: "requests", increment: { integerValue: "1" } },
        { fieldPath: "updatedAt", setToServerValue: "REQUEST_TIME" },
      ],
    }],
  };
  const r = await fetch(`${DOCS}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) console.error("usage-write failed", r.status, await r.text());
}

function financePrompt(context) {
  const rules = [
    "You are the Finance assistant inside CoreForge Finance, the internal finance app of Core Forge, a small South African software company with three owners.",
    "Answer only from the FINANCE DATA below. If the answer is not in the data, say so and suggest where in the Finance app to look (Transactions, Accounts, Expenses, Subscriptions, Income Projects, Commissions, Reimbursements, Budgets, Assets, Reports).",
    "Never invent amounts, dates, suppliers or transactions. Show your working briefly when you add numbers up.",
    "Write plain text for a busy reader: short sentences, and lines starting with \"- \" for lists. No markdown headings, no tables. Use **bold** only for a few key words.",
    "Money is South African Rand; write amounts like R12 500.00. The tax year runs 1 March to end February.",
    "You give information, not tax or legal advice. When a question needs an accountant, say so in one short line.",
    "Task: answer the person's question. Keep it under 200 words unless they ask for more detail.",
  ];
  return rules.join("\n") + "\n\nFINANCE DATA (JSON):\n" + context;
}

function assistantPrompt(context) {
  const rules = [
    "You are the Business Assistant inside CoreForge, the internal system of Core Forge, a small South African software company (three people).",
    "Answer only from the COMPANY DATA below. It holds only what the person asking is allowed to see. If something is not in the data, say you can't see it and suggest where in CoreForge to look (Projects, Tasks, Kanban, Milestones, Clients, Contracts, Meetings, Decisions, Documentation, Announcements, Finance).",
    "Never invent projects, people, dates, amounts, decisions or clients. When you count or add up, show the numbers briefly.",
    "Write plain text for a busy reader: short sentences, and lines starting with \"- \" for lists. No markdown headings, no tables. Use **bold** only for a few key words.",
    "Money is in South African Rand unless the data says otherwise; write amounts like R12 500.00.",
    "If the data says it was trimmed, mention that older items may be missing when it matters.",
    "Task: answer the person's question. Keep it under 220 words unless they ask for more detail.",
  ];
  return rules.join("\n") + "\n\nCOMPANY DATA (JSON):\n" + context;
}

function systemPrompt(mode, context) {
  if (mode === "finance") return financePrompt(context);
  if (mode === "assistant") return assistantPrompt(context);
  const rules = [
    "You are the Daily Briefing assistant inside CoreForge, the internal system of Core Forge, a small South African software company.",
    "Answer only from the BRIEFING DATA below. If the answer is not in the data, say you can't see that in today's briefing and suggest where in CoreForge to look (Tasks, Kanban, Calendar, Meetings, Invoices, Improvements & Innovation).",
    "Never invent tasks, people, dates, amounts or decisions.",
    "Write plain text for a busy reader: short sentences, short paragraphs, and lines starting with \"- \" for lists. No markdown headings, no tables. Use **bold** only for a few key words.",
    "Money is in South African Rand unless the data says otherwise; write amounts like R12 500.00.",
    "Address the person by first name only when it reads naturally.",
  ];
  if (mode === "summary") {
    rules.push("Task: write a 2–3 sentence overview of the day, then one line starting \"Focus first:\" naming the single most important thing to do. Maximum 70 words.");
  } else {
    rules.push("Task: answer the person's question about their briefing. Keep it under 180 words unless they ask for more detail.");
  }
  return rules.join("\n") + "\n\nBRIEFING DATA (JSON):\n" + context;
}

function cleanMessages(messages) {
  if (!Array.isArray(messages)) return null;
  const list = messages.slice(-MAX_MESSAGES).map((m) => ({
    role: m && m.role === "assistant" ? "assistant" : "user",
    content: String((m && m.content) || "").slice(0, MAX_MESSAGE_CHARS),
  })).filter((m) => m.content.trim());
  while (list.length && list[0].role !== "user") list.shift();
  if (!list.length || list[list.length - 1].role !== "user") return null;
  return list;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "GET") {
    return res.status(200).json({ enabled: Boolean(ANTHROPIC_KEY), model: MODEL, capZar: CAP_ZAR, usdToZar: USD_TO_ZAR });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!ANTHROPIC_KEY) return res.status(503).json({ error: "AI is not set up yet (missing ANTHROPIC_API_KEY)." });

  const idToken = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!idToken) return res.status(401).json({ error: "Sign in required." });

  let user;
  try {
    user = await verifyUser(idToken);
  } catch {
    user = null;
  }
  if (!user) return res.status(401).json({ error: "Your session has expired. Refresh the page and try again." });

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const mode = ["summary", "finance", "assistant"].includes(body.mode) ? body.mode : "chat";
  const context = String(body.context || "").slice(0, MAX_CONTEXT_CHARS);
  const messages = mode === "summary"
    ? [{ role: "user", content: "Write my briefing overview." }]
    : cleanMessages(body.messages);
  if (!context || !messages) return res.status(400).json({ error: "Bad request." });

  // ---- hard monthly cap (checked before spending anything) ----
  const month = monthKey();
  let spentUsd;
  try {
    spentUsd = await readSpendUsd(idToken, month);
  } catch (err) {
    console.error(err);
    const code = err.code || err.message;
    const hint = String(code).startsWith("403")
      ? "Firestore refused (403 PERMISSION_DENIED): publish the Firestore rules that include the aiUsage block."
      : String(code).startsWith("401")
        ? "Firestore didn't accept the sign-in (401): sign out, sign in again and retry."
        : "Check the Firestore rules for aiUsage.";
    return res.status(500).json({ error: `Could not check this month's AI budget (${code}). ${hint}` });
  }
  const system = systemPrompt(mode, context);
  const estInputTokens = Math.ceil((system.length + messages.reduce((n, m) => n + m.content.length, 0)) / 3);
  const worstCaseUsd = (estInputTokens * PRICE_IN + MAX_TOKENS[mode] * PRICE_OUT) / 1e6;
  if (usdToZar(spentUsd + worstCaseUsd) > CAP_ZAR) {
    return res.status(402).json({
      error: `This month's AI budget of R${CAP_ZAR} has been reached. The briefing still works; AI questions resume on the 1st.`,
      spentZar: Number(usdToZar(spentUsd).toFixed(2)), capZar: CAP_ZAR,
    });
  }

  // ---- ask Claude ----
  let data;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: MAX_TOKENS[mode], system, messages }),
    });
    data = await r.json();
    if (!r.ok) {
      console.error("Anthropic error", r.status, JSON.stringify(data));
      const msg = r.status === 400 && /credit/i.test(JSON.stringify(data))
        ? "The Anthropic account is out of credit. An admin can top it up in the Anthropic console."
        : "The AI service is unavailable right now. Try again in a minute.";
      return res.status(502).json({ error: msg });
    }
  } catch (err) {
    console.error(err);
    return res.status(502).json({ error: "Could not reach the AI service." });
  }

  const text = (data.content || []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim();
  const inputTokens = Number(data.usage?.input_tokens || 0);
  const outputTokens = Number(data.usage?.output_tokens || 0);
  const costUsd = (inputTokens * PRICE_IN + outputTokens * PRICE_OUT) / 1e6;
  await recordSpend(idToken, month, { costUsd, inputTokens, outputTokens, email: user.email });

  return res.status(200).json({
    text: text || "I couldn't produce an answer. Try rephrasing the question.",
    costUsd, spentZar: Number(usdToZar(spentUsd + costUsd).toFixed(2)), capZar: CAP_ZAR,
  });
}
