// src/permissions.js
// Centralized, reusable role-based access map for CoreForge.
// Admin = full access.
//
// Role rule (Dec 2026): everyone starts as "developer" (normal user).
// Admins promote people to manager / marketing / admin. Nothing in the app ever
// defaults to admin; an unknown or missing role is treated as developer.
//
// Roles:
//   admin      — everything (Finance, Accounts, Administration, Security, all Settings)
//   manager    — business side + Rates + Leads
//   marketing  — leads, clients (full), contracts (view), work, knowledge
//   developer  — work, engineering, clients (view), knowledge (no Leads)
//
// /finance (incl. invoices & payments) is admins only.
// /rates is admins + managers.
// /leads is admins + managers + marketing (developers never see leads).
// /administration and /security are admins only (absent from every list).
// /accounts is open to everyone, but non-admins only see the entries an admin
// shared with them (read-only). Admins see and manage all of them.
//
// ProtectedRoute uses canOpenPath() so a hidden page can't be opened by typing
// its address. The Firestore rules enforce the same limits on the data itself.

// Routes every role can open (company-wide features).
// /settings is here for Appearance (themes). Company settings inside it are admins only.
const EVERYONE = [
  "/briefing",
  "/assistant",
  "/announcements",
  "/chat",
  "/improvements",
  "/rules-of-engagement",
  "/document-templates",
  "/calendar",
  "/notifications",
  "/search",
  "/workload",
  "/review",
  "/team",
  "/settings",
  "/accounts", // only entries shared with you; admins see all
  "/knowledge-base", // everyone reads + submits; admins approve
  "/minutes", // official meeting minutes: view all; only the minute-taker uploads
];

export const ROLE_ACCESS = {
  admin: "*", // all routes
  manager: [
    "/dashboard",
    "/leads",
    "/clients",
    "/contracts",
    "/meetings",
    "/documentation",
    "/decisions",
    "/rates", // rate cards, client rates, fixed costs (admins + managers)
    ...EVERYONE,
  ],
  marketing: [
    "/dashboard",
    "/leads", // full: add, edit, contact; delete is admins only
    "/clients", // full: add and edit clients
    "/contracts", // view only
    "/projects",
    "/tasks",
    "/kanban",
    "/milestones",
    "/meetings",
    "/documentation",
    "/decisions",
    ...EVERYONE,
  ],
  developer: [
    "/dashboard",
    "/projects",
    "/tasks",
    "/kanban",
    "/milestones",
    "/deployments",
    "/clients", // view only
    "/meetings", // every person adds their own meeting minutes
    "/documentation",
    "/decisions",
    ...EVERYONE,
  ],
};

// The role to use for a profile. Missing or unknown = developer, never admin.
export function roleOf(profile) {
  const role = profile?.role;
  return role && ROLE_ACCESS[role] ? role : "developer";
}

// Does the given role have access to a route?
export function canAccess(role, route) {
  const access = ROLE_ACCESS[role];
  if (!access) return false;
  if (access === "*") return true;
  return access.includes(route);
}

// Route check for a full address, e.g. "/finance/money/invoices" → "/finance".
export function canOpenPath(role, pathname) {
  const first = (pathname || "/").split("/").filter(Boolean)[0];
  if (!first) return true; // "/" redirects to the briefing
  return canAccess(role, "/" + first);
}

// ---- Actions inside pages (mirrored in the Firestore rules) ----

export function isAdminRole(role) {
  return role === "admin";
}

// Add and edit clients.
export function canEditClients(role) {
  return ["admin", "manager", "marketing"].includes(role);
}

// Add and edit contracts (marketing can view them).
export function canEditContracts(role) {
  return ["admin", "manager"].includes(role);
}

// Company-wide settings (company details, formats, notifications, density).
export function canEditCompanySettings(role) {
  return role === "admin";
}

// Filter a list of nav items by role (used by the navigation rail).
export function visibleForRole(role, items) {
  // Unknown role = normal user (developer). Never show everything by default.
  if (!role || !ROLE_ACCESS[role]) role = "developer";
  return items.filter((item) => canAccess(role, item.to));
}
