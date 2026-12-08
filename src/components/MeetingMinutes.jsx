// src/components/MeetingMinutes.jsx
// Read every attendee's minutes for a meeting and add / edit your own.
// V2.1:
//   • Rule 06 — each set of minutes is "Awaiting approval" until someone other
//     than the writer approves it. Editing resets the approval.
//   • "Turn into tasks" — each action-item line becomes a task with an owner and
//     due date; the owner is notified.

import { useState, useEffect } from "react";
import {
  listMinutes,
  saveMinutes,
  deleteMinutes,
  meetingHeld,
  approveMinutes,
  markTasksCreated,
} from "../services/minutesService";
import { createTask } from "../services/taskService";
import { listUsers } from "../services/userService";
import { listProjects } from "../services/projectService";
import { notify } from "../services/activityService";
import { toDisplay } from "../utils/dates";
import { initials } from "../utils/people";
import "./Modal.css";
import "./MeetingMinutes.css";

const EMPTY = { summary: "", decisions: "", actionItems: "" };

function stamp(ts) {
  const d = ts?.toDate ? ts.toDate() : null;
  if (!d) return "";
  return d.toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// "Ruan — draft tier sheet by Friday" → one row per non-empty line, bullets stripped.
function splitActions(text) {
  return String(text || "")
    .split(/\n|;/)
    .map((l) => l.replace(/^\s*([-*•]|\d+[.)])\s*/, "").trim())
    .filter(Boolean);
}

function inDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function MeetingMinutes({ meeting, actor, onClose, onChanged }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [taskFrom, setTaskFrom] = useState(null); // minutes entry being turned into tasks

  const held = meetingHeld(meeting);
  const mine = entries.find((e) => e.authorEmail === actor.email) || null;

  async function load() {
    setLoading(true);
    setError("");
    try {
      setEntries(await listMinutes(meeting.id));
    } catch (err) {
      console.error(err);
      setError("Could not load minutes.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meeting.id]);

  function startEdit() {
    setForm(mine ? { summary: mine.summary || "", decisions: mine.decisions || "", actionItems: mine.actionItems || "" } : EMPTY);
    setEditing(true);
  }

  async function handleSave() {
    if (!form.summary.trim()) {
      setError("Add at least a summary.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await saveMinutes(meeting, mine?.id || null, form, actor);
      notify({
        type: "minutes",
        title: mine ? "Minutes updated — approval needed" : "Minutes added — approval needed",
        description: `${actor.name} on "${meeting.title}" (${toDisplay(meeting.date)}). Someone else must read and approve them (rule 06).`,
        link: "/meetings?minutes=" + meeting.id,
        actor,
      });
      setEditing(false);
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      console.error(err);
      setError("Could not save minutes.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(entry) {
    try {
      await deleteMinutes(entry.id);
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      console.error(err);
      setError("Could not delete minutes.");
    }
  }

  async function handleApprove(entry) {
    setBusyId(entry.id);
    setError("");
    try {
      await approveMinutes(entry, actor);
      notify({
        type: "minutes",
        title: "Your minutes were approved",
        description: `${actor.name} approved your minutes for "${meeting.title}".`,
        link: "/meetings?minutes=" + meeting.id,
        actor,
        recipients: [entry.authorEmail],
      });
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      console.error(err);
      setError(err.message || "Could not approve.");
    } finally {
      setBusyId("");
    }
  }

  const pendingCount = entries.filter((e) => e.approvalStatus !== "approved").length;

  return (
    <div className="modal-overlay" onClick={() => !saving && !taskFrom && onClose()}>
      <div className="modal-panel mm-panel" onClick={(e) => e.stopPropagation()}>
        <div className="mm-head">
          <div className="mm-eyebrow">Meeting minutes</div>
          <div className="mm-title">{meeting.title}</div>
          <div className="mm-meta">
            <span>{toDisplay(meeting.date)}</span>
            {meeting.time && <span>{meeting.time}</span>}
            {meeting.participants && <span>{meeting.participants}</span>}
          </div>
          {meeting.agenda && <div className="mm-agenda"><b>Agenda:</b> {meeting.agenda}</div>}
          {entries.length > 0 && (
            <div className={"mm-rule" + (pendingCount ? " is-pending" : " is-ok")}>
              {pendingCount ? `${pendingCount} awaiting approval — rule 06: minutes are signed by the writer and approved by a second person.` : "All minutes approved (rule 06)."}
            </div>
          )}
        </div>

        {error && <div className="form-error">{error}</div>}

        {!editing && (
          <div className="mm-list">
            {loading && <div className="mm-empty">Loading…</div>}
            {!loading && entries.length === 0 && (
              <div className="mm-empty">{held ? "No minutes recorded yet." : "Minutes open once the meeting has been held."}</div>
            )}
            {!loading && entries.map((e) => {
              const isMine = e.authorEmail === actor.email;
              const approved = e.approvalStatus === "approved";
              const actionCount = splitActions(e.actionItems).length;
              return (
                <div className={"mm-entry" + (isMine ? " is-mine" : "")} key={e.id}>
                  <div className="mm-entry-top">
                    <span className="mm-avatar">{initials(e.authorName)}</span>
                    <span className="mm-author">{e.authorName}{isMine ? " (you)" : ""}</span>
                    <span className="mm-time">{stamp(e.updatedAt || e.createdAt)}{e.updatedAt ? " · edited" : ""}</span>
                    {(isMine || actor.role === "admin") && (
                      <button className="mm-del" title="Delete these minutes" onClick={() => handleDelete(e)}>×</button>
                    )}
                  </div>

                  <div className="mm-sign">
                    <span className="mm-sign-item">✍ Written by <b>{e.authorName}</b></span>
                    {approved ? (
                      <span className="mm-sign-item is-ok">✓ Approved by <b>{e.approvedByName}</b>{e.approvedAt ? ` · ${stamp(e.approvedAt)}` : ""}</span>
                    ) : (
                      <span className="mm-sign-item is-pending">Awaiting approval</span>
                    )}
                    {!approved && !isMine && (
                      <button className="mm-approve" onClick={() => handleApprove(e)} disabled={busyId === e.id}>{busyId === e.id ? "Approving…" : "I've read these — Approve"}</button>
                    )}
                  </div>

                  <div className="mm-block-label">Summary</div>
                  <div className="mm-block">{e.summary}</div>
                  {e.decisions && (<><div className="mm-block-label">Decisions</div><div className="mm-block">{e.decisions}</div></>)}
                  {e.actionItems && (
                    <>
                      <div className="mm-block-label mm-actions-head">
                        <span>Action items</span>
                        {actionCount > 0 && (
                          <button className="mm-tasks-btn" onClick={() => setTaskFrom(e)}>
                            {e.taskIds?.length ? `✓ ${e.taskIds.length} task${e.taskIds.length === 1 ? "" : "s"} made · add more` : "Turn into tasks"}
                          </button>
                        )}
                      </div>
                      <div className="mm-block">{e.actionItems}</div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {editing && (
          <div className="mm-form">
            <div className="form-field">
              <label className="form-label">Summary — what was discussed</label>
              <textarea className="form-input form-textarea" rows={5} value={form.summary} onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))} disabled={saving} autoFocus />
            </div>
            <div className="form-field">
              <label className="form-label">Decisions made</label>
              <textarea className="form-input form-textarea" rows={3} value={form.decisions} onChange={(e) => setForm((f) => ({ ...f, decisions: e.target.value }))} disabled={saving} />
            </div>
            <div className="form-field">
              <label className="form-label">Action items — one per line (who, what, when)</label>
              <textarea className="form-input form-textarea" rows={3} value={form.actionItems} onChange={(e) => setForm((f) => ({ ...f, actionItems: e.target.value }))} disabled={saving} placeholder={"Ruan — draft tier sheet by Friday\nArno — send Athena the demo link"} />
            </div>
            <div className="mm-note">Saving sends your minutes for approval by a second person (rule 06).</div>
          </div>
        )}

        <div className="modal-actions">
          {editing ? (
            <>
              <button className="modal-btn-secondary" onClick={() => setEditing(false)} disabled={saving}>Back</button>
              <button className="modal-btn-primary" onClick={handleSave} disabled={saving}>{saving ? "Saving…" : "Save Minutes"}</button>
            </>
          ) : (
            <>
              <button className="modal-btn-secondary" onClick={onClose}>Close</button>
              {held && (
                <button className="modal-btn-primary" onClick={startEdit}>{mine ? "Edit My Minutes" : "Add My Minutes"}</button>
              )}
            </>
          )}
        </div>
      </div>

      {taskFrom && (
        <ActionsToTasks
          entry={taskFrom}
          meeting={meeting}
          actor={actor}
          onClose={() => setTaskFrom(null)}
          onDone={async () => { setTaskFrom(null); await load(); if (onChanged) onChanged(); }}
        />
      )}
    </div>
  );
}

// ---------- "Turn into tasks" ----------

function ActionsToTasks({ entry, meeting, actor, onClose, onDone }) {
  const [rows, setRows] = useState(() => splitActions(entry.actionItems).map((title) => ({ title, include: true, assignee: "", due: inDays(7) })));
  const [people, setPeople] = useState([]);
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([listUsers(), listProjects()])
      .then(([users, projs]) => {
        // One entry per person (Administration records have full names).
        const byEmail = new Map();
        users.forEach((u) => {
          const email = String(u.email || "").toLowerCase();
          if (!email) return;
          const name = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.displayName || email;
          const prev = byEmail.get(email);
          if (!prev || (name.includes(" ") && !prev.name.includes(" "))) byEmail.set(email, { id: u.id, email, name });
        });
        const list = [...byEmail.values()].sort((a, b) => a.name.localeCompare(b.name));
        setPeople(list);
        setProjects(projs);
        // Guess the owner from the start of each line ("Ruan — …").
        setRows((rs) => rs.map((r) => {
          const first = r.title.split(/[\s—:-]+/)[0]?.toLowerCase();
          const hit = list.find((p) => p.name.toLowerCase().split(" ")[0] === first);
          return hit ? { ...r, assignee: hit.id } : r;
        }));
      })
      .catch((err) => { console.error(err); setError("Could not load people."); });
  }, []);

  const set = (i, k, v) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const chosen = rows.filter((r) => r.include && r.title.trim());

  async function create() {
    setSaving(true);
    setError("");
    try {
      const ids = [];
      for (const r of chosen) {
        const person = people.find((p) => p.id === r.assignee);
        const id = await createTask({
          title: r.title.trim(),
          description: `From meeting "${meeting.title}" (${toDisplay(meeting.date)}) — minutes by ${entry.authorName}.`,
          projectId: projectId || null,
          status: "todo",
          priority: "medium",
          dueDate: r.due,
          recurrence: "none",
          assigneeId: person?.id || null,
          assigneeName: person?.name || "",
        }, actor.uid);
        ids.push(id);
        notify({
          type: "task",
          title: person ? `New task for ${person.name.split(" ")[0]}` : "New task from a meeting",
          description: `${r.title.trim()} — from "${meeting.title}", due ${toDisplay(r.due)}`,
          link: "/tasks?comms=" + id,
          actor,
          recipients: person ? [person.email] : ["*"],
        });
      }
      await markTasksCreated(entry, ids);
      await onDone();
    } catch (err) {
      console.error(err);
      setError("Could not create the tasks.");
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay mm-sub-overlay" onClick={() => !saving && onClose()}>
      <div className="modal-panel mm-tasks-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">Turn action items into tasks</div>
        <p className="modal-text">From {entry.authorName}'s minutes for “{meeting.title}”. Each owner gets a notification.</p>
        {error && <div className="form-error">{error}</div>}
        <div className="form-field">
          <label className="form-label">Project (optional)</label>
          <select className="form-input" value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={saving}>
            <option value="">No project</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="mm-task-rows">
          {rows.map((r, i) => (
            <div className={"mm-task-row" + (r.include ? "" : " is-off")} key={i}>
              <input type="checkbox" checked={r.include} onChange={(e) => set(i, "include", e.target.checked)} aria-label="Include" disabled={saving} />
              <input className="form-input" value={r.title} onChange={(e) => set(i, "title", e.target.value)} disabled={saving || !r.include} aria-label="Task" />
              <select className="form-input" value={r.assignee} onChange={(e) => set(i, "assignee", e.target.value)} disabled={saving || !r.include} aria-label="Owner">
                <option value="">Unassigned</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input type="date" className="form-input" value={r.due} onChange={(e) => set(i, "due", e.target.value)} disabled={saving || !r.include} aria-label="Due date" />
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button className="modal-btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="modal-btn-primary" onClick={create} disabled={saving || !chosen.length}>{saving ? "Creating…" : `Create ${chosen.length} task${chosen.length === 1 ? "" : "s"}`}</button>
        </div>
      </div>
    </div>
  );
}

export default MeetingMinutes;
