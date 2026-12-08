// src/finance/services/financeCalc.js
// Pure calculations over the loaded finance data. No Firestore calls here.

import { toDate } from "../../utils/dates";
import { amountPaidForInvoice, outstanding } from "../../utils/payment";
import { monthKeyOf } from "./financeDb";

const DAY = 86400000;

export function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthLabel(key, long = false) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-ZA", { month: long ? "long" : "short", year: "numeric" });
}

export function shiftMonth(key, delta) {
  const [y, m] = key.split("-").map(Number);
  return monthKeyOf(new Date(y, m - 1 + delta, 1));
}

// ---------- SA tax year (1 March – end February) ----------

export function taxYearStart(date = new Date()) {
  return date.getMonth() >= 2 ? date.getFullYear() : date.getFullYear() - 1;
}

export function taxYearLabel(startYear) {
  return `${startYear}/${String((startYear + 1) % 100).padStart(2, "0")}`;
}

export function taxYearMonths(startYear) {
  return Array.from({ length: 12 }, (_, i) => monthKeyOf(new Date(startYear, 2 + i, 1)));
}

// ---------- ledger ----------

// One flat list of entries: real transactions plus CoreForge invoice payments (read-only income).
export function ledger(data) {
  const real = data.transactions.map((t) => {
    const date = toDate(t.date) || new Date(0);
    return { ...t, date, virtual: false };
  });
  const invoiceById = Object.fromEntries(data.invoices.map((i) => [i.id, i]));
  const clientById = Object.fromEntries(data.clients.map((c) => [c.id, c]));
  const payments = data.payments
    .filter((p) => Number(p.amount) > 0)
    .map((p) => {
      const date = toDate(p.paymentDate) || toDate(p.createdAt) || new Date(0);
      const inv = invoiceById[p.invoiceId];
      const client = clientById[p.clientId || inv?.clientId];
      return {
        id: "pay-" + p.id, paymentId: p.id, virtual: true, date, monthKey: monthKeyOf(date), type: "in",
        amount: Number(p.amount), accountId: data.settings.paymentsAccountId || "", toAccountId: null,
        categoryId: "client-income", description: `Invoice payment${inv?.invoiceNumber ? " · " + inv.invoiceNumber : ""}${p.reference ? " · " + p.reference : ""}`,
        party: client?.companyName || "", source: "payment", sourceId: p.id, reversalOf: null, reversedBy: null,
        createdByName: p.recordedByName || p.recordedBy || "CoreForge Payments",
      };
    });
  return [...real, ...payments].sort((a, b) => b.date - a.date);
}

// For profit & loss: a reversal counts against the type it reverses.
function plParts(e) {
  if (e.type === "transfer") return null;
  if (e.reversalOf) return { type: e.type === "in" ? "out" : "in", amount: -e.amount };
  return { type: e.type, amount: e.amount };
}

export function totals(entries) {
  let money_in = 0;
  let money_out = 0;
  entries.forEach((e) => {
    const p = plParts(e);
    if (!p) return;
    if (p.type === "in") money_in += p.amount;
    else money_out += p.amount;
  });
  return { in: round(money_in), out: round(money_out), profit: round(money_in - money_out) };
}

export function inMonth(entries, key) {
  return entries.filter((e) => e.monthKey === key);
}

export function inMonths(entries, keys) {
  const set = new Set(keys);
  return entries.filter((e) => set.has(e.monthKey));
}

export function byCategory(entries) {
  const map = {};
  entries.forEach((e) => {
    const p = plParts(e);
    if (!p) return;
    const k = e.categoryId || "uncategorised";
    map[k] = map[k] || { in: 0, out: 0 };
    map[k][p.type] += p.amount;
  });
  Object.values(map).forEach((v) => { v.in = round(v.in); v.out = round(v.out); });
  return map;
}

export function round(n) {
  return Math.round(n * 100) / 100;
}

// ---------- accounts ----------

