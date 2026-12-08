// src/services/paymentService.js
// Firestore operations for Payments + invoice settlement recalculation.

import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { inputValueToTimestamp } from "../utils/dates";
import { settledStatus } from "../utils/payment";

const paymentsRef = collection(db, "payments");

export async function listPayments() {
  const q = query(paymentsRef, orderBy("createdAt", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Recalculate a single invoice's status from all its payments.
async function recalcInvoice(invoiceId) {
  if (!invoiceId) return;

  const invoiceRef = doc(db, "invoices", invoiceId);
  const invoiceSnap = await getDoc(invoiceRef);
  if (!invoiceSnap.exists()) return;

  const invoice = invoiceSnap.data();

  // Sum payments for this invoice.
  const q = query(paymentsRef, where("invoiceId", "==", invoiceId));
  const snap = await getDocs(q);
  const paid = snap.docs.reduce(
    (sum, d) => sum + (Number(d.data().amount) || 0),
    0
  );

  const newStatus = settledStatus(invoice.status, invoice.total, paid);

  if (newStatus !== invoice.status) {
    await updateDoc(invoiceRef, {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function createPayment(data, recordedBy) {
  const docRef = await addDoc(paymentsRef, {
    invoiceId: data.invoiceId || null,
    clientId: data.clientId || null,
    amount: Number(data.amount) || 0,
    currency: data.currency || "ZAR",
    paymentDate: inputValueToTimestamp(data.paymentDate),
    method: data.method || "",
    reference: data.reference.trim(),
    notes: data.notes.trim(),
    recordedBy: recordedBy || null,
    createdAt: serverTimestamp(),
  });

  await recalcInvoice(data.invoiceId);
  return docRef.id;
}

// Payments count as income in the Finance app, so:
//   • a payment in a closed (locked) month can't be deleted
//   • every delete is written to the Finance audit trail
export async function deletePayment(id, actor) {
  // Read the payment first so we know which invoice to recalc.
  const ref = doc(db, "payments", id);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const p = snap.data();
  const when = p.paymentDate?.toDate ? p.paymentDate.toDate() : null;
  if (when) {
    const key = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, "0")}`;
    const lock = await getDoc(doc(db, "finLocks", key));
    if (lock.exists()) {
      const err = new Error(`${key} is closed in Finance, so this payment can't be deleted. Record a correcting entry in the current month instead.`);
      err.code = "month-closed";
      throw err;
    }
  }

  await deleteDoc(ref);
  await recalcInvoice(p.invoiceId || null);
  try {
    await addDoc(collection(db, "finAudit"), {
      action: "delete", entity: "payment", entityId: id,
      summary: `Deleted invoice payment of R${Number(p.amount || 0).toFixed(2)}${p.reference ? " (" + p.reference + ")" : ""}`,
      byEmail: actor?.email || "", byName: actor?.name || actor?.email || "", at: serverTimestamp(),
    });
  } catch (e) {
    console.error("Audit log for payment delete failed:", e);
  }
}