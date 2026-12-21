// src/pages/Tasks.jsx
// V2: each task has a ticket-style Comms thread; create/update/delete/assign
// raise in-house notifications (assignment also emails the assignee).

import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import TaskComms from "../components/TaskComms";
import { useAuth } from "../context/AuthContext";
import { useActor } from "../hooks/useActor";
import { notify } from "../services/activityService";
import {
  countCommsByTask,
  getMyCommReads,
  markAllThreadsRead,
  logStatusChange,
  deleteCommsForTask,
} from "../services/taskCommService";
import { emailForUserId, emailKey } from "../utils/people";
import { taskAssigneeIds, taskAssigneeNames, isAssignedTo } from "../utils/taskPeople";
import { listProjects } from "../services/projectService";
import { listUsers } from "../services/userService";
import {
  createTask,
  listTasks,
  updateTask,
  deleteTask,
} from "../services/taskService";
import { toInputValue, toDisplay } from "../utils/dates";
import "../components/Modal.css";
import "./Tasks.css";

const STATUS_OPTIONS = [
  { value: "backlog", label: "Backlog" },
  { value: "todo", label: "To Do" },
  { value: "in-progress", label: "In Progress" },
  { value: "review", label: "Review" },
  { value: "done", label: "Done" },
];

const PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

