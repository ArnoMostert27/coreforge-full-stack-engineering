// src/hooks/useEscape.js
// Run a callback when the Escape key is pressed (modals, drawers).
// Always calls the latest callback without re-adding the listener.

import { useEffect, useRef } from "react";

export function useEscape(onEscape) {
  const ref = useRef(onEscape);

  useEffect(() => {
    ref.current = onEscape;
  });

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") ref.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
