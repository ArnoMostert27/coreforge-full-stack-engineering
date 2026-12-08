// src/hooks/useActor.js
// The signed-in person as { email, name, role, uid } for logging and notifying.

import { useAuth } from "../context/AuthContext";
import { emailKey } from "../utils/people";

export function useActor() {
  const { user, profile } = useAuth();
  const email = emailKey(user?.email);
  return {
    uid: user?.uid || null,
    email,
    name: profile?.fullName || profile?.displayName || email.split("@")[0] || "Someone",
    role: profile?.role || "admin",
  };
}
