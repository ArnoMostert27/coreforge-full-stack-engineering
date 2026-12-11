// src/main.jsx

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider } from "./context/AuthContext";
import { NotificationProvider } from "./context/NotificationContext";
import App from "./App.jsx";
import "./index.css";
import "./theme-glass.css";
import "./themes.css"; // command center themes — must stay the last stylesheet
import { applyTheme, getSavedTheme } from "./theme";

// Apply this person's saved theme before the first render.
applyTheme(getSavedTheme());

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AuthProvider>
      <NotificationProvider>
        <App />
      </NotificationProvider>
    </AuthProvider>
  </StrictMode>
);
// Installable app (PWA): register the service worker on the live site only.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((err) => console.error("Service worker failed:", err));
  });
}
