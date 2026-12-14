// src/pages/Notifications.jsx
// Two feeds:
//   Activity  — live, event-based: what people did (task moved, comm posted,
//               minutes added, approval needed, mention…), each with a short
//               description. Read state is per person.
//   Reminders — derived from data: tasks due, overdue invoices, upcoming
//               meetings, deployments, announcements (unchanged from V1).

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import { useAuth } from "../context/AuthContext";
import {
  loadNotifications,
  dismissNotification,
} from "../services/notificationService";
import { useNotifications } from "../context/NotificationContext";
import { toDisplay } from "../utils/dates";
import { initials } from "../utils/people";
import "./Notifications.css";

const TYPE_LABEL = {
  task: "Task",
  kanban: "Kanban",
  comm: "Task comms",
  project: "Project",
  milestone: "Milestone",
  meeting: "Meeting",
  minutes: "Minutes",
  calendar: "Calendar",
  idea: "Improvements",
  chat: "Chat",
  announcement: "Announcement",
  knowledge: "Knowledge Base",
};

function ago(date) {
  if (!date) return "";
  const s = Math.floor((Date.now() - date.getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return m + "m ago";
  const h = Math.floor(m / 60);
  if (h < 24) return h + "h ago";
  const d = Math.floor(h / 24);
  if (d < 7) return d + "d ago";
  return toDisplay(date);
}

function Notifications() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [tab, setTab] = useState("activity");

  const hub = useNotifications();
  const activity = hub?.activity || [];
  const activityLoading = !hub?.activityLoaded;
  const activityError = hub?.activityError || "";
  const [unreadOnly, setUnreadOnly] = useState(false);

  const [notifs, setNotifs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showRead, setShowRead] = useState(false);

  // ---- activity (live, from the app-wide hub) ----
  async function openActivity(n) {
    if (!n.read) hub.markRead(n.id).catch((err) => console.error(err));
    navigate(n.link || "/dashboard");
  }

  async function readOne(e, n) {
    e.stopPropagation();
    try {
      await hub.markRead(n.id);
    } catch (err) {
      console.error(err);
    }
  }

  async function readAll() {
    try {
      await hub.markAllRead();
    } catch (err) {
      console.error(err);
    }
  }

  // ---- reminders (derived) ----
  async function load() {
    setLoading(true);
    setError("");
    try {
      setNotifs(await loadNotifications(user?.uid));
    } catch (err) {
      console.error(err);
      setError("Could not load reminders.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  async function handleDismiss(notifId) {
    setNotifs((prev) => prev.map((n) => (n.id === notifId ? { ...n, read: true } : n)));
    try {
      await dismissNotification(user?.uid, notifId);
    } catch (err) {
      console.error(err);
    }
  }

  const activityUnread = hub?.unreadActivity || 0;
  const visibleActivity = unreadOnly ? activity.filter((n) => !n.read) : activity;
  const visible = notifs.filter((n) => (showRead ? true : !n.read));
  const unreadCount = notifs.filter((n) => !n.read).length;

  return (
    <AppLayout>
      <div className="ntf-head">
        <div className="page-title">Notifications</div>
        <div className="ntf-controls">
          {tab === "activity" ? (
            <>
              <span className="ntf-count">{activityUnread} unread</span>
              <button className="ntf-toggle" onClick={() => setUnreadOnly((s) => !s)}>
                {unreadOnly ? "Show all" : "Unread only"}
              </button>
              {activityUnread > 0 && (
                <button className="ntf-toggle" onClick={readAll}>Mark all read</button>
              )}
            </>
          ) : (
            <>
              <span className="ntf-count">{unreadCount} unread</span>
              <button className="ntf-toggle" onClick={() => setShowRead((s) => !s)}>
                {showRead ? "Hide dismissed" : "Show dismissed"}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="ntf-alerts">
        <div className="ntf-alerts-text">
          <b>Alerts</b> — new messages and updates pop up bottom-right with a chime, and the count shows on the bell, the Chat icon and your browser tab.
        </div>
        <button className={"ntf-switch" + (hub?.soundOn ? " is-on" : "")} onClick={() => hub.setSoundOn(!hub.soundOn)}>
          Sound {hub?.soundOn ? "on" : "off"}
        </button>
        {hub?.desktopPerm === "granted" && <span className="ntf-switch is-on is-static">Desktop alerts on</span>}
        {hub?.desktopPerm === "default" && (
          <button className="ntf-switch" onClick={hub.enableDesktop}>Enable desktop alerts</button>
        )}
        {hub?.desktopPerm === "denied" && (
          <span className="ntf-switch is-static" title="Allow notifications for this site in your browser's site settings">Desktop alerts blocked in browser</span>
        )}
      </div>

      <div className="ntf-tabs">
        <button className={"ntf-tab" + (tab === "activity" ? " is-active" : "")} onClick={() => setTab("activity")}>
          Activity {activityUnread > 0 && <span className="ntf-tab-count">{activityUnread}</span>}
        </button>
        <button className={"ntf-tab" + (tab === "reminders" ? " is-active" : "")} onClick={() => setTab("reminders")}>
          Reminders {unreadCount > 0 && <span className="ntf-tab-count">{unreadCount}</span>}
        </button>
      </div>

      {tab === "activity" && (
        <>
          {activityLoading && <div className="ntf-status">Loading activity…</div>}
          {activityError && <div className="ntf-status ntf-error">{activityError}</div>}
          {!activityLoading && !activityError && visibleActivity.length === 0 && (
            <div className="ntf-empty">{unreadOnly ? "Nothing unread." : "No activity yet. Changes across CoreForge will show up here."}</div>
          )}
          {!activityLoading && !activityError && visibleActivity.length > 0 && (
            <div className="ntf-list">
              {visibleActivity.map((n) => (
                <div className={"ntf-card type-" + n.type + (n.read ? " is-read" : "") + (n.mine ? " is-mine" : "")} key={n.id}>
                  <div className="ntf-card-main ntf-activity" onClick={() => openActivity(n)}>
                    <span className="ntf-actor" title={n.actorName}>{initials(n.actorName)}</span>
                    <div className="ntf-activity-body">
                      <div className="ntf-card-top">
                        <span className="ntf-card-title">{n.title}</span>
                        <span className="ntf-type">{TYPE_LABEL[n.type] || n.type}</span>
                        {n.mine && <span className="ntf-type ntf-you">You</span>}
                        {!n.read && <span className="ntf-new-dot" />}
                      </div>
                      <div className="ntf-card-msg">{n.description}</div>
                      <div className="ntf-card-date">{n.mine ? "You" : n.actorName} · {ago(n.date)}</div>
                    </div>
                  </div>
                  {!n.read && (
                    <button className="ntf-dismiss" onClick={(e) => readOne(e, n)} title="Mark read">✓</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "reminders" && (
        <>
          {loading && <div className="ntf-status">Loading reminders…</div>}
          {error && <div className="ntf-status ntf-error">{error}</div>}
          {!loading && !error && visible.length === 0 && (
            <div className="ntf-empty">You're all caught up. No reminders.</div>
          )}
          {!loading && !error && visible.length > 0 && (
            <div className="ntf-list">
              {visible.map((n) => (
                <div className={"ntf-card type-" + n.type + (n.read ? " is-read" : "")} key={n.id}>
                  <div className="ntf-card-main" onClick={() => navigate(n.link)}>
                    <div className="ntf-card-top">
                      <span className="ntf-card-title">{n.title}</span>
                      {n.urgent && !n.read && <span className="ntf-urgent">Urgent</span>}
                    </div>
                    <div className="ntf-card-msg">{n.message}</div>
                    {n.date && <div className="ntf-card-date">{toDisplay(n.date)}</div>}
                  </div>
                  {!n.read && (
                    <button className="ntf-dismiss" onClick={() => handleDismiss(n.id)} title="Dismiss">×</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </AppLayout>
  );
}

export default Notifications;
