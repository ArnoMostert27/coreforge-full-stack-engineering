// src/pages/Kanban.jsx
// V2: every move raises an in-house notification and is logged in the task's
// Comms thread. The speech-bubble on a card opens that thread.
// Done cards show how many days are left before they are deleted (30 days).

import { useState, useEffect, useMemo } from "react";
import { MessageSquareText } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { taskAssigneeIds, taskAssigneeNames, isAssignedTo } from "../utils/taskPeople";
import TaskComms from "../components/TaskComms";
import { useActor } from "../hooks/useActor";
import { notify } from "../services/activityService";
import { logStatusChange, countCommsByTask, getMyCommReads } from "../services/taskCommService";
import { emailKey } from "../utils/people";
import { listTasks, updateTaskStatus, doneDaysLeft, DONE_RETENTION_DAYS } from "../services/taskService";
import { listProjects } from "../services/projectService";
import { listUsers } from "../services/userService";
import { toDisplay } from "../utils/dates";
import "./Kanban.css";

const COLUMNS = [
  { key: "backlog", label: "Backlog" },
  { key: "todo", label: "To Do" },
  { key: "in-progress", label: "In Progress" },
  { key: "review", label: "Review" },
  { key: "done", label: "Done" },
];

function columnLabel(key) {
  return COLUMNS.find((c) => c.key === key)?.label || key;
}

