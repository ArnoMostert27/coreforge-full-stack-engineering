// src/finance/services/financeDb.js
// Every Finance read and write lives here.
//
// Ground rules (also enforced by the Firestore rules):
//   • Admins only.
//   • finTransactions are permanent: no edits, no deletes. Mistakes are fixed
//     with a reversing entry. The original only gets a "reversedBy" stamp.
//   • A month in finLocks is closed: nothing can be posted into it.
//   • Every write also writes a finAudit entry, in the same batch.

import {
  collection, doc, getDocs, writeBatch, serverTimestamp, Timestamp, query, orderBy, limit,
} from "firebase/firestore";
import { db } from "../../firebase";
import { listInvoices } from "../../services/invoiceService";
import { listPayments } from "../../services/paymentService";
import { listClients } from "../../services/clientService";
import { listProjects } from "../../services/projectService";
import { listUsers } from "../../services/userService";

export const COL = {
  accounts: "finAccounts",
  categories: "finCategories",
  transactions: "finTransactions",
  locks: "finLocks",
  audit: "finAudit",
  settings: "finSettings",
  expenses: "finExpenses",
  subscriptions: "finSubscriptions",
  recurring: "finRecurringIncome",
  projects: "finIncomeProjects",
  commissions: "finCommissions",
  reimbursements: "finReimbursements",
  assets: "finAssets",
};

// ---------- dates ----------

// "YYYY-MM-DD" → Timestamp at 12:00 local (keeps the day stable across time zones).
export function dayToTimestamp(day) {
  const d = new Date(day + "T12:00:00");
  return Timestamp.fromDate(d);
}

