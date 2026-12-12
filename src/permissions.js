// src/permissions.js
// Centralized, reusable role-based access map for CoreForge.
// UI-level only (per locked spec). Admin = full access.
//
// Role rule (Dec 2026): everyone starts as "developer" (normal user).
// Admins promote people to manager / admin in Administration. Nothing in the
// app ever defaults to admin; an unknown or missing role is treated as developer.
//
// /finance (incl. invoices & payments) is admins only.
// /rates is admins + managers.
// /accounts (the credential vault) is deliberately absent from the manager and
// developer lists — admins only. Mirror this in your Firestore security rules;
// this map does not protect the data on its own.

// Routes every role can open (V2 company-wide features).
const EVERYONE = ["/briefing", "/assistant", "/announcements", "/chat", "/improvements", "/rules-of-engagement", "/document-templates", "/calendar", "/notifications", "/search", "/workload", "/review"];

export const ROLE_ACCESS = {
  admin: "*", // all routes
  manager: [
    "/dashboard",
    "/clients",
    "/contracts",
    "/meetings",
    "/documentation",
    "/decisions",
    "/announcements",
    "/rates", // rate cards, client rates, fixed costs (admins + managers)
    ...EVERYONE,
  ],
  developer: [
    "/dashboard",
    "/projects",
    "/tasks",
    "/deployments",
    "/documentation",
    "/meetings", // V2: every person adds their own meeting minutes
    ...EVERYONE,
  ],
};

// Does the given role have access to a route?
export function canAccess(role, route) {
  const access = ROLE_ACCESS[role];
  if (!access) return false;
  if (access === "*") return true;
  return access.includes(route);
}

// Filter a list of nav items by role (used by the navigation rail).
export function visibleForRole(role, items) {
  // Unknown role = normal user (developer). Never show everything by default.
  if (!role || !ROLE_ACCESS[role]) role = "developer";
  return items.filter((item) => canAccess(role, item.to));
}