function memberName(u) {
  return u?.displayName || u?.email || "";
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function Kanban() {
  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dragId, setDragId] = useState(null);
  const [overColumn, setOverColumn] = useState(null);

  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [commsTask, setCommsTask] = useState(null);
  const [commCounts, setCommCounts] = useState({});
  const actor = useActor();

  // Unread comms per task (posted by someone else since you last opened the thread).
  async function refreshCommCounts() {
    try {
      const reads = await getMyCommReads();
      setCommCounts(await countCommsByTask(emailKey(actor.email), reads));
    } catch (err) {
      console.error(err);
    }
  }

  async function loadAll() {
    setLoading(true);
    setError("");
    try {
      const [taskData, projectData, memberData] = await Promise.all([
        listTasks(),
        listProjects(),
        listUsers(),
      ]);
      setTasks(taskData);
      setProjects(projectData);
      setMembers(memberData);
    } catch (err) {
      console.error(err);
      setError("Could not load board.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Deferred one tick so loading doesn't set state inside the effect body.
    Promise.resolve().then(() => {
      loadAll();
      refreshCommCounts();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function projectName(projectId) {
    if (!projectId) return null;
    return projects.find((p) => p.id === projectId)?.name || null;
  }

  // Every assignee's name, joined ("Arno Mostert, Christo Bezuidenhout").
  function assigneeLabel(task) {
    const names = taskAssigneeNames(task);
    const list = taskAssigneeIds(task).map((id, i) => {
      const found = members.find((m) => m.id === id);
      return found ? memberName(found) : names[i] || "Unknown member";
    });
    return list.length ? list.join(", ") : null;
  }

  const visibleTasks = useMemo(() => {
    if (assigneeFilter === "all") return tasks;
    if (assigneeFilter === "unassigned") return tasks.filter((t) => taskAssigneeIds(t).length === 0);
    const picked = members.find((m) => m.id === assigneeFilter);
    const email = String(picked?.email || "").toLowerCase();
    const ids = email ? members.filter((m) => String(m.email || "").toLowerCase() === email).map((m) => m.id) : [assigneeFilter];
    return tasks.filter((t) => isAssignedTo(t, ids));
  }, [tasks, assigneeFilter, members]);

  function handleDragStart(taskId) {
    setDragId(taskId);
  }
  function handleDragEnd() {
    setDragId(null);
    setOverColumn(null);
  }
  function handleDragOver(e, columnKey) {
    e.preventDefault();
    if (overColumn !== columnKey) setOverColumn(columnKey);
  }

  async function handleDrop(e, columnKey) {
    e.preventDefault();
    const taskId = dragId;
    setOverColumn(null);
    setDragId(null);
    if (!taskId) return;

    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === columnKey) return;

    // Optimistic move.
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: columnKey, completedAt: columnKey === "done" ? new Date() : null } : t))
    );

    try {
      // Pass the full task so recurrence can regenerate on completion.
      await updateTaskStatus(task, columnKey);
      const from = columnLabel(task.status);
      const to = columnLabel(columnKey);
      logStatusChange(task, from, to, actor);
      notify({
        type: "kanban",
        title: columnKey === "done" ? "Task completed" : "Task moved",
        description: `${task.title}: ${from} → ${to}`,
        link: "/kanban",
        actor,
      });
      // If it became done and was recurring, a new task now exists — reload.
      if (columnKey === "done" && task.recurrence && task.recurrence !== "none") {
        await loadAll();
      }
    } catch (err) {
      console.error(err);
      setError("Could not move task. Refreshing…");
      await loadAll();
    }
  }

  return (
    <AppLayout>
      <div className="kanban-head">
        <div className="page-title">Kanban</div>
      </div>

      {!loading && !error && (
        <div className="kanban-controls">
          <label className="kanban-filter-label">Assignee</label>
          <select
            className="kanban-filter"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
          >
            <option value="all">Everyone</option>
            <option value="unassigned">Unassigned</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {memberName(m)}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading && <div className="kanban-status">Loading board…</div>}
      {error && <div className="kanban-status kanban-error">{error}</div>}

      {!loading && !error && (
        <div className="kanban-board">
          {COLUMNS.map((col) => {
            const columnTasks = visibleTasks.filter((t) => t.status === col.key);
            return (
              <div
                key={col.key}
                className={
                  "kanban-column" + (overColumn === col.key ? " is-over" : "")
                }
                onDragOver={(e) => handleDragOver(e, col.key)}
                onDrop={(e) => handleDrop(e, col.key)}
              >
                <div className="kanban-column-head">
                  <span className="kanban-column-title">
                    {col.label}
                    {col.key === "done" && <span className="kanban-column-note">Auto-deletes after {DONE_RETENTION_DAYS} days</span>}
                  </span>
                  <span className="kanban-column-count">
                    {columnTasks.length}
                  </span>
                </div>

                <div className="kanban-column-body">
                  {columnTasks.length === 0 && (
                    <div className="kanban-column-empty">—</div>
                  )}

                  {columnTasks.map((t) => {
                    const who = assigneeLabel(t);
                    return (
                      <div
                        key={t.id}
                        className={
                          "kanban-card" + (dragId === t.id ? " is-dragging" : "")
                        }
                        draggable
                        onDragStart={() => handleDragStart(t.id)}
                        onDragEnd={handleDragEnd}
                      >
                        <div className="kanban-card-top">
                          <div className="kanban-card-title">{t.title}</div>
                          <div className="kanban-card-icons">
                            <button
                              className="kanban-comms-btn"
                              title="Task communications"
                              onClick={() => setCommsTask(t)}
                              onMouseDown={(e) => e.stopPropagation()}
                            >
                              <MessageSquareText size={13} strokeWidth={1.75} />
                              {commCounts[t.id] && commCounts[t.id].unread > 0 && <span className="tc-unread-dot">{commCounts[t.id].unread}</span>}
                            </button>
                            {who && who.split(", ").slice(0, 3).map((name, i) => (
                              <span className="kanban-avatar" title={who} key={i} style={i > 0 ? { marginLeft: "-6px" } : undefined}>
                                {initials(name)}
                              </span>
                            ))}
                            {who && who.split(", ").length > 3 && (
                              <span className="kanban-avatar" title={who} style={{ marginLeft: "-6px" }}>+{who.split(", ").length - 3}</span>
                            )}
                          </div>
                        </div>

                        <div className="kanban-card-meta">
                          {projectName(t.projectId) && (
                            <span className="kanban-card-project">
                              {projectName(t.projectId)}
                            </span>
                          )}
                          <span
                            className={
                              "kanban-card-priority priority-" + t.priority
                            }
                          >
                            {t.priority}
                          </span>
                        </div>

                        {t.dueDate && (
                          <div className="kanban-card-due">
                            {toDisplay(t.dueDate)}
                          </div>
                        )}

                        {t.status === "done" && (
                          <div className={"kanban-card-expiry" + (doneDaysLeft(t) <= 3 ? " is-soon" : "")}>
                            {doneDaysLeft(t) === 0 ? "Deletes today" : `Deletes in ${doneDaysLeft(t)} day${doneDaysLeft(t) === 1 ? "" : "s"}`}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {commsTask && (
        <TaskComms
          task={commsTask}
          users={members}
          actor={actor}
          onClose={() => setCommsTask(null)}
          onChanged={refreshCommCounts}
        />
      )}
    </AppLayout>
  );
}

export default Kanban;
