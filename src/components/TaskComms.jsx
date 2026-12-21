// src/components/TaskComms.jsx
// Ticket-style communication thread for one task.
// Opened from the Tasks list ("Comms") and from a Kanban card.
// Dec 2026: opening a thread marks it read for you (and clears its bell
// notifications), so nothing has to be deleted to clear a notification.

import { useState, useEffect, useRef } from "react";
import {
  COMM_KINDS,
  listTaskComms,
  addTaskComm,
  deleteTaskComm,
  threadState,
  markThreadRead,
} from "../services/taskCommService";
import { useNotifications } from "../context/NotificationContext";
import { notify } from "../services/activityService";
import { emailForUserId, initials } from "../utils/people";
import { taskAssigneeIds } from "../utils/taskPeople";
import "./Modal.css";
import "./TaskComms.css";

function kindLabel(v) {
  if (v === "system") return "System";
  return COMM_KINDS.find((k) => k.value === v)?.label || v;
}

function stamp(ts) {
  const d = ts?.toDate ? ts.toDate() : null;
  if (!d) return "just now";
  return d.toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function TaskComms({ task, users, actor, onClose, onChanged }) {
  const [comms, setComms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [kind, setKind] = useState("update");
  const [message, setMessage] = useState("");
  const [posting, setPosting] = useState(false);
  const endRef = useRef(null);
  const hub = useNotifications();
  const hubRef = useRef(hub);
  useEffect(() => {
    hubRef.current = hub;
  });

  // Mark the thread read, and clear its bell notifications.
  async function markRead() {
    try {
      await markThreadRead(task.id);
      const h = hubRef.current;
      const link = "/tasks?comms=" + task.id;
      (h?.activity || []).filter((n) => !n.read && n.link === link).forEach((n) => h.markRead(n.id));
      if (onChanged) onChanged();
    } catch (err) {
      console.error("Could not mark the thread read:", err);
    }
  }

  async function load() {
    setLoading(true);
    setError("");
    try {
      setComms(await listTaskComms(task.id));
    } catch (err) {
      console.error(err);
      setError("Could not load communications.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Deferred one tick so the load doesn't set state inside the effect body.
    Promise.resolve().then(load).then(markRead);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  useEffect(() => {
    if (endRef.current) endRef.current.scrollIntoView({ block: "end" });
  }, [comms.length]);

  // Who should hear about a new entry: every assignee, the creator, and anyone already in the thread.
  function threadAudience() {
    const set = new Set();
    taskAssigneeIds(task).forEach((id) => {
      const e = emailForUserId(users, id);
      if (e) set.add(e);
    });
    const creator = emailForUserId(users, task.createdBy);
    if (creator) set.add(creator);
    comms.forEach((c) => c.authorEmail && set.add(c.authorEmail));
    return Array.from(set);
  }

  async function handlePost() {
    if (!message.trim()) return;
    setPosting(true);
    setError("");
    try {
      await addTaskComm(task, { kind, message }, actor);
      notify({
        type: "comm",
        title: kindLabel(kind) + " on task",
        description: `${task.title}: ${message}`,
        link: "/tasks?comms=" + task.id,
        actor,
        recipients: threadAudience(),
        email: true,
        mail: {
          label: kindLabel(kind),
          headline: task.title,
          intro: message.trim(),
          rows: [["Posted on", task.title]],
          button: "Open the thread",
        },
      });
      setMessage("");
      setKind("update");
      await load();
      await markRead();
    } catch (err) {
      console.error(err);
      setError("Could not post. Try again.");
    } finally {
      setPosting(false);
    }
  }

  async function handleDelete(c) {
    try {
      await deleteTaskComm(c.id);
      setComms((prev) => prev.filter((x) => x.id !== c.id));
      if (onChanged) onChanged();
    } catch (err) {
      console.error(err);
      setError("Could not delete entry.");
    }
  }

  function onKeyDown(e) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) handlePost();
  }

  const state = threadState(comms);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-panel tc-panel" onClick={(e) => e.stopPropagation()}>
        <div className="tc-head">
          <div>
            <div className="tc-eyebrow">Task communications</div>
            <div className="tc-title">{task.title}</div>
          </div>
          <span className={"tc-state state-" + state}>{state === "blocked" ? "Blocked" : "Clear"}</span>
        </div>

        {error && <div className="form-error">{error}</div>}

        <div className="tc-thread">
          {loading && <div className="tc-empty">Loading…</div>}
          {!loading && comms.length === 0 && (
            <div className="tc-empty">No communication yet. Log the first update below.</div>
          )}
          {!loading && comms.map((c) => {
            const canDelete = c.kind !== "system" && (c.authorEmail === actor.email || actor.role === "admin");
            if (c.kind === "system") {
              return (
                <div className="tc-system" key={c.id}>
                  <span>{c.message}</span>
                  <span className="tc-system-meta">{c.authorName} · {stamp(c.createdAt)}</span>
                </div>
              );
            }
            return (
              <div className={"tc-entry kind-" + c.kind} key={c.id}>
                <span className="tc-avatar">{initials(c.authorName)}</span>
                <div className="tc-entry-body">
                  <div className="tc-entry-top">
                    <span className="tc-author">{c.authorName}</span>
                    <span className={"tc-kind kind-" + c.kind}>{kindLabel(c.kind)}</span>
                    <span className="tc-time">{stamp(c.createdAt)}</span>
                    {canDelete && (
                      <button className="tc-del" onClick={() => handleDelete(c)} title="Delete entry">×</button>
                    )}
                  </div>
                  <div className="tc-message">{c.message}</div>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        <div className="tc-composer">
          <div className="tc-kinds">
            {COMM_KINDS.map((k) => (
              <button
                key={k.value}
                className={"tc-kind-btn kind-" + k.value + (kind === k.value ? " is-active" : "")}
                onClick={() => setKind(k.value)}
                disabled={posting}
                type="button"
              >
                {k.label}
              </button>
            ))}
          </div>
          <textarea
            className="form-input form-textarea"
            rows={3}
            placeholder="Write an update, question, blocker or resolution… (Ctrl+Enter to post)"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={onKeyDown}
            disabled={posting}
          />
        </div>

        <div className="modal-actions">
          <button className="modal-btn-secondary" onClick={onClose} disabled={posting}>Close</button>
          <button className="modal-btn-primary" onClick={handlePost} disabled={posting || !message.trim()}>
            {posting ? "Posting…" : "Post " + kindLabel(kind)}
          </button>
        </div>
      </div>
    </div>
  );
}

export default TaskComms;