export function todayInput() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function dateToInput(d) {
  if (!d) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function monthKeyOf(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthKeyOfInput(day) {
  return day.slice(0, 7);
}

const STEP = { weekly: [0, 7], monthly: [1, 0], quarterly: [3, 0], yearly: [12, 0] };

// Move a due date forward by one period.
export function advanceDate(date, frequency) {
  const [months, days] = STEP[frequency] || STEP.monthly;
  const d = new Date(date.getTime());
  if (days) d.setDate(d.getDate() + days);
  if (months) {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + months);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
  }
  return d;
}

// ---------- default categories (fixed ids so seeding is safe to repeat) ----------

export const DEFAULT_CATEGORIES = [
  { id: "food", name: "Food", kind: "expense", order: 1 },
  { id: "stationery", name: "Stationery", kind: "expense", order: 2 },
  { id: "ai", name: "AI", kind: "expense", order: 3 },
  { id: "media", name: "Media (social media)", kind: "expense", order: 4 },
  { id: "tech", name: "Tech (mouse, keyboards…)", kind: "expense", order: 5 },
  { id: "systems", name: "Systems (MS Office…)", kind: "expense", order: 6 },
  { id: "hardware", name: "Hardware (PC parts, laptops)", kind: "expense", order: 7 },
  { id: "software", name: "Software", kind: "expense", order: 8 },
  { id: "fuel", name: "Fuel", kind: "expense", order: 9 },
  { id: "company", name: "Company (admin, fees)", kind: "expense", order: 10 },
  { id: "commission", name: "Commission", kind: "expense", order: 11 },
  { id: "other", name: "Other expense", kind: "expense", order: 12 },
  { id: "client-income", name: "Client income", kind: "income", order: 20 },
  { id: "retainer", name: "Retainers", kind: "income", order: 21 },
  { id: "other-income", name: "Other income", kind: "income", order: 22 },
];

export const DEFAULT_SPLIT = [
  { key: "company", label: "Company", pct: 25 },
  { key: "arno", label: "Arno", pct: 25 },
  { key: "ruan", label: "Ruan", pct: 25 },
  { key: "herbert", label: "Herbert", pct: 25 },
];

// ---------- reads ----------

async function all(name) {
  const snap = await getDocs(collection(db, name));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

const safe = (p, label) => p.catch((err) => { console.error("Finance load failed:", label, err); return []; });

export async function loadFinanceData() {
  const [
    accounts, categories, transactions, locks, settingsDocs, expenses, subscriptions, recurring,
    projects, commissions, reimbursements, assets, invoices, payments, clients, cfProjects, users,
  ] = await Promise.all([
    all(COL.accounts), all(COL.categories), all(COL.transactions), all(COL.locks), all(COL.settings),
    all(COL.expenses), all(COL.subscriptions), all(COL.recurring), all(COL.projects),
    all(COL.commissions), all(COL.reimbursements), all(COL.assets),
    safe(listInvoices(), "invoices"), safe(listPayments(), "payments"), safe(listClients(), "clients"),
    safe(listProjects(), "projects"), safe(listUsers(), "users"),
  ]);
  const config = settingsDocs.find((s) => s.id === "config") || {};
  return {
    accounts, categories, transactions, locks, expenses, subscriptions, recurring, projects,
    commissions, reimbursements, assets, invoices, payments, clients, cfProjects, users,
    settings: { paymentsAccountId: config.paymentsAccountId || "", split: config.split || DEFAULT_SPLIT },
  };
}

export async function loadAudit(max = 300) {
  const snap = await getDocs(query(collection(db, COL.audit), orderBy("at", "desc"), limit(max)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ---------- write helpers ----------

function audit(batch, actor, action, entity, entityId, summary) {
  batch.set(doc(collection(db, COL.audit)), {
    action, entity, entityId: entityId || null, summary,
    byEmail: actor.email, byName: actor.name || actor.email, at: serverTimestamp(),
  });
}

function stamp(actor) {
  return { createdByEmail: actor.email, createdByName: actor.name || actor.email, createdAt: serverTimestamp() };
}

export class LockedMonthError extends Error {
  constructor(key) {
    super(`${key} is closed. Post it in an open month instead.`);
    this.monthKey = key;
  }
}

// Adds a ledger transaction to a batch. Returns the new transaction id.
// tx: { day, type: in|out|transfer, amount, accountId, toAccountId?, categoryId?, description, party?, source, sourceId?, incomeProjectId? }
function addTx(batch, actor, lockedKeys, tx) {
  const key = monthKeyOfInput(tx.day);
  if (lockedKeys.has(key)) throw new LockedMonthError(key);
  const amount = Math.round(Number(tx.amount) * 100) / 100;
  if (!(amount > 0)) throw new Error("Amount must be more than R0.");
  if (!tx.accountId) throw new Error("Choose an account.");
  if (tx.type === "transfer" && (!tx.toAccountId || tx.toAccountId === tx.accountId)) throw new Error("Choose a different account to transfer to.");
  if (tx.type !== "transfer" && !tx.categoryId) throw new Error("Choose a category.");
  const ref = doc(collection(db, COL.transactions));
  batch.set(ref, {
    date: dayToTimestamp(tx.day),
    monthKey: key,
    type: tx.type,
    amount,
    accountId: tx.accountId,
    toAccountId: tx.type === "transfer" ? tx.toAccountId : null,
    categoryId: tx.type === "transfer" ? null : tx.categoryId,
    description: String(tx.description || "").trim(),
    party: String(tx.party || "").trim(),
    source: tx.source || "manual",
    sourceId: tx.sourceId || null,
    incomeProjectId: tx.incomeProjectId || null,
    reversalOf: tx.reversalOf || null,
    reversedBy: null,
    ...stamp(actor),
  });
  return ref.id;
}

function lockedSet(locks) {
  return new Set((locks || []).map((l) => l.id));
}

// ---------- transactions ----------

export async function postTransaction(actor, locks, tx) {
  const batch = writeBatch(db);
  const id = addTx(batch, actor, lockedSet(locks), { ...tx, source: "manual" });
  audit(batch, actor, "create", "transaction", id, `${tx.type === "in" ? "Money in" : tx.type === "out" ? "Money out" : "Transfer"} R${Number(tx.amount).toFixed(2)} — ${tx.description || "no description"}`);
  await batch.commit();
  return id;
}

// Reverse a transaction: posts the opposite entry today and stamps the original.
// Linked records (expense, commission, reimbursement) are rolled back to match.
export async function reverseTransaction(actor, locks, original, reason, data) {
  if (original.reversedBy) throw new Error("This transaction has already been reversed.");
  if (original.reversalOf) throw new Error("A reversing entry can't be reversed. Post a new transaction instead.");
  const batch = writeBatch(db);
  const opposite = original.type === "in" ? "out" : original.type === "out" ? "in" : "transfer";
  const id = addTx(batch, actor, lockedSet(locks), {
    day: todayInput(),
    type: opposite,
    amount: original.amount,
    accountId: original.type === "transfer" ? original.toAccountId : original.accountId,
    toAccountId: original.type === "transfer" ? original.accountId : null,
    categoryId: original.categoryId,
    description: `Reversal: ${original.description || "transaction"}${reason ? ` (${reason})` : ""}`,
    party: original.party,
    source: "reversal",
    sourceId: original.id,
    incomeProjectId: original.incomeProjectId,
    reversalOf: original.id,
  });
  batch.update(doc(db, COL.transactions, original.id), { reversedBy: id, reversedAt: serverTimestamp() });

  if (original.source === "expense" && original.sourceId) {
    batch.update(doc(db, COL.expenses, original.sourceId), { status: "reversed", updatedAt: serverTimestamp() });
  }
  if (original.source === "commission" && original.sourceId) {
    batch.update(doc(db, COL.commissions, original.sourceId), { status: "owed", paidTxId: null, paidAt: null });
  }
  if (original.source === "reimbursement" && original.sourceId) {
    batch.update(doc(db, COL.reimbursements, original.sourceId), { status: "owed", paidTxId: null, paidAt: null });
    const r = (data?.reimbursements || []).find((x) => x.id === original.sourceId);
    if (r?.expenseId) batch.update(doc(db, COL.expenses, r.expenseId), { status: "owed", updatedAt: serverTimestamp() });
  }
  audit(batch, actor, "reverse", "transaction", original.id, `Reversed R${Number(original.amount).toFixed(2)} — ${original.description || "transaction"}${reason ? ` · reason: ${reason}` : ""}`);
  await batch.commit();
  return id;
}

// ---------- accounts ----------

export async function saveAccount(actor, account) {
  const batch = writeBatch(db);
  const ref = account.id ? doc(db, COL.accounts, account.id) : doc(collection(db, COL.accounts));
  const data = {
    name: account.name.trim(),
    type: account.type || "bank",
    number: String(account.number || "").trim(),
    openingBalance: Number(account.openingBalance) || 0,
    archived: !!account.archived,
    updatedAt: serverTimestamp(),
  };
  if (account.id) batch.update(ref, data);
  else batch.set(ref, { ...data, ...stamp(actor) });
  audit(batch, actor, account.id ? "update" : "create", "account", ref.id, `${account.id ? "Updated" : "Added"} account ${data.name}`);
  await batch.commit();
}

// ---------- categories ----------

export async function seedDefaultCategories(actor, existing) {
  const have = new Set(existing.map((c) => c.id));
  const missing = DEFAULT_CATEGORIES.filter((c) => !have.has(c.id));
  if (!missing.length) return 0;
  const batch = writeBatch(db);
  missing.forEach((c) => batch.set(doc(db, COL.categories, c.id), { name: c.name, kind: c.kind, order: c.order, monthlyBudget: 0, archived: false, system: true, ...stamp(actor) }));
  audit(batch, actor, "create", "category", null, `Set up ${missing.length} default categories`);
  await batch.commit();
  return missing.length;
}

export async function saveCategory(actor, cat) {
  const batch = writeBatch(db);
  const ref = cat.id ? doc(db, COL.categories, cat.id) : doc(collection(db, COL.categories));
  const data = { name: cat.name.trim(), kind: cat.kind || "expense", order: Number(cat.order) || 50, monthlyBudget: Number(cat.monthlyBudget) || 0, archived: !!cat.archived, updatedAt: serverTimestamp() };
  if (cat.id) batch.update(ref, data);
  else batch.set(ref, { ...data, system: false, ...stamp(actor) });
  audit(batch, actor, cat.id ? "update" : "create", "category", ref.id, `${cat.id ? "Updated" : "Added"} category ${data.name}`);
  await batch.commit();
}

export async function setBudget(actor, cat, monthlyBudget) {
  const batch = writeBatch(db);
  batch.update(doc(db, COL.categories, cat.id), { monthlyBudget: Number(monthlyBudget) || 0, updatedAt: serverTimestamp() });
  audit(batch, actor, "update", "budget", cat.id, `Budget for ${cat.name} set to R${(Number(monthlyBudget) || 0).toFixed(2)} a month`);
  await batch.commit();
}

// ---------- settings ----------

export async function saveSettings(actor, settings) {
  const batch = writeBatch(db);
  batch.set(doc(db, COL.settings, "config"), { ...settings, updatedAt: serverTimestamp(), updatedByEmail: actor.email }, { merge: true });
  audit(batch, actor, "update", "settings", "config", "Updated finance settings");
  await batch.commit();
}

// ---------- month lock (permanent) ----------

export async function lockMonth(actor, key) {
  const batch = writeBatch(db);
  batch.set(doc(db, COL.locks, key), { lockedByEmail: actor.email, lockedByName: actor.name || actor.email, lockedAt: serverTimestamp() });
  audit(batch, actor, "lock", "month", key, `Closed ${key}`);
  await batch.commit();
}

// ---------- expenses ----------

// e: { day, description, supplier, amount, categoryId, paidWith: account|personal, accountId, personEmail, personName, notes, asset?: {...} }
export async function createExpense(actor, locks, e) {
  if (!String(e.description || "").trim()) throw new Error("Add a description.");
  if (!e.categoryId) throw new Error("Choose a category.");
  if (!(Number(e.amount) > 0)) throw new Error("Amount must be more than R0.");
  const batch = writeBatch(db);
  const ref = doc(collection(db, COL.expenses));
  const personal = e.paidWith === "personal";
  let transactionId = null;
  let reimbursementId = null;
  if (personal) {
    if (!e.personEmail) throw new Error("Choose who paid.");
    const rRef = doc(collection(db, COL.reimbursements));
    reimbursementId = rRef.id;
    batch.set(rRef, {
      personEmail: e.personEmail, personName: e.personName, description: e.description.trim(), amount: Number(e.amount),
      categoryId: e.categoryId, date: dayToTimestamp(e.day), status: "owed", expenseId: ref.id, paidTxId: null, paidAt: null, ...stamp(actor),
    });
  } else {
    transactionId = addTx(batch, actor, lockedSet(locks), {
      day: e.day, type: "out", amount: e.amount, accountId: e.accountId, categoryId: e.categoryId,
      description: e.description, party: e.supplier, source: "expense", sourceId: ref.id,
    });
  }
  let assetId = null;
  if (e.asset) {
    const aRef = doc(collection(db, COL.assets));
    assetId = aRef.id;
    batch.set(aRef, assetData({ ...e.asset, name: e.asset.name || e.description, purchaseDay: e.day, price: e.amount, supplier: e.supplier, expenseId: ref.id }, actor, true));
  }
  batch.set(ref, {
    date: dayToTimestamp(e.day), monthKey: monthKeyOfInput(e.day), description: e.description.trim(), supplier: (e.supplier || "").trim(),
    amount: Math.round(Number(e.amount) * 100) / 100, categoryId: e.categoryId, paidWith: personal ? "personal" : "account",
    accountId: personal ? null : e.accountId, personEmail: personal ? e.personEmail : null, personName: personal ? e.personName : null,
    status: personal ? "owed" : "posted", transactionId, reimbursementId, assetId, notes: (e.notes || "").trim(), ...stamp(actor),
  });
  audit(batch, actor, "create", "expense", ref.id, `Expense R${Number(e.amount).toFixed(2)} — ${e.description}${personal ? ` (paid by ${e.personName}, owed back)` : ""}`);
  await batch.commit();
}

export async function updateExpenseNotes(actor, expense, notes) {
  const batch = writeBatch(db);
  batch.update(doc(db, COL.expenses, expense.id), { notes: notes.trim(), updatedAt: serverTimestamp() });
  audit(batch, actor, "update", "expense", expense.id, `Notes updated on ${expense.description}`);
  await batch.commit();
}

// ---------- subscriptions & recurring income ----------

export async function saveRecurring(actor, colName, item) {
  const batch = writeBatch(db);
  const ref = item.id ? doc(db, colName, item.id) : doc(collection(db, colName));
  const data = {
    name: item.name.trim(), party: (item.party || "").trim(), amount: Number(item.amount) || 0,
    categoryId: item.categoryId, accountId: item.accountId, frequency: item.frequency || "monthly",
    nextDue: dayToTimestamp(item.nextDueDay), startDate: item.startDay ? dayToTimestamp(item.startDay) : null,
    status: item.status || "active", notes: (item.notes || "").trim(), incomeProjectId: item.incomeProjectId || null, updatedAt: serverTimestamp(),
  };
  if (!data.name) throw new Error("Add a name.");
  if (!(data.amount > 0)) throw new Error("Amount must be more than R0.");
  if (item.id) batch.update(ref, data);
  else batch.set(ref, { ...data, lastPaidAt: null, ...stamp(actor) });
  const label = colName === COL.subscriptions ? "subscription" : "recurring income";
  audit(batch, actor, item.id ? "update" : "create", label, ref.id, `${item.id ? "Updated" : "Added"} ${label} ${data.name} (R${data.amount.toFixed(2)} ${data.frequency})`);
  await batch.commit();
}

export async function deleteRecurring(actor, colName, item) {
  const batch = writeBatch(db);
  batch.delete(doc(db, colName, item.id));
  audit(batch, actor, "delete", colName === COL.subscriptions ? "subscription" : "recurring income", item.id, `Removed ${item.name} (past payments stay in the ledger)`);
  await batch.commit();
}

// Mark a subscription paid / recurring income received: posts the transaction and moves nextDue forward.
export async function settleRecurring(actor, locks, colName, item, { day, amount, accountId }) {
  const isSub = colName === COL.subscriptions;
  const batch = writeBatch(db);
  addTx(batch, actor, lockedSet(locks), {
    day, type: isSub ? "out" : "in", amount: amount || item.amount, accountId: accountId || item.accountId,
    categoryId: item.categoryId, description: `${item.name}${isSub ? " subscription" : ""}`, party: item.party,
    source: isSub ? "subscription" : "recurring-income", sourceId: item.id, incomeProjectId: item.incomeProjectId || null,
  });
  const due = item.nextDue?.toDate ? item.nextDue.toDate() : new Date();
  batch.update(doc(db, colName, item.id), { nextDue: Timestamp.fromDate(advanceDate(due, item.frequency)), lastPaidAt: dayToTimestamp(day) });
  audit(batch, actor, isSub ? "pay" : "receive", isSub ? "subscription" : "recurring income", item.id, `${item.name}: R${Number(amount || item.amount).toFixed(2)} ${isSub ? "paid" : "received"}`);
  await batch.commit();
}

// ---------- income projects ----------

export async function saveIncomeProject(actor, p) {
  const batch = writeBatch(db);
  const ref = p.id ? doc(db, COL.projects, p.id) : doc(collection(db, COL.projects));
  const data = { name: p.name.trim(), clientName: (p.clientName || "").trim(), expectedMonthly: Number(p.expectedMonthly) || 0, notes: (p.notes || "").trim(), updatedAt: serverTimestamp() };
  if (!data.name) throw new Error("Add a project name.");
  if (p.id) batch.update(ref, data);
  else batch.set(ref, { ...data, status: "active", startedAt: serverTimestamp(), stoppedAt: null, log: [{ action: "started", at: Timestamp.now(), byName: actor.name || actor.email }], ...stamp(actor) });
  audit(batch, actor, p.id ? "update" : "create", "income project", ref.id, `${p.id ? "Updated" : "Started"} income project ${data.name}`);
  await batch.commit();
}

export async function setIncomeProjectStatus(actor, p, status, note) {
  const batch = writeBatch(db);
  const log = [...(p.log || []), { action: status === "active" ? "restarted" : "stopped", at: Timestamp.now(), byName: actor.name || actor.email, note: note || "" }];
  batch.update(doc(db, COL.projects, p.id), { status, stoppedAt: status === "stopped" ? serverTimestamp() : null, log, updatedAt: serverTimestamp() });
  audit(batch, actor, status === "active" ? "restart" : "stop", "income project", p.id, `${status === "active" ? "Restarted" : "Stopped"} ${p.name}${note ? ` — ${note}` : ""}`);
  await batch.commit();
}

export async function logProjectIncome(actor, locks, p, { day, amount, accountId, description }) {
  const batch = writeBatch(db);
  addTx(batch, actor, lockedSet(locks), {
    day, type: "in", amount, accountId, categoryId: "client-income", description: description || `${p.name} income`,
    party: p.clientName, source: "income-project", sourceId: p.id, incomeProjectId: p.id,
  });
  audit(batch, actor, "receive", "income project", p.id, `${p.name}: R${Number(amount).toFixed(2)} received`);
  await batch.commit();
}

// ---------- commissions (we pay clients) ----------

export async function saveCommission(actor, c) {
  const batch = writeBatch(db);
  const ref = c.id ? doc(db, COL.commissions, c.id) : doc(collection(db, COL.commissions));
  const amount = c.basis === "percent" ? Math.round((Number(c.baseAmount) || 0) * (Number(c.percent) || 0)) / 100 : Number(c.amount) || 0;
  const data = {
    clientName: c.clientName.trim(), clientId: c.clientId || null, projectName: (c.projectName || "").trim(), basis: c.basis || "fixed",
    percent: c.basis === "percent" ? Number(c.percent) || 0 : null, baseAmount: c.basis === "percent" ? Number(c.baseAmount) || 0 : null,
    amount, dueDate: c.dueDay ? dayToTimestamp(c.dueDay) : null, notes: (c.notes || "").trim(), updatedAt: serverTimestamp(),
  };
  if (!data.clientName) throw new Error("Choose the client.");
  if (!(amount > 0)) throw new Error("Commission must be more than R0.");
  if (c.id) batch.update(ref, data);
  else batch.set(ref, { ...data, status: "owed", paidTxId: null, paidAt: null, ...stamp(actor) });
  audit(batch, actor, c.id ? "update" : "create", "commission", ref.id, `Commission R${amount.toFixed(2)} owed to ${data.clientName}`);
  await batch.commit();
}

export async function payCommission(actor, locks, c, { day, accountId }) {
  const batch = writeBatch(db);
  const txId = addTx(batch, actor, lockedSet(locks), {
    day, type: "out", amount: c.amount, accountId, categoryId: "commission",
    description: `Commission to ${c.clientName}${c.projectName ? ` (${c.projectName})` : ""}`, party: c.clientName, source: "commission", sourceId: c.id,
  });
  batch.update(doc(db, COL.commissions, c.id), { status: "paid", paidTxId: txId, paidAt: dayToTimestamp(day) });
  audit(batch, actor, "pay", "commission", c.id, `Paid commission R${Number(c.amount).toFixed(2)} to ${c.clientName}`);
  await batch.commit();
}

export async function deleteOwed(actor, colName, item, label) {
  if (item.status !== "owed") throw new Error("Only unpaid items can be removed.");
  const batch = writeBatch(db);
  batch.delete(doc(db, colName, item.id));
  if (colName === COL.reimbursements && item.expenseId) batch.update(doc(db, COL.expenses, item.expenseId), { status: "cancelled", updatedAt: serverTimestamp() });
  audit(batch, actor, "delete", label, item.id, `Removed unpaid ${label}: R${Number(item.amount).toFixed(2)}`);
  await batch.commit();
}

// ---------- reimbursements (owed back to a team member) ----------

export async function createReimbursement(actor, r) {
  const batch = writeBatch(db);
  const ref = doc(collection(db, COL.reimbursements));
  if (!r.personEmail) throw new Error("Choose who paid.");
  if (!(Number(r.amount) > 0)) throw new Error("Amount must be more than R0.");
  batch.set(ref, {
    personEmail: r.personEmail, personName: r.personName, description: r.description.trim(), amount: Number(r.amount),
    categoryId: r.categoryId, date: dayToTimestamp(r.day), status: "owed", expenseId: null, paidTxId: null, paidAt: null, ...stamp(actor),
  });
  audit(batch, actor, "create", "reimbursement", ref.id, `R${Number(r.amount).toFixed(2)} owed to ${r.personName} — ${r.description}`);
  await batch.commit();
}

export async function payReimbursement(actor, locks, r, { day, accountId }) {
  const batch = writeBatch(db);
  const txId = addTx(batch, actor, lockedSet(locks), {
    day, type: "out", amount: r.amount, accountId, categoryId: r.categoryId || "other",
    description: `${r.description} (paid back to ${r.personName})`, party: r.personName, source: "reimbursement", sourceId: r.id,
  });
  batch.update(doc(db, COL.reimbursements, r.id), { status: "paid", paidTxId: txId, paidAt: dayToTimestamp(day) });
  if (r.expenseId) batch.update(doc(db, COL.expenses, r.expenseId), { status: "reimbursed", transactionId: txId, updatedAt: serverTimestamp() });
  audit(batch, actor, "pay", "reimbursement", r.id, `Paid back R${Number(r.amount).toFixed(2)} to ${r.personName}`);
  await batch.commit();
}

// ---------- assets & warranties ----------

function assetData(a, actor, isNew) {
  const data = {
    name: (a.name || "").trim(), type: a.type || "laptop", serial: (a.serial || "").trim(), model: (a.model || "").trim(),
    purchaseDate: a.purchaseDay ? dayToTimestamp(a.purchaseDay) : null, price: Number(a.price) || 0, supplier: (a.supplier || "").trim(),
    holderEmail: a.holderEmail || "", holderName: a.holderName || "", location: (a.location || "").trim(),
    warrantyEnd: a.warrantyEndDay ? dayToTimestamp(a.warrantyEndDay) : null, warrantyProvider: (a.warrantyProvider || "").trim(),
    warrantyRef: (a.warrantyRef || "").trim(), warrantyNotes: (a.warrantyNotes || "").trim(), documentUrl: (a.documentUrl || "").trim(),
    condition: a.condition || "good", status: a.status || "active", expenseId: a.expenseId || null, notes: (a.notes || "").trim(),
    updatedAt: serverTimestamp(),
  };
  return isNew ? { ...data, ...stamp(actor) } : data;
}

export async function saveAsset(actor, a) {
  if (!String(a.name || "").trim()) throw new Error("Add the asset name.");
  const batch = writeBatch(db);
  const ref = a.id ? doc(db, COL.assets, a.id) : doc(collection(db, COL.assets));
  if (a.id) batch.update(ref, assetData(a, actor, false));
  else batch.set(ref, assetData(a, actor, true));
  audit(batch, actor, a.id ? "update" : "create", "asset", ref.id, `${a.id ? "Updated" : "Added"} asset ${a.name}${a.holderName ? ` (with ${a.holderName})` : ""}`);
  await batch.commit();
}