export function accountBalances(data, entries) {
  const bal = Object.fromEntries(data.accounts.map((a) => [a.id, Number(a.openingBalance) || 0]));
  let unassigned = 0;
  entries.forEach((e) => {
    if (e.type === "in") {
      if (e.accountId in bal) bal[e.accountId] += e.amount;
      else unassigned += e.amount;
    } else if (e.type === "out") {
      if (e.accountId in bal) bal[e.accountId] -= e.amount;
    } else if (e.type === "transfer") {
      if (e.accountId in bal) bal[e.accountId] -= e.amount;
      if (e.toAccountId in bal) bal[e.toAccountId] += e.amount;
    }
  });
  Object.keys(bal).forEach((k) => { bal[k] = round(bal[k]); });
  const total = round(data.accounts.filter((a) => !a.archived).reduce((s, a) => s + bal[a.id], 0));
  return { byId: bal, total, unassigned: round(unassigned) };
}

// ---------- budgets ----------

export function budgetStatus(data, entries, key) {
  const spent = byCategory(inMonth(entries, key));
  return data.categories
    .filter((c) => !c.archived && c.kind !== "income")
    .map((c) => {
      const used = round(spent[c.id]?.out || 0);
      const budget = Number(c.monthlyBudget) || 0;
      const pct = budget > 0 ? Math.round((used / budget) * 100) : null;
      return { category: c, spent: used, budget, pct, level: pct === null ? "none" : pct >= 100 ? "over" : pct >= 80 ? "warn" : "ok" };
    })
    .sort((a, b) => (a.category.order || 50) - (b.category.order || 50));
}

// ---------- upcoming & attention ----------

export function upcoming(data, days = 7) {
  const today = startOfDay();
  const until = new Date(today.getTime() + (days + 1) * DAY);
  const pick = (list, kind) =>
    list
      .filter((s) => s.status === "active")
      .map((s) => ({ ...s, kind, due: toDate(s.nextDue) }))
      .filter((s) => s.due && s.due < until)
      .map((s) => ({ ...s, overdue: s.due < today, daysLeft: Math.round((startOfDay(s.due) - today) / DAY) }));
  return [...pick(data.subscriptions, "out"), ...pick(data.recurring, "in")].sort((a, b) => a.due - b.due);
}

export function overdueInvoices(data) {
  const today = startOfDay();
  const clientById = Object.fromEntries(data.clients.map((c) => [c.id, c]));
  return data.invoices
    .filter((inv) => {
      const due = toDate(inv.dueDate);
      return due && due < today && !["paid", "cancelled", "draft"].includes(inv.status);
    })
    .map((inv) => ({
      ...inv,
      client: clientById[inv.clientId]?.companyName || "",
      owing: outstanding(inv.total, amountPaidForInvoice(data.payments, inv.id)),
      daysOverdue: Math.round((today - startOfDay(toDate(inv.dueDate))) / DAY),
    }))
    .filter((i) => i.owing > 0);
}

export function warrantyState(asset) {
  const end = toDate(asset.warrantyEnd);
  if (!end) return { level: "none", days: null, end: null };
  const days = Math.round((startOfDay(end) - startOfDay()) / DAY);
  return { level: days < 0 ? "expired" : days <= 60 ? "soon" : "ok", days, end };
}

const fmt = (n) => {
  const v = Number(n) || 0;
  const [i, d] = Math.abs(v).toFixed(2).split(".");
  return (v < 0 ? "−" : "") + "R" + i.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0") + "." + d;
};

