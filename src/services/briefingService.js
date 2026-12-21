// src/services/briefingService.js
// Builds the signed-in person's Daily Briefing from existing CoreForge data.
// No AI here — this is plain data. The AI layer (briefingAiService) only reads
// the compact context produced by buildAiContext().

import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import { listTasks } from "./taskService";
import { listProjects } from "./projectService";
import { listUsers } from "./userService";
import { taskAssigneeIds, taskAssigneeNames, isAssignedTo } from "../utils/taskPeople";
import { listMeetings } from "./meetingService";
import { listMyEntries, listCompanyEntries } from "./scheduleService";
import { listInvoices } from "./invoiceService";
import { listPayments } from "./paymentService";
import { listClients } from "./clientService";
import { listIdeas, nextReviewDate } from "./ideaService";
import { listAllComms, threadState, getMyCommReads, isUnreadComm } from "./taskCommService";
import { teamDirectory, emailKey, nameForEmail } from "../utils/people";
import { toDate } from "../utils/dates";
import { amountPaidForInvoice, outstanding } from "../utils/payment";
import { cached } from "../utils/readCache";

const DAY = 24 * 60 * 60 * 1000;
const RECENT_COMMS_DAYS = 3;

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function sameDay(a, b) {
  return a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function ms(ts) {
  if (!ts) return 0;
  if (ts.toMillis) return ts.toMillis();
  const d = toDate(ts);
  return d ? d.getTime() : 0;
}

const STATUS_LABEL = { backlog: "Backlog", todo: "To Do", "in-progress": "In Progress", review: "Review", done: "Done" };

// Never let one collection (or missing Firestore rules) break the whole briefing.
const safe = (p) => p.catch((err) => { console.error("Briefing source failed:", err); return []; });

export async function loadBriefing(actor) {
  const me = emailKey(actor.email);
  // Finance (invoices, payments, subscriptions) is admins only.
  const canSeeFinance = actor.role === "admin";

  // Read tracking is never cached: opening a thread must clear it here straight away.
  const commReads = await getMyCommReads().catch(() => null);

  const [tasks, projects, users, meetings, myEntries, companyEntries, ideas, comms, invoices, payments, clients, finSubs, finIncome] = await Promise.all([
    safe(cached("tasks", listTasks)), safe(cached("projects", listProjects)), safe(cached("users", listUsers)), safe(cached("meetings", listMeetings)),
    safe(listMyEntries(me)), safe(cached("companyentries", listCompanyEntries)), safe(cached("ideas", listIdeas)), safe(cached("allcomms", listAllComms)),
    canSeeFinance ? safe(cached("invoices", listInvoices)) : Promise.resolve([]),
    canSeeFinance ? safe(cached("payments", listPayments)) : Promise.resolve([]),
    canSeeFinance ? safe(cached("clients", listClients)) : Promise.resolve([]),
    canSeeFinance ? safe(getDocs(collection(db, "finSubscriptions")).then((q) => q.docs.map((d) => ({ id: d.id, kind: "out", ...d.data() })))) : Promise.resolve([]),
    canSeeFinance ? safe(getDocs(collection(db, "finRecurringIncome")).then((q) => q.docs.map((d) => ({ id: d.id, kind: "in", ...d.data() })))) : Promise.resolve([]),
  ]);

  const today = startOfDay();
  const tomorrow = new Date(today.getTime() + DAY);
  const weekAhead = new Date(today.getTime() + 8 * DAY);
  const directory = teamDirectory(users);
  const myIds = new Set(directory.find((p) => p.email === me)?.ids || []);
  users.filter((u) => emailKey(u.email) === me).forEach((u) => myIds.add(u.id)); // inactive records too

  const projectName = (id) => projects.find((p) => p.id === id)?.name || "";
  const assigneeName = (t) => {
    const names = taskAssigneeNames(t);
    const list = taskAssigneeIds(t).map((id, i) => {
      const u = users.find((x) => x.id === id);
      return u ? nameForEmail(directory, u.email) : names[i] || "Unknown";
    });
    return list.length ? list.join(", ") : "Unassigned";
  };

  // ---- tasks ----
  const open = tasks.filter((t) => t.status !== "done");
  const mine = open.filter((t) => isAssignedTo(t, myIds));
  const shape = (t) => ({
    id: t.id, title: t.title, status: STATUS_LABEL[t.status] || t.status, priority: t.priority || "medium",
    project: projectName(t.projectId), due: toDate(t.dueDate), description: t.description || "", assignee: assigneeName(t),
  });
  const overdue = mine.filter((t) => { const d = toDate(t.dueDate); return d && d < today; }).map(shape).sort((a, b) => a.due - b.due);
  const dueToday = mine.filter((t) => sameDay(toDate(t.dueDate), today)).map(shape);
  const upcoming = mine.filter((t) => { const d = toDate(t.dueDate); return d && d >= tomorrow && d < weekAhead; }).map(shape).sort((a, b) => a.due - b.due);
  const undated = mine.filter((t) => !toDate(t.dueDate)).map(shape);

  // ---- comms: blockers on my tasks + recent activity from others ----
  const commsByTask = {};
  comms.forEach((c) => { (commsByTask[c.taskId] = commsByTask[c.taskId] || []).push(c); });
  const blockers = mine
    .filter((t) => threadState(commsByTask[t.id] || []) === "blocked")
    .map((t) => {
      const last = [...(commsByTask[t.id] || [])].reverse().find((c) => c.kind === "blocker");
      return { taskId: t.id, task: t.title, message: last?.message || "", by: last?.authorName || "", at: ms(last?.createdAt) };
    });
  const since = Date.now() - RECENT_COMMS_DAYS * DAY;
  const myTaskIds = new Set(mine.map((t) => t.id));
  const recentComms = comms
    .filter((c) => myTaskIds.has(c.taskId) && c.kind !== "system" && c.authorEmail !== me && ms(c.createdAt) >= since)
    // Only comms you haven't read yet (opening the thread clears them).
    .filter((c) => !commReads || isUnreadComm(c, me, commReads))
    .map((c) => ({ taskId: c.taskId, task: c.taskTitle, kind: c.kind, message: c.message, by: c.authorName, at: ms(c.createdAt) }))
    .sort((a, b) => b.at - a.at)
    .slice(0, 8);

  // ---- schedule today: meetings + my calendar entries ----
  const linkedMeetingIds = new Set(companyEntries.map((e) => e.meetingId).filter(Boolean));
  const schedule = [];
  meetings.forEach((m) => {
    const d = toDate(m.date);
    if (!sameDay(d, today) || m.status === "cancelled") return;
    schedule.push({ kind: "Meeting", title: m.title, time: m.time || "", detail: m.participants || "", agenda: m.agenda || "", link: "/meetings", fromCalendar: linkedMeetingIds.has(m.id) });
  });
  const allEntries = new Map(); [...myEntries, ...companyEntries].forEach((e) => allEntries.set(e.id, e));
  [...allEntries.values()].forEach((e) => {
    if (e.status !== "confirmed" || !sameDay(toDate(e.date), today)) return;
    const mineEntry = e.scope === "personal" ? e.ownerEmail === me : (e.attendeeEmails || []).includes(me);
    if (!mineEntry || e.meetingId) return; // confirmed meetings already appear via Meetings
    schedule.push({ kind: e.scope === "personal" ? "Personal" : "CoreForge", title: e.title, time: e.startTime || "", detail: e.endTime ? "until " + e.endTime : "", agenda: e.notes || "", link: "/calendar?entry=" + e.id });
  });
  schedule.sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));

  const approvals = companyEntries
    .filter((e) => e.status === "pending" && (e.attendees || []).some((a) => a.email === me && a.response === "pending"))
    .map((e) => ({ id: e.id, title: e.title, from: e.ownerName, date: toDate(e.date), time: e.startTime || "", kind: e.kind }));

  // ---- invoices (admin / manager only) ----
  const clientName = (id) => clients.find((c) => c.id === id)?.companyName || "";
  const overdueInvoices = invoices
    .filter((inv) => { const d = toDate(inv.dueDate); return d && d < today && inv.status !== "paid" && inv.status !== "cancelled" && inv.status !== "draft"; })
    .map((inv) => {
      const due = toDate(inv.dueDate);
      return {
        id: inv.id, number: inv.invoiceNumber, client: clientName(inv.clientId), currency: inv.currency || "ZAR",
        total: Number(inv.total) || 0, outstanding: outstanding(inv.total, amountPaidForInvoice(payments, inv.id)),
        due, daysOverdue: Math.round((today - startOfDay(due)) / DAY),
      };
    })
    .filter((i) => i.outstanding > 0)
    .sort((a, b) => b.daysOverdue - a.daysOverdue);

  // ---- ideas for the next monthly review ----
  const review = nextReviewDate();
  const ideaList = ideas.map((i) => ({ title: i.title, category: i.category, by: i.authorName, proposal: i.proposal || "" }));

  // ---- team overview (AI context only) ----
  const team = open.filter((t) => !isAssignedTo(t, myIds)).slice(0, 40).map(shape);

  // ---- finance: subscriptions & recurring income due in the next 7 days (admins) ----
  const paymentsDue = [...finSubs, ...finIncome]
    .filter((s) => s.status === "active")
    .map((s) => ({ id: s.id, name: s.name, amount: Number(s.amount) || 0, kind: s.kind, due: toDate(s.nextDue) }))
    .filter((s) => s.due && s.due < weekAhead)
    .map((s) => ({ ...s, overdue: s.due < today }))
    .sort((a, b) => a.due - b.due);

  const counts = {
    overdue: overdue.length, dueToday: dueToday.length, upcoming: upcoming.length, schedule: schedule.length,
    approvals: approvals.length, blockers: blockers.length, comms: recentComms.length, invoices: overdueInvoices.length, ideas: ideaList.length, paymentsDue: paymentsDue.length,
  };

  return {
    generatedAt: new Date(), today, actor: { name: actor.name, role: actor.role, email: me }, canSeeFinance,
    tasks: { overdue, dueToday, upcoming, undated }, blockers, recentComms, schedule, approvals,
    overdueInvoices, paymentsDue, ideas: { review, items: ideaList }, team, projects: projects.map((p) => ({ name: p.name, status: p.status })),
    counts, headline: headline(counts, schedule, canSeeFinance),
  };
}

