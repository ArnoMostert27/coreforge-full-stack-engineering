// src/pages/Workload.jsx
// Team workload: who is carrying what. Open tasks, overdue, due this week,
// urgent/high priority and this week's meetings per person, plus a load meter.

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { taskAssigneeIds } from "../utils/taskPeople";
import { listTasks } from "../services/taskService";
import { listUsers } from "../services/userService";
import { listProjects } from "../services/projectService";
import { listCompanyEntries } from "../services/scheduleService";
import { cached } from "../utils/readCache";
import { teamDirectory, initials } from "../utils/people";
import { toDate, toDisplay } from "../utils/dates";
import "./Workload.css";

const DAY = 86400000;

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

// Simple load score: each open task 1, high/urgent +1, overdue +2, meeting this week 0.5.
function loadLevel(score) {
  if (score >= 14) return { label: "Overloaded", tone: "bad" };
  if (score >= 8) return { label: "Busy", tone: "warn" };
  if (score >= 3) return { label: "Healthy", tone: "ok" };
  return { label: "Light", tone: "dim" };
}

function build(tasks, users, projects, entries) {
  const dir = teamDirectory(users);
  const idToEmail = {};
  users.forEach((u) => { idToEmail[u.id] = String(u.email || "").toLowerCase(); });
  const projectName = Object.fromEntries(projects.map((p) => [p.id, p.name]));
  const today = startOfDay();
  const weekEnd = new Date(today.getTime() + 7 * DAY);

  const people = dir.map((p) => ({ ...p, open: [], overdue: 0, dueWeek: 0, high: 0, meetings: 0 }));
  const byEmail = Object.fromEntries(people.map((p) => [p.email, p]));
  const unassigned = { email: "", name: "Unassigned", open: [], overdue: 0, dueWeek: 0, high: 0, meetings: 0 };

  // A task with several assignees counts for each of them.
  tasks.filter((t) => t.status !== "done").forEach((t) => {
    const owners = Array.from(new Set(taskAssigneeIds(t).map((id) => byEmail[idToEmail[id] || ""]).filter(Boolean)));
    const due = toDate(t.dueDate);
    (owners.length ? owners : [unassigned]).forEach((p) => {
      const item = { id: t.id, title: t.title, project: projectName[t.projectId], due, priority: t.priority, status: t.status };
      p.open.push(item);
      if (due && due < today) { p.overdue += 1; item.overdue = true; }
      else if (due && due < weekEnd) p.dueWeek += 1;
      if (t.priority === "high" || t.priority === "urgent" || t.priority === "critical") p.high += 1;
    });
  });

  entries.filter((e) => e.status !== "cancelled" && e.status !== "declined").forEach((e) => {
    const d = toDate(e.date);
    if (!d || d < today || d >= weekEnd) return;
    (e.attendeeEmails || []).forEach((em) => { if (byEmail[em]) byEmail[em].meetings += 1; });
  });

  const all = [...people, ...(unassigned.open.length ? [unassigned] : [])].map((p) => {
    const score = p.open.length + p.high + p.overdue * 2 + p.meetings * 0.5;
    p.open.sort((a, b) => (b.overdue ? 1 : 0) - (a.overdue ? 1 : 0) || (a.due || Infinity) - (b.due || Infinity));
    return { ...p, score, level: loadLevel(score) };
  });
  const max = Math.max(1, ...all.map((p) => p.score));
  return { all, max };
}

function Workload() {
  const [state, setState] = useState({ loading: true, error: "", data: null });

  function fetchAll(force) {
    const opt = force ? 0 : undefined;
    return Promise.all([
      cached("tasks", listTasks, opt), cached("users", listUsers, opt), cached("projects", listProjects, opt),
      cached("companyentries", listCompanyEntries, opt).catch(() => []),
    ])
      .then(([t, u, p, e]) => setState({ loading: false, error: "", data: build(t, u, p, e) }))
      .catch((err) => { console.error(err); setState({ loading: false, error: "Could not load workload.", data: null }); });
  }

  useEffect(() => { fetchAll(false); }, []);

  const d = state.data;
  return (
    <AppLayout>
      <div className="page-title">Team workload</div>
      <div className="wl-head">
        <div>
          <h1 className="wl-title">Who's carrying what</h1>
          <p className="wl-lead">Open tasks, what's overdue, what's due in the next 7 days, and this week's meetings — per person.</p>
        </div>
        <button className="wl-btn" onClick={() => { setState((s) => ({ ...s, loading: true })); fetchAll(true); }} disabled={state.loading}><RefreshCw size={13} /> Refresh</button>
      </div>

      {state.loading && !d && <div className="wl-status">Loading…</div>}
      {state.error && <div className="wl-status is-error">{state.error}</div>}

      {d && (
        <div className="wl-grid">
          {d.all.map((p) => (
            <section className="wl-card" key={p.email || "unassigned"}>
              <div className="wl-card-top">
                <span className="wl-avatar">{p.email ? initials(p.name) : "?"}</span>
                <span className="wl-name">
                  {p.name}
                  {p.role && <span className="wl-role">{p.role}</span>}
                </span>
                <span className={"wl-level tone-" + p.level.tone}>{p.level.label}</span>
              </div>
              <div className="wl-meter"><i className={"tone-" + p.level.tone} style={{ width: Math.round((p.score / d.max) * 100) + "%" }} /></div>
              <div className="wl-nums">
                <div><b>{p.open.length}</b><span>Open</span></div>
                <div className={p.overdue ? "is-bad" : ""}><b>{p.overdue}</b><span>Overdue</span></div>
                <div><b>{p.dueWeek}</b><span>Due 7 days</span></div>
                <div><b>{p.high}</b><span>High priority</span></div>
                <div><b>{p.meetings}</b><span>Meetings</span></div>
              </div>
              <div className="wl-tasks">
                {p.open.length === 0 && <div className="wl-empty">No open tasks.</div>}
                {p.open.slice(0, 5).map((t) => (
                  <Link className="wl-task" to={"/tasks?comms=" + t.id} key={t.id}>
                    <span className={"wl-dot pri-" + (t.priority || "medium")} />
                    <span className="wl-task-main">
                      <span className="wl-task-title">{t.title}</span>
                      <span className="wl-task-sub">{[t.project, t.due ? (t.overdue ? "overdue · " : "due ") + toDisplay(t.due) : "no due date"].filter(Boolean).join(" · ")}</span>
                    </span>
                  </Link>
                ))}
                {p.open.length > 5 && <Link className="wl-more" to="/tasks">+ {p.open.length - 5} more in Tasks →</Link>}
              </div>
            </section>
          ))}
        </div>
      )}
    </AppLayout>
  );
}

export default Workload;
