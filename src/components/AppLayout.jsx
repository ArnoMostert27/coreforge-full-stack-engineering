// src/components/AppLayout.jsx
// Persistent application shell: collapsible navigation rail + top bar + content.
// Nav items are filtered by the current user's role (UI-level restriction).
// V2: live alerts from NotificationContext —
//   • bell badge (pulses while anything is unread)
//   • unread counts on Chat and Notifications in the sidebar
//   • pop-up toasts (bottom-right) for every new message / activity

import { useState, useEffect } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { signOut } from "firebase/auth";
import { PanelLeftClose, PanelLeftOpen, LogOut, Search, Bell, Calendar, X, MessagesSquare, Sparkles, Download } from "lucide-react";
import { auth } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { NAV_SECTIONS } from "../navigation";
import { visibleForRole } from "../permissions";
import { initials } from "../utils/people";
import AiPanel from "./AiPanel";
import { useThemeLogo } from "../theme";
import { runDailyDoneTaskCleanup } from "../services/taskService";
import QuotaBanner from "./QuotaBanner";
import logo from "../assets/coreforge-logo-finance.png";
import mark from "../assets/coreforge-mark.png";
import "./AppLayout.css";

const TOAST_LABEL = {
  chat: "Chat",
  task: "Task",
  kanban: "Kanban",
  comm: "Task comms",
  project: "Project",
  milestone: "Milestone",
  meeting: "Meeting",
  minutes: "Minutes",
  calendar: "Calendar",
  idea: "Improvements",
  announcement: "Announcement",
};

function countLabel(n) {
  return n > 99 ? "99+" : String(n);
}