// The dashboard's "Needs attention" list, most urgent first.
export function attention(data, entries) {
  const items = [];
  upcoming(data, 7).forEach((u) => {
    items.push({
      kind: "due", rank: u.overdue ? 0 : 2, tone: u.overdue ? "bad" : "warn",
      title: `${u.name} ${u.kind === "out" ? "payment" : "income"} ${u.overdue ? "is overdue" : u.daysLeft === 0 ? "is due today" : `due in ${u.daysLeft} ${u.daysLeft === 1 ? "day" : "days"}`}`,
      detail: fmt(u.amount), link: u.kind === "out" ? "/finance/recurring/subscriptions" : "/finance/recurring/income", action: u.kind === "out" ? "Pay" : "Receive",
    });
  });
  budgetStatus(data, entries, monthKeyOf(new Date())).filter((b) => b.level === "warn" || b.level === "over").forEach((b) => {
    items.push({ kind: "budget", pct: b.pct, rank: b.level === "over" ? 1 : 3, tone: b.level === "over" ? "bad" : "warn", title: `${b.category.name} budget at ${b.pct}%`, detail: `${fmt(b.spent)} of ${fmt(b.budget)}`, link: "/finance/planning/budgets", action: "View" });
  });
  overdueInvoices(data).forEach((i) => {
    items.push({ kind: "invoice", rank: 1, tone: "bad", title: `Invoice ${i.invoiceNumber || ""} overdue ${i.daysOverdue} days`, detail: `${fmt(i.owing)}${i.client ? " · " + i.client : ""}`, link: "/finance/money/invoices", action: "Open" });
  });
  const owedPeople = {};
  data.reimbursements.filter((r) => r.status === "owed").forEach((r) => { owedPeople[r.personName] = (owedPeople[r.personName] || 0) + Number(r.amount); });
  Object.entries(owedPeople).forEach(([name, amt]) => items.push({ kind: "person", who: name, rank: 4, tone: "warn", title: `${fmt(amt)} owed back to ${name}`, detail: "Reimbursement", link: "/finance/owed/reimbursements", action: "Pay back" }));
  data.commissions.filter((c) => c.status === "owed").forEach((c) => items.push({ kind: "commission", rank: 4, tone: "warn", title: `Commission owed to ${c.clientName}`, detail: fmt(c.amount), link: "/finance/owed/commissions", action: "Pay" }));
  data.assets.filter((a) => a.status === "active").forEach((a) => {
    const w = warrantyState(a);
    if (w.level === "soon") items.push({ kind: "warranty", rank: 5, tone: "warn", title: `${a.name} warranty ends in ${w.days} days`, detail: a.holderName ? `With ${a.holderName}` : "", link: "/finance/planning/assets", action: "View" });
  });
  return items.sort((a, b) => a.rank - b.rank);
}

// ---------- profit split ----------

export function profitSplit(profit, split) {
  const payable = profit > 0 ? profit : 0;
  return split.map((s) => ({ ...s, amount: round((payable * (Number(s.pct) || 0)) / 100) }));
}

// ---------- AI context (only aggregates + recent entries; kept compact) ----------

