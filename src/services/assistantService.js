// src/services/assistantService.js
// Business Assistant: gathers company-wide CoreForge data into one compact
// context for Claude. Only modules the person's role may open are included;
// finance (invoices, payments, Finance app) is admins only.

import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import { assigneeText } from "../utils/taskPeople";
import { canAccess } from "../permissions";
import { listProjects } from "./projectService";
import { listTasks } from "./taskService";
import { listMilestones } from "./milestoneService";
import { listClients } from "./clientService";
import { listContracts } from "./contractService";
import { listInvoices } from "./invoiceService";
import { listPayments } from "./paymentService";
import { listMeetings } from "./meetingService";
import { listDecisions } from "./decisionService";
import { listDocs } from "./documentationService";
import { listAnnouncements } from "./announcementService";
import { listDeployments } from "./deploymentService";
import { listIdeas } from "./ideaService";
import { listUsers } from "./userService";
import { toDate } from "../utils/dates";
import { amountPaidForInvoice, outstanding } from "../utils/payment";
import { cached } from "../utils/readCache";

const MAX_CHARS = 56000; // the server accepts 60 000

const safe = (p) => p.catch((err) => { console.error("Assistant source failed:", err); return []; });
const d = (v) => { const x = toDate(v); return x ? x.toLocaleDateString("en-ZA") : undefined; };
const cut = (s, n) => { const t = String(s || "").trim(); return t ? (t.length > n ? t.slice(0, n) + "…" : t) : undefined; };
const newest = (field) => (a, b) => (toDate(b[field])?.getTime() || 0) - (toDate(a[field])?.getTime() || 0);

// The modules this role can see, for the page's "What I can see" list.
export function sourcesFor(role) {
  const can = (r) => role === "admin" || canAccess(role, r);
  return [
    ["Projects", can("/projects")],
    ["Tasks", can("/tasks")],
    ["Milestones", can("/milestones")],
    ["Clients", can("/clients")],
    ["Contracts", can("/contracts")],
    ["Invoices & payments", role === "admin"],
    ["Finance app", role === "admin"],
    ["Meetings & minutes", can("/meetings")],
    ["Decisions", can("/decisions")],
    ["Documentation", can("/documentation")],
    ["Announcements", can("/announcements")],
    ["Deployments", can("/deployments")],
    ["Ideas", true],
    ["Team", true],
  ].filter(([, ok]) => ok).map(([name]) => name);
}