function AppLayout({ children }) {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const notifications = useNotifications();
  const [collapsed, setCollapsed] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const themeLogo = useThemeLogo(); // null on Ember → original logo

  // "Install app" (PWA): the browser tells us when CoreForge can be installed.
  const [installEvent, setInstallEvent] = useState(() => window.__cfInstall || null);
  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); window.__cfInstall = e; setInstallEvent(e); };
    const onInstalled = () => { window.__cfInstall = null; setInstallEvent(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  async function installApp() {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice.catch(() => null);
    window.__cfInstall = null;
    setInstallEvent(null);
  }

  const unreadActivity = notifications?.unreadActivity || 0;
  const chatUnread = notifications?.chatUnread || 0;
  const toasts = notifications?.toasts || [];

  // No role on record (or the profile failed to load) = normal user, never admin.
  const role = profile?.role || "developer";

  // Done tasks are deleted 30 days after completion. Runs once a day, admins only.
  useEffect(() => {
    if (profile?.role === "admin") runDailyDoneTaskCleanup(profile.fullName || profile.displayName || user?.email);
  }, [profile?.role, profile?.fullName, profile?.displayName, user?.email]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      navigate("/login", { replace: true });
    } catch (err) {
      console.error("Logout failed:", err);
    }
  };

  function openToast(t) {
    notifications.dismissToast(t.id);
    if (t.activityId) notifications.markRead(t.activityId).catch(() => {});
    navigate(t.link);
  }

  function badgeFor(to) {
    if (to === "/chat") return chatUnread;
    return 0;
  }

  return (
    <div className={"shell" + (collapsed ? " is-collapsed" : "")}>
      <div className="cf-backdrop" aria-hidden="true"><i className="cf-decal cf-decal-a" /><i className="cf-decal cf-decal-b" /></div>
      <aside className="shell-rail">
        <div className="shell-rail-head">
          <img src={themeLogo ? (collapsed ? themeLogo.mark : themeLogo.logo) : (collapsed ? mark : logo)} alt="Core Forge — We build. You grow." className={"shell-rail-logo" + (themeLogo ? " is-themed" : "")} />
          <button
            className="shell-rail-toggle"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
            title={collapsed ? "Expand" : "Collapse"}
          >
            {collapsed ? <PanelLeftOpen size={16} strokeWidth={1.75} /> : <PanelLeftClose size={16} strokeWidth={1.75} />}
          </button>
        </div>

        <nav className="shell-nav">
          {NAV_SECTIONS.map((group) => {
            const items = visibleForRole(role, group.items);
            if (items.length === 0) return null;
            return (
              <div className="shell-nav-group" key={group.section}>
                <div className="shell-nav-section">{group.section}</div>
                {items.map((item) => {
                  const Icon = item.icon;
                  const badge = badgeFor(item.to);
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={({ isActive }) => "shell-nav-item" + (isActive ? " is-active" : "") + (badge ? " has-badge" : "")}
                      title={badge ? item.label + " — " + badge + " unread" : item.label}
                    >
                      <span className="shell-nav-icon">
                        <Icon size={18} strokeWidth={1.75} />
                        {badge > 0 && <span className="shell-nav-icon-dot" />}
                      </span>
                      <span className="shell-nav-label">{item.label}</span>
                      {badge > 0 && <span className="shell-nav-count">{countLabel(badge)}</span>}
                      {!item.ready && <span className="shell-nav-dot" title="Coming soon" />}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="shell-main">
        <header className="shell-topbar">
          <div className="shell-topbar-title">CoreForge</div>

          <div className="shell-topbar-user">
            {installEvent && (
              <button className="shell-icon-btn" title="Install CoreForge as an app" onClick={installApp}><Download size={16} strokeWidth={1.75} /></button>
            )}
            <button className={"shell-ai-btn" + (aiOpen ? " is-open" : "")} onClick={() => setAiOpen((o) => !o)} title="Ask AI about anything in CoreForge">
              <Sparkles size={15} strokeWidth={2} /> Ask AI
            </button>
            <button className="shell-icon-btn" title="Calendar" onClick={() => navigate("/calendar")}><Calendar size={16} strokeWidth={1.75} /></button>
            <button className="shell-icon-btn" title="Search" onClick={() => navigate("/search")}><Search size={16} strokeWidth={1.75} /></button>

            <button
              className={"shell-icon-btn shell-chat-btn" + (chatUnread ? " is-alert" : "")}
              title={chatUnread ? chatUnread + " unread chat messages" : "Chat"}
              onClick={() => navigate("/chat")}
            >
              <MessagesSquare size={16} strokeWidth={1.75} />
              {chatUnread > 0 && <span className="shell-bell-badge">{countLabel(chatUnread)}</span>}
            </button>

            <button
              className={"shell-icon-btn shell-bell" + (unreadActivity ? " is-alert" : "")}
              title={unreadActivity ? unreadActivity + " unread notifications" : "Notifications"}
              onClick={() => navigate("/notifications")}
            >
              <Bell size={16} strokeWidth={1.75} />
              {unreadActivity > 0 && <span className="shell-bell-badge">{countLabel(unreadActivity)}</span>}
            </button>

            <span className="shell-user-email">{user?.email}</span>
            {profile?.role && <span className="shell-user-role">{profile.role}</span>}
            <button className="shell-logout" onClick={handleLogout}>
              <LogOut size={14} strokeWidth={1.75} />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <QuotaBanner />
        <main className="shell-content">{children}</main>
      </div>

      {aiOpen && <AiPanel onClose={() => setAiOpen(false)} />}

      {toasts.length > 0 && (
        <div className="cf-toasts" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={"cf-toast kind-" + t.kind + (t.mention ? " is-mention" : "")}
              onClick={() => openToast(t)}
            >
              <span className="cf-toast-avatar">{initials(t.who)}</span>
              <div className="cf-toast-body">
                <div className="cf-toast-top">
                  <span className="cf-toast-kind">{TOAST_LABEL[t.kind] || "Update"}</span>
                  <span className="cf-toast-open">Open →</span>
                </div>
                <div className="cf-toast-title">{t.title}</div>
                {t.body && <div className="cf-toast-text">{t.body}</div>}
              </div>
              <button
                className="cf-toast-close"
                title="Dismiss"
                onClick={(e) => {
                  e.stopPropagation();
                  notifications.dismissToast(t.id);
                }}
              >
                <X size={14} strokeWidth={2} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default AppLayout;
