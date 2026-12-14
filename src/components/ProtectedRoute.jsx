// src/components/ProtectedRoute.jsx
// 1. Must be signed in (otherwise → login, remembering the page).
// 2. Must have a role that may open this page (otherwise → Daily Briefing).
//    Hiding a menu item is not enough: typing /administration or /finance into
//    the address bar is blocked here too. Firestore rules protect the data.

import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { roleOf, canOpenPath } from "../permissions";

function ProtectedRoute({ children }) {
  const { user, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--cf-text-dim)",
          fontFamily: "var(--cf-font-mono)",
          fontSize: "12px",
          letterSpacing: "1px",
        }}
      >
        LOADING…
      </div>
    );
  }

  if (!user) {
    // Keep the page they were opening (e.g. an email link) so login can return there.
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  // Missing or unknown role = developer, never admin.
  const role = roleOf(profile);
  if (!canOpenPath(role, location.pathname)) {
    return <Navigate to="/briefing" replace />;
  }

  return children;
}

export default ProtectedRoute;