export async function loadAssistantContext(actor) {
  const role = actor.role || "developer";
  const admin = role === "admin";
  const can = (r) => admin || canAccess(role, r);
  const none = Promise.resolve([]);

  const [
    projects, tasks, milestones, clients, contracts, invoices, payments, meetings, minutes,
    decisions, docs, announcements, deployments, ideas, users, finTx, finSubs, finAssets,
  ] = await Promise.all([
    can("/projects") || can("/tasks") ? safe(cached("projects", listProjects)) : none,
    can("/tasks") ? safe(cached("tasks", listTasks)) : none,
    can("/milestones") ? safe(cached("milestones", listMilestones)) : none,
    can("/clients") || admin ? safe(cached("clients", listClients)) : none,
    can("/contracts") ? safe(cached("contracts", listContracts)) : none,
    admin ? safe(cached("invoices", listInvoices)) : none,
    admin ? safe(cached("payments", listPayments)) : none,
    can("/meetings") ? safe(cached("meetings", listMeetings)) : none,
    can("/meetings") ? safe(getDocs(collection(db, "meetingMinutes")).then((s) => s.docs.map((x) => ({ id: x.id, ...x.data() })))) : none,
    can("/decisions") ? safe(cached("decisions", listDecisions)) : none,
    can("/documentation") ? safe(cached("docs", listDocs)) : none,
    can("/announcements") ? safe(cached("announcements", listAnnouncements)) : none,
    can("/deployments") ? safe(cached("deployments", listDeployments)) : none,
    safe(cached("ideas", listIdeas)),
    safe(cached("users", listUsers)),
    admin ? safe(getDocs(collection(db, "finTransactions")).then((s) => s.docs.map((x) => x.data()))) : none,
    admin ? safe(getDocs(collection(db, "finSubscriptions")).then((s) => s.docs.map((x) => x.data()))) : none,
    admin ? safe(getDocs(collection(db, "finAssets")).then((s) => s.docs.map((x) => x.data()))) : none,
  ]);

  const projectName = Object.fromEntries(projects.map((p) => [p.id, p.name]));
  const clientName = Object.fromEntries(clients.map((c) => [c.id, c.companyName]));
  const meetingTitle = Object.fromEntries(meetings.map((m) => [m.id, m.title]));
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const team = (() => {
    const seen = new Map();
    users.forEach((u) => {
      const email = String(u.email || "").toLowerCase();
      if (!email) return;
      const name = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.displayName || email;
      const prev = seen.get(email);
      if (!prev || name.includes(" ")) seen.set(email, { name, role: u.role || prev?.role });
    });
    return [...seen.values()];
  })();

  const ctx = {
    today: new Date().toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    askedBy: { name: actor.name, role },
    team,
  };

  if (projects.length) ctx.projects = projects.map((p) => ({ name: p.name, status: p.status, description: cut(p.description, 200) }));
  if (tasks.length) {
    ctx.tasks = [...tasks].sort(newest("createdAt")).slice(0, 150).map((t) => {
      const due = toDate(t.dueDate);
      return {
        title: t.title, project: projectName[t.projectId], status: t.status, priority: t.priority, assignee: assigneeText(t, ""),
        due: d(t.dueDate), overdue: due && due < today && t.status !== "done" ? true : undefined, description: cut(t.description, 160),
      };
    });
  }
  if (milestones.length) ctx.milestones = milestones.map((m) => ({ name: m.name, project: projectName[m.projectId], status: m.status, progress: m.progress, due: d(m.dueDate) }));
  if (clients.length) ctx.clients = clients.map((c) => ({ name: c.companyName, contact: c.primaryContact, status: c.status, notes: cut(c.notes, 160) }));
  if (contracts.length) ctx.contracts = contracts.map((c) => ({ number: c.contractNumber, client: clientName[c.clientId], project: projectName[c.projectId], value: c.value, currency: c.currency, status: c.status, start: d(c.startDate), end: d(c.endDate), renewal: d(c.renewalDate) }));
  if (admin && invoices.length) {
    ctx.invoices = invoices.map((i) => {
      const due = toDate(i.dueDate);
      const owing = outstanding(i.total, amountPaidForInvoice(payments, i.id));
      return { number: i.invoiceNumber, client: clientName[i.clientId], total: i.total, owing, currency: i.currency, status: i.status, due: d(i.dueDate), overdue: due && due < today && owing > 0 && !["paid", "cancelled", "draft"].includes(i.status) ? true : undefined };
    });
    ctx.payments = [...payments].sort(newest("paymentDate")).slice(0, 60).map((p) => ({ amount: p.amount, currency: p.currency, date: d(p.paymentDate), client: clientName[p.clientId], method: p.method }));
  }
  if (admin && (finTx.length || finSubs.length || finAssets.length)) {
    const byMonth = {};
    finTx.forEach((t) => {
      if (t.type === "transfer") return;
      const sign = t.reversalOf ? -1 : 1;
      const kind = t.reversalOf ? (t.type === "in" ? "out" : "in") : t.type;
      const m = (byMonth[t.monthKey] = byMonth[t.monthKey] || { in: 0, out: 0 });
      m[kind] += sign * Number(t.amount || 0);
    });
    ctx.finance = {
      note: "Cash basis. Full detail lives in the Finance app.",
      monthly: Object.entries(byMonth).sort().slice(-12).map(([month, v]) => ({ month, in: Math.round(v.in * 100) / 100, out: Math.round(v.out * 100) / 100, net: Math.round((v.in - v.out) * 100) / 100 })),
      subscriptions: finSubs.map((s) => ({ name: s.name, amount: s.amount, frequency: s.frequency, status: s.status, nextDue: d(s.nextDue) })),
      assets: finAssets.map((a) => ({ name: a.name, holder: a.holderName, warrantyEnds: d(a.warrantyEnd), status: a.status })),
    };
  }
  if (meetings.length) ctx.meetings = [...meetings].sort(newest("date")).slice(0, 40).map((m) => ({ title: m.title, date: d(m.date), time: m.time, type: m.type, status: m.status, participants: m.participants, agenda: cut(m.agenda, 200) }));
  if (minutes.length) ctx.meetingMinutes = [...minutes].sort(newest("createdAt")).slice(0, 40).map((m) => ({ meeting: meetingTitle[m.meetingId] || m.meetingTitle, writtenBy: m.authorName, date: d(m.createdAt), summary: cut(m.summary, 500), decisions: cut(m.decisions, 300), actionItems: cut(m.actionItems, 300) }));
  if (decisions.length) ctx.decisions = [...decisions].sort(newest("date")).map((x) => ({ title: x.title, category: x.category, date: d(x.date), owner: x.owner, status: x.status, project: projectName[x.projectId], description: cut(x.description, 300) }));
  if (docs.length) ctx.documentation = docs.map((x) => ({ title: x.title, category: x.category, author: x.author, tags: x.tags, content: cut(x.content, 600) }));
  if (announcements.length) ctx.announcements = [...announcements].sort(newest("publishDate")).slice(0, 20).map((a) => ({ title: a.title, category: a.category, priority: a.priority, published: d(a.publishDate), message: cut(a.message, 300) }));
  if (deployments.length) ctx.deployments = [...deployments].sort(newest("deploymentDate")).slice(0, 25).map((x) => ({ project: projectName[x.projectId], version: x.version, environment: x.environment, status: x.status, date: d(x.deploymentDate) }));
  if (ideas.length) ctx.ideas = ideas.map((i) => ({ title: i.title, type: i.category, by: i.authorName, proposal: cut(i.proposal, 200) }));

  // Keep under the server limit: trim the longest lists first.
  let text = JSON.stringify(ctx);
  const trimOrder = ["tasks", "documentation", "meetingMinutes", "payments", "meetings", "decisions", "contracts", "invoices"];
  let guard = 0;
  while (text.length > MAX_CHARS && guard++ < 60) {
    const key = trimOrder.find((k) => Array.isArray(ctx[k]) && ctx[k].length > 5);
    if (!key) break;
    ctx[key] = ctx[key].slice(0, Math.floor(ctx[key].length * 0.75));
    ctx.trimmed = true;
    text = JSON.stringify(ctx);
  }
  return text.slice(0, MAX_CHARS);
}
