// src/finance/components/useAction.js

import { useState } from "react";
import { useFinance } from "../context/useFinance";

// Runs an async write, shows its error, then reloads finance data.
export function useAction() {
  const { reload } = useFinance();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(fn, after) {
    setBusy(true);
    setError("");
    try {
      await fn();
      await reload();
      if (after) after();
    } catch (err) {
      console.error(err);
      setError(err.code === "permission-denied" ? "Not allowed. The month may be closed, or the Finance rules aren't published." : err.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}

