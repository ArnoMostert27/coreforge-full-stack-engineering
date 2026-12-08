// src/finance/context/FinanceContext.jsx
// Loads all finance data once for the Finance app and shares it with every page.
// After any write, pages call reload() so balances and reports stay in step.

import { useEffect, useMemo, useState, useCallback } from "react";
import { FinanceContext } from "./financeContextObject";
import { useActor } from "../../hooks/useActor";
import { loadFinanceData, seedDefaultCategories } from "../services/financeDb";
import { ledger } from "../services/financeCalc";

export function FinanceProvider({ children }) {
  const actor = useActor();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchAll = useCallback(() => {
    return loadFinanceData()
      .then(async (d) => {
        // First visit: create the default categories (safe to repeat).
        if (!d.categories.length) {
          await seedDefaultCategories(actor, d.categories);
          d = await loadFinanceData();
        }
        setData(d);
        setError("");
      })
      .catch((err) => {
        console.error(err);
        setError("Could not load finance data. Check that the Finance Firestore rules are published and that you're an admin.");
      })
      .finally(() => setLoading(false));
  }, [actor]);

  useEffect(() => {
    if (actor.email) fetchAll();
  }, [actor.email, fetchAll]);

  const value = useMemo(() => {
    if (!data) return { data: null, loading, error, reload: fetchAll, actor };
    const entries = ledger(data);
    const cat = Object.fromEntries(data.categories.map((c) => [c.id, c]));
    const acc = Object.fromEntries(data.accounts.map((a) => [a.id, a]));
    const lockedKeys = new Set(data.locks.map((l) => l.id));
    const people = (() => {
      const seen = new Map();
      data.users.forEach((u) => {
        const email = String(u.email || "").toLowerCase();
        if (!email) return;
        const name = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.displayName || email;
        if (!seen.has(email) || name.includes(" ")) seen.set(email, { email, name });
      });
      return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
    })();
    const activeAccounts = data.accounts.filter((a) => !a.archived).sort((a, b) => a.name.localeCompare(b.name));
    const sortCats = (list) => list.filter((c) => !c.archived).sort((a, b) => (a.order || 50) - (b.order || 50));
    return {
      data, entries, loading, error, reload: fetchAll, actor, cat, acc, lockedKeys, people, activeAccounts,
      expenseCats: sortCats(data.categories.filter((c) => c.kind !== "income")),
      incomeCats: sortCats(data.categories.filter((c) => c.kind !== "expense")),
    };
  }, [data, loading, error, fetchAll, actor]);

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