// Plain-language one-liner built without AI.
function headline(c, schedule, finance) {
  const parts = [];
  if (c.overdue) parts.push(`${c.overdue} overdue ${c.overdue === 1 ? "task" : "tasks"}`);
  if (c.dueToday) parts.push(`${c.dueToday} due today`);
  if (c.schedule) {
    const first = schedule.find((s) => s.time);
    parts.push(`${c.schedule} on your schedule${first ? ` (first at ${first.time})` : ""}`);
  }
  if (c.approvals) parts.push(`${c.approvals} ${c.approvals === 1 ? "approval" : "approvals"} waiting`);
  if (c.blockers) parts.push(`${c.blockers} ${c.blockers === 1 ? "blocker" : "blockers"}`);
  if (finance && c.invoices) parts.push(`${c.invoices} overdue ${c.invoices === 1 ? "invoice" : "invoices"}`);
  if (parts.length === 0) return "A clear day — nothing overdue, nothing waiting on you.";
  const last = parts.pop();
  return (parts.length ? parts.join(", ") + " and " + last : last).replace(/^./, (s) => s.toUpperCase()) + ".";
}

const fmtDate = (d) => (d ? d.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" }) : null);

// Compact text context sent to the AI. Only what this person can already see.
export function buildAiContext(b) {
  const task = (t) => ({ title: t.title, status: t.status, priority: t.priority, project: t.project || undefined, due: fmtDate(t.due), assignee: t.assignee, description: t.description ? t.description.slice(0, 300) : undefined });
  const data = {
    today: fmtDate(b.today), person: b.actor,
    myTasks: { overdue: b.tasks.overdue.map(task), dueToday: b.tasks.dueToday.map(task), next7Days: b.tasks.upcoming.map(task), noDueDate: b.tasks.undated.slice(0, 15).map(task) },
    blockersOnMyTasks: b.blockers.map((x) => ({ task: x.task, blocker: x.message, raisedBy: x.by })),
    recentTaskComms: b.recentComms.map((x) => ({ task: x.task, type: x.kind, message: x.message.slice(0, 400), by: x.by, when: new Date(x.at).toLocaleString("en-ZA") })),
    scheduleToday: b.schedule.map((s) => ({ type: s.kind, title: s.title, time: s.time || "all day", detail: s.detail || undefined, agenda: s.agenda ? s.agenda.slice(0, 300) : undefined })),
    calendarApprovalsWaitingOnMe: b.approvals.map((a) => ({ title: a.title, from: a.from, date: fmtDate(a.date), time: a.time, type: a.kind })),
    overdueInvoices: b.canSeeFinance ? b.overdueInvoices.map((i) => ({ number: i.number, client: i.client, outstanding: i.outstanding, currency: i.currency, total: i.total, dueDate: fmtDate(i.due), daysOverdue: i.daysOverdue })) : "not visible for this role",
    financePaymentsDueNext7Days: b.canSeeFinance ? b.paymentsDue.map((p) => ({ name: p.name, direction: p.kind === "out" ? "we pay" : "we receive", amount: p.amount, due: fmtDate(p.due), overdue: p.overdue || undefined })) : "not visible for this role",
    ideasForNextReview: { reviewDate: fmtDate(b.ideas.review), ideas: b.ideas.items.map((i) => ({ title: i.title, type: i.category, by: i.by, proposal: i.proposal.slice(0, 250) })) },
    teamOpenTasks: b.team.map((t) => ({ title: t.title, assignee: t.assignee, status: t.status, due: fmtDate(t.due), project: t.project || undefined })),
    projects: b.projects,
  };
  return JSON.stringify(data);
}