export function buildFinanceAiContext(data, entries) {
  const now = new Date();
  const catName = Object.fromEntries(data.categories.map((c) => [c.id, c.name]));
  const accName = Object.fromEntries(data.accounts.map((a) => [a.id, a.name]));
  const ty = taxYearStart(now);
  const months = taxYearMonths(ty).filter((k) => k <= monthKeyOf(now));
  const prevMonths = taxYearMonths(ty - 1);
  const bal = accountBalances(data, entries);
  const d = (x) => (x ? toDate(x)?.toLocaleDateString("en-ZA") : undefined);
  const named = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [catName[k] || k, v]));

  const ctx = {
    today: now.toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    currency: "ZAR",
    taxYear: taxYearLabel(ty) + " (1 March to end February)",
    accounts: data.accounts.filter((a) => !a.archived).map((a) => ({ name: a.name, type: a.type, balance: bal.byId[a.id] })),
    totalAcrossAccounts: bal.total,
    monthlyProfitAndLoss: months.map((k) => ({ month: k, ...totals(inMonth(entries, k)) })),
    thisTaxYearByCategory: named(byCategory(inMonths(entries, months))),
    lastTaxYear: { label: taxYearLabel(ty - 1), ...totals(inMonths(entries, prevMonths)), byCategory: named(byCategory(inMonths(entries, prevMonths))) },
    budgetsThisMonth: budgetStatus(data, entries, monthKeyOf(now)).filter((b) => b.budget > 0).map((b) => ({ category: b.category.name, budget: b.budget, spent: b.spent, percentUsed: b.pct })),
    subscriptions: data.subscriptions.map((s) => ({ name: s.name, vendor: s.party || undefined, amount: s.amount, frequency: s.frequency, status: s.status, nextDue: d(s.nextDue), category: catName[s.categoryId], lastPaid: d(s.lastPaidAt) })),
    recurringIncome: data.recurring.map((s) => ({ name: s.name, from: s.party || undefined, amount: s.amount, frequency: s.frequency, status: s.status, nextDue: d(s.nextDue) })),
    incomeProjects: data.projects.map((p) => ({ name: p.name, client: p.clientName, status: p.status, expectedMonthly: p.expectedMonthly, earnedToDate: round(entries.filter((e) => e.incomeProjectId === p.id).reduce((s, e) => s + (e.reversalOf ? -e.amount : e.amount), 0)) })),
    commissionsOwed: data.commissions.filter((c) => c.status === "owed").map((c) => ({ client: c.clientName, project: c.projectName, amount: c.amount, due: d(c.dueDate) })),
    reimbursementsOwed: data.reimbursements.filter((r) => r.status === "owed").map((r) => ({ to: r.personName, amount: r.amount, for: r.description })),
    overdueInvoices: overdueInvoices(data).map((i) => ({ number: i.invoiceNumber, client: i.client, owing: i.owing, daysOverdue: i.daysOverdue })),
    assets: data.assets.map((a) => ({ name: a.name, type: a.type, holder: a.holderName || undefined, price: a.price, purchased: d(a.purchaseDate), warrantyEnds: d(a.warrantyEnd), status: a.status })),
    profitSplitShares: data.settings.split.map((s) => `${s.label} ${s.pct}%`).join(", "),
    closedMonths: data.locks.map((l) => l.id).sort(),
    recentTransactions: entries.slice(0, 80).map((e) => ({
      date: e.date.toLocaleDateString("en-ZA"), type: e.type, amount: e.amount, category: catName[e.categoryId], account: accName[e.accountId],
      description: e.description, party: e.party || undefined, reversal: e.reversalOf ? true : undefined, reversed: e.reversedBy ? true : undefined,
    })),
  };
  return JSON.stringify(ctx);
}

// ---------- dashboard helpers ----------

// All unpaid invoices (sent, not cancelled/draft), overdue or not.
export function outstandingInvoices(data) {
  const today = startOfDay();
  const clientById = Object.fromEntries(data.clients.map((c) => [c.id, c]));
  return data.invoices
    .filter((inv) => !["paid", "cancelled", "draft"].includes(inv.status))
    .map((inv) => {
      const due = toDate(inv.dueDate);
      return {
        ...inv, due, client: clientById[inv.clientId]?.companyName || "",
        owing: outstanding(inv.total, amountPaidForInvoice(data.payments, inv.id)),
        overdue: !!due && due < today,
        daysOverdue: due ? Math.round((today - startOfDay(due)) / DAY) : 0,
      };
    })
    .filter((i) => i.owing > 0)
    .sort((a, b) => (a.due || 0) - (b.due || 0));
}

// Money expected from clients in the next N days: invoices coming due + active retainers.
export function upcomingClientPayments(data, days = 30) {
  const today = startOfDay();
  const until = new Date(today.getTime() + (days + 1) * DAY);
  const inv = outstandingInvoices(data)
    .filter((i) => !i.overdue && i.due && i.due < until)
    .map((i) => ({ id: "inv-" + i.id, kind: "invoice", name: `Invoice ${i.invoiceNumber || ""}`.trim(), party: i.client, amount: i.owing, due: i.due }));
  const ret = data.recurring
    .filter((r) => r.status === "active")
    .map((r) => ({ id: "rec-" + r.id, kind: "retainer", name: r.name, party: r.party, amount: Number(r.amount) || 0, due: toDate(r.nextDue) }))
    .filter((r) => r.due && r.due >= today && r.due < until);
  return [...inv, ...ret].sort((a, b) => a.due - b.due);
}

// Entries for a period: "month" (with key), "year" (SA tax year containing key), "all".
export function entriesForPeriod(entries, period, monthKey) {
  if (period === "all") return entries;
  if (period === "year") {
    const [y, m] = monthKey.split("-").map(Number);
    return inMonths(entries, taxYearMonths(taxYearStart(new Date(y, m - 1, 1))));
  }
  return inMonth(entries, monthKey);
}
