// src/components/ProtectedRoute.jsx

import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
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

  return children;
}

export default ProtectedRoute;