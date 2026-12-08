// src/components/QuotaBanner.jsx
// One clear message when Firebase's free daily read limit is used up,
// instead of scattered "could not load" errors on every page.

import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { QUOTA_EVENT } from "../utils/readCache";

function recentlyHit() {
  try {
    const at = Number(sessionStorage.getItem(QUOTA_EVENT) || 0);
    return at && Date.now() - at < 30 * 60 * 1000;
  } catch {
    return false;
  }
}

function QuotaBanner() {
  const [show, setShow] = useState(recentlyHit);
  useEffect(() => {
    const on = () => setShow(true);
    window.addEventListener(QUOTA_EVENT, on);
    return () => window.removeEventListener(QUOTA_EVENT, on);
  }, []);
  if (!show) return null;
  return (
    <div className="cf-quota" role="alert">
      <AlertTriangle size={16} />
      <span>
        <strong>Firebase's free daily read limit is used up.</strong> Data can't load until it resets, around 10:00 (SA time).
        Nothing is lost.
      </span>
      <button onClick={() => setShow(false)} aria-label="Dismiss"><X size={14} /></button>
    </div>
  );
}

export default QuotaBanner;
