// src/hooks/useActor.js
// The signed-in person as { email, name, role, uid } for logging and notifying.
// Memoised: the same object is returned until uid/email/name/role actually change,
// so it is safe to use in React dependency lists (no reload loops).

import { useMemo } from "react";
import { useAuth } from "../context/AuthContext";
import { emailKey } from "../utils/people";

export function useActor() {
  const { user, profile } = useAuth();
  const uid = user?.uid || null;
  const email = emailKey(user?.email);
  const name = profile?.fullName || profile?.displayName || email.split("@")[0] || "Someone";
  // No role on record (or the profile failed to load) = normal user, never admin.
  const role = profile?.role || "developer";
  return useMemo(() => ({ uid, email, name, role }), [uid, email, name, role]);
}