const RECURRENCE_OPTIONS = [
  { value: "none", label: "None" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

const EMPTY_FORM = {
  title: "",
  description: "",
  projectId: "",
  status: "todo",
  priority: "medium",
  dueDate: "",
  recurrence: "none",
  assigneeIds: [],
  assigneeNames: [],
};

function statusLabel(value) {
  return STATUS_OPTIONS.find((s) => s.value === value)?.label || value;
}
function priorityLabel(value) {
  return PRIORITY_OPTIONS.find((p) => p.value === value)?.label || value;
}
function recurrenceLabel(value) {
  return RECURRENCE_OPTIONS.find((r) => r.value === value)?.label || "None";
}

// A member's display name, falling back to their email.
function memberName(u) {
  return u?.displayName || u?.email || "";
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function Tasks() {
  const { user } = useAuth();
  const actor = useActor();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tasks, setTasks] = useState([]);
  const [commCounts, setCommCounts] = useState({});
  const [commsTask, setCommsTask] = useState(null);
  const [projects, setProjects] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [assigneeFilter, setAssigneeFilter] = useState("all");

  const [modalMode, setModalMode] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function loadAll() {
    setLoading(true);
    setError("");
    try {
      const [taskData, projectData, memberData, counts] = await Promise.all([
        listTasks(),
        listProjects(),
        listUsers(),
        // Comms counts are a nice-to-have: never let them block the task list.
        loadCommCounts().catch(() => ({})),
      ]);
      setTasks(taskData);
      setProjects(projectData);
      setMembers(memberData);
      setCommCounts(counts);
    } catch (err) {
      console.error(err);
      setError("Could not load tasks.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Deferred one tick so loading doesn't set state inside the effect body.
    Promise.resolve().then(loadAll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Notification links open a thread directly: /tasks?comms=<taskId>
  const commsParam = searchParams.get("comms");
  const openThread = commsTask || (commsParam ? tasks.find((t) => t.id === commsParam) || null : null);

  function openComms(task) {
    setCommsTask(task);
  }

  function closeComms() {
    setCommsTask(null);
    if (commsParam) setSearchParams({}, { replace: true });
  }

  // { taskId: { total, unread } } — unread = posted by someone else since you last opened the thread.
  async function loadCommCounts() {
    const reads = await getMyCommReads();
    return countCommsByTask(emailKey(actor.email), reads);
  }

  async function refreshCounts() {
    try {
      setCommCounts(await loadCommCounts());
    } catch (err) {
      console.error(err);
    }
  }

  const unreadTaskIds = Object.keys(commCounts).filter((id) => commCounts[id] && commCounts[id].unread > 0);

  async function markAllCommsRead() {
    try {
      await markAllThreadsRead(unreadTaskIds);
      await refreshCounts();
    } catch (err) {
      console.error(err);
    }
  }

  // Comms button badge: "2 new" (orange) when unread, otherwise the total (grey).
  function commBadge(taskId) {
    const c = commCounts[taskId];
    if (!c) return null;
    if (c.unread > 0) return <span className="tasks-comms-count tc-unread-count">{c.unread} new</span>;
    if (c.total > 0) return <span className="tasks-comms-count">{c.total}</span>;
    return null;
  }

  function projectName(projectId) {
    if (!projectId) return "—";
    return projects.find((p) => p.id === projectId)?.name || "—";
  }

  // Every assignee's name. Prefer the live user record; fall back to the name
  // stored on the task so a deleted member doesn't erase who owned it.
  function assigneeLabels(task) {
    const names = taskAssigneeNames(task);
    return taskAssigneeIds(task).map((id, i) => {
      const found = members.find((m) => m.id === id);
      return found ? memberName(found) : names[i] || "Unknown member";
    });
  }

  // One entry per person (a person can have more than one user record).
  const people = useMemo(() => {
    const seen = new Set();
    return members.filter((m) => {
      const key = String(m.email || m.id).toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [members]);

  // Does this saved id belong to the same person as the picker's id?
  function sameIdOrPerson(savedId, pickerId) {
    return savedId === pickerId || samePersonIds(pickerId).includes(savedId);
  }

  // All record ids that belong to the same person as this id (same email).
  function samePersonIds(id) {
    const m = members.find((x) => x.id === id);
    if (!m || !m.email) return [id];
    const email = String(m.email).toLowerCase();
    return members.filter((x) => String(x.email || "").toLowerCase() === email).map((x) => x.id);
  }

  const filtered = useMemo(() => {
    if (assigneeFilter === "all") return tasks;
    if (assigneeFilter === "unassigned") return tasks.filter((t) => taskAssigneeIds(t).length === 0);
    return tasks.filter((t) => isAssignedTo(t, samePersonIds(assigneeFilter)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, assigneeFilter, members]);

  function openCreate() {
    setModalMode("create");
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError("");
  }

  function openEdit(task) {
    setModalMode("edit");
    setEditingId(task.id);
    setForm({
      title: task.title || "",
      description: task.description || "",
      projectId: task.projectId || "",
      status: task.status || "todo",
      priority: task.priority || "medium",
      dueDate: toInputValue(task.dueDate),
      recurrence: task.recurrence || "none",
      assigneeIds: taskAssigneeIds(task),
      assigneeNames: taskAssigneeNames(task),
    });
    setFormError("");
  }

  function closeModal() {
    if (saving) return;
    setModalMode(null);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError("");
  }

  function updateField(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  // Add or remove one person; keep the ids and names lists in step.
  function toggleAssignee(id) {
    setForm((f) => {
      const ids = f.assigneeIds.includes(id) ? f.assigneeIds.filter((x) => x !== id) : [...f.assigneeIds, id];
      const names = ids.map((x) => {
        const found = members.find((m) => m.id === x);
        if (found) return memberName(found);
        return f.assigneeNames[f.assigneeIds.indexOf(x)] || "";
      });
      return { ...f, assigneeIds: ids, assigneeNames: names };
    });
  }

  async function handleSave() {
    setFormError("");
    if (!form.title.trim()) {
      setFormError("Task title is required.");
      return;
    }
    setSaving(true);
    try {
      // Everyone on the task, and who was newly added (only they get the "assigned" email).
      const before = modalMode === "edit" && editingId ? tasks.find((t) => t.id === editingId) || {} : {};
      const emailsOf = (ids) => Array.from(new Set(ids.map((id) => emailForUserId(members, id)).filter(Boolean)));
      const beforeEmails = emailsOf(taskAssigneeIds(before));
      const newlyAssigned = emailsOf(form.assigneeIds).filter((e) => !beforeEmails.includes(e));
      const whoText = form.assigneeNames.filter(Boolean).join(", ");
      // Extra detail for the "Task assigned" email.
      const taskMail = () => ({
        label: "Task assigned",
        headline: form.title,
        intro: form.description?.trim() || "You've been assigned a new task. Here's what you need to know:",
        rows: [
          ["Assigned to", whoText || "You"],
          ["Project", projectName(form.projectId)],
          ["Due", form.dueDate ? toDisplay(form.dueDate) : "No due date"],
          ["Priority", { chip: form.priority, text: priorityLabel(form.priority) }],
          ["Status", statusLabel(form.status)],
        ],
        button: "View task",
      });
      if (modalMode === "edit" && editingId) {
        await updateTask(editingId, form);

        const statusChanged = before.status && before.status !== form.status;
        if (statusChanged) {
          logStatusChange({ id: editingId, title: form.title }, statusLabel(before.status), statusLabel(form.status), actor);
        }
        notify({
          type: "task",
          title: statusChanged ? "Task status changed" : "Task updated",
          description: statusChanged
            ? `${form.title}: ${statusLabel(before.status)} → ${statusLabel(form.status)}`
            : `${form.title} was edited`,
          link: "/tasks",
          actor,
        });
        if (newlyAssigned.length) {
          notify({
            type: "task",
            title: "Task assigned to you",
            description: `${form.title} (${priorityLabel(form.priority)} priority)${form.assigneeIds.length > 1 ? " · with " + whoText : ""}`,
            link: "/tasks",
            actor,
            recipients: newlyAssigned,
            email: true,
            mail: taskMail(),
          });
        }
      } else {
        await createTask(form, user?.uid);
        notify({
          type: "task",
          title: "Task created",
          description: `${form.title}${whoText ? " → " + whoText : ""}`,
          link: "/tasks",
          actor,
        });
        if (newlyAssigned.length) {
          notify({
            type: "task",
            title: "Task assigned to you",
            description: `${form.title} (${priorityLabel(form.priority)} priority)${form.assigneeIds.length > 1 ? " · with " + whoText : ""}`,
            link: "/tasks",
            actor,
            recipients: newlyAssigned,
            email: true,
            mail: taskMail(),
          });
        }
      }
      setModalMode(null);
      setEditingId(null);
      setForm(EMPTY_FORM);
      await loadAll();
    } catch (err) {
      console.error(err);
      setFormError("Could not save task.");
    } finally {
      setSaving(false);
    }
  }

  function askDelete(task) {
    setDeleteTarget({ id: task.id, title: task.title });
  }
  function cancelDelete() {
    if (deleting) return;
    setDeleteTarget(null);
  }
  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteTask(deleteTarget.id);
      deleteCommsForTask(deleteTarget.id).catch((err) => console.error(err));
      notify({
        type: "task",
        title: "Task deleted",
        description: deleteTarget.title,
        link: "/tasks",
        actor,
      });
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      console.error(err);
      setError("Could not delete task.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppLayout>
      <div className="tasks-head">
        <div className="page-title">Tasks</div>
        <button className="tasks-new-btn" onClick={openCreate}>
          New Task
        </button>
      </div>

      {!loading && !error && tasks.length > 0 && (
        <div className="tasks-controls">
          <label className="tasks-filter-label">Assignee</label>
          <select
            className="tasks-filter"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
          >
            <option value="all">Everyone</option>
            <option value="unassigned">Unassigned</option>
            {people.map((m) => (
              <option key={m.id} value={m.id}>
                {memberName(m)}
              </option>
            ))}
          </select>
          <span className="tasks-filter-count">
            {filtered.length} of {tasks.length}
          </span>
          {unreadTaskIds.length > 0 && (
            <button className="tc-mark-all" onClick={markAllCommsRead} title="Mark every task's comms as read">
              Mark all comms read ({unreadTaskIds.length})
            </button>
          )}
        </div>
      )}

      {loading && <div className="tasks-status">Loading tasks…</div>}
      {error && <div className="tasks-status tasks-error">{error}</div>}

      {!loading && !error && tasks.length === 0 && (
        <div className="tasks-empty">
          No tasks yet. Create your first task to get started.
        </div>
      )}

      {!loading && !error && tasks.length > 0 && filtered.length === 0 && (
        <div className="tasks-empty">No tasks match this assignee.</div>
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="tasks-table">
          <div className="tasks-row tasks-row-header">
            <div className="tasks-cell tasks-cell-title">Title</div>
            <div className="tasks-cell tasks-cell-assignee">Assignee</div>
            <div className="tasks-cell tasks-cell-project">Project</div>
            <div className="tasks-cell tasks-cell-status">Status</div>
            <div className="tasks-cell tasks-cell-priority">Priority</div>
            <div className="tasks-cell tasks-cell-due">Due</div>
            <div className="tasks-cell tasks-cell-recur">Recurs</div>
            <div className="tasks-cell tasks-cell-actions">Actions</div>
          </div>

          {filtered.map((t) => {
            const who = assigneeLabels(t);
            return (
              <div className="tasks-row" key={t.id}>
                <div className="tasks-cell tasks-cell-title">{t.title}</div>
                <div className="tasks-cell tasks-cell-assignee">
                  {who.length > 0 && (
                    <span className="tasks-assignee" title={who.join(", ")}>
                      <span className="tasks-avatars">
                        {who.slice(0, 3).map((n, i) => <span className="tasks-avatar" key={i}>{initials(n)}</span>)}
                        {who.length > 3 && <span className="tasks-avatar tasks-avatar-more">+{who.length - 3}</span>}
                      </span>
                      <span className="tasks-assignee-name">{who.length === 1 ? who[0] : who[0].split(" ")[0] + " +" + (who.length - 1)}</span>
                    </span>
                  )}
                  {who.length === 0 && <span className="tasks-unassigned">Unassigned</span>}
                </div>
                <div className="tasks-cell tasks-cell-project">
                  {projectName(t.projectId)}
                </div>
                <div className="tasks-cell tasks-cell-status">
                  <span className={"tasks-badge status-" + t.status}>
                    {statusLabel(t.status)}
                  </span>
                </div>
                <div className="tasks-cell tasks-cell-priority">
                  <span className={"tasks-priority priority-" + t.priority}>
                    {priorityLabel(t.priority)}
                  </span>
                </div>
                <div className="tasks-cell tasks-cell-due">
                  {toDisplay(t.dueDate)}
                </div>
                <div className="tasks-cell tasks-cell-recur">
                  {t.recurrence && t.recurrence !== "none" ? (
                    <span className="tasks-recur-badge">
                      {recurrenceLabel(t.recurrence)}
                    </span>
                  ) : (
                    "—"
                  )}
                </div>
                <div className="tasks-cell tasks-cell-actions">
                  <button className="tasks-action-btn tasks-comms-btn" onClick={() => openComms(t)} title="Task communications">
                    Comms{commBadge(t.id)}
                  </button>
                  <button className="tasks-action-btn" onClick={() => openEdit(t)}>
                    Edit
                  </button>
                  <button
                    className="tasks-action-btn tasks-action-danger"
                    onClick={() => askDelete(t)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalMode && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">
              {modalMode === "edit" ? "Edit Task" : "New Task"}
            </div>

            {formError && <div className="form-error">{formError}</div>}

            <div className="form-field">
              <label className="form-label">Title</label>
              <input
                className="form-input"
                value={form.title}
                onChange={(e) => updateField("title", e.target.value)}
                disabled={saving}
                autoFocus
              />
            </div>

            <div className="form-field">
              <label className="form-label">Description</label>
              <textarea
                className="form-input form-textarea"
                value={form.description}
                onChange={(e) => updateField("description", e.target.value)}
                disabled={saving}
                rows={3}
              />
            </div>

            <div className="form-field">
              <label className="form-label">
                Assign To
                <span className="tasks-assign-count">{form.assigneeIds.length === 0 ? "Unassigned" : form.assigneeIds.length + " selected"}</span>
              </label>
              <div className="tasks-people" role="group" aria-label="Assign to">
                {people.map((m) => {
                  const on = form.assigneeIds.some((id) => sameIdOrPerson(id, m.id));
                  return (
                    <button
                      type="button"
                      key={m.id}
                      className={"tasks-person" + (on ? " is-on" : "")}
                      aria-pressed={on}
                      onClick={() => toggleAssignee(form.assigneeIds.find((id) => sameIdOrPerson(id, m.id)) || m.id)}
                      disabled={saving}
                    >
                      <span className="tasks-avatar">{initials(memberName(m))}</span>
                      {memberName(m)}
                    </button>
                  );
                })}
              </div>
              {people.length === 0 && (
                <div className="form-hint">
                  No team members found. Add user records in Administration first.
                </div>
              )}
              {people.length > 0 && <div className="form-hint">Pick one or more people. Everyone you add is notified.</div>}
            </div>

            <div className="form-row">
              <div className="form-field">
                <label className="form-label">Project</label>
                <select
                  className="form-input"
                  value={form.projectId}
                  onChange={(e) => updateField("projectId", e.target.value)}
                  disabled={saving}
                >
                  <option value="">— No project —</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label className="form-label">Status</label>
                <select
                  className="form-input"
                  value={form.status}
                  onChange={(e) => updateField("status", e.target.value)}
                  disabled={saving}
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">Priority</label>
                <select
                  className="form-input"
                  value={form.priority}
                  onChange={(e) => updateField("priority", e.target.value)}
                  disabled={saving}
                >
                  {PRIORITY_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label className="form-label">Due Date</label>
                <input
                  className="form-input"
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => updateField("dueDate", e.target.value)}
                  disabled={saving}
                />
              </div>

              <div className="form-field">
                <label className="form-label">Recurrence</label>
                <select
                  className="form-input"
                  value={form.recurrence}
                  onChange={(e) => updateField("recurrence", e.target.value)}
                  disabled={saving}
                >
                  {RECURRENCE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="modal-actions">
              <button
                className="modal-btn-secondary"
                onClick={closeModal}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                className="modal-btn-primary"
                onClick={handleSave}
                disabled={saving}
              >
                {saving
                  ? "Saving…"
                  : modalMode === "edit"
                  ? "Save Changes"
                  : "Create Task"}
              </button>
            </div>
          </div>
        </div>
      )}

      {openThread && (
        <TaskComms
          task={openThread}
          users={members}
          actor={actor}
          onClose={closeComms}
          onChanged={refreshCounts}
        />
      )}

      {deleteTarget && (
        <div className="modal-overlay" onClick={cancelDelete}>
          <div
            className="modal-panel modal-panel-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-title">Delete Task</div>
            <p className="modal-text">
              Are you sure you want to delete{" "}
              <span className="modal-emphasis">{deleteTarget.title}</span>? This
              action cannot be undone.
            </p>
            <div className="modal-actions">
              <button
                className="modal-btn-secondary"
                onClick={cancelDelete}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                className="modal-btn-danger"
                onClick={confirmDelete}
                disabled={deleting}
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export default Tasks;
