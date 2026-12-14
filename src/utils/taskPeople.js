// src/utils/taskPeople.js
// Tasks can have several assignees (Dec 2026).
//
// Stored on each task:
//   assigneeIds   [users/{id}, …]   source of truth
//   assigneeNames [name, …]         same order, so lists render without a lookup
//   assigneeId / assigneeName       the FIRST assignee, kept for older code and
//                                   older tasks (a task saved before Dec 2026
//                                   only has these two fields).
//
// Always read assignees through these helpers so old and new tasks both work.

export function taskAssigneeIds(task) {
  const list = Array.isArray(task?.assigneeIds) ? task.assigneeIds.filter(Boolean) : [];
  if (list.length) return list;
  return task?.assigneeId ? [task.assigneeId] : [];
}

export function taskAssigneeNames(task) {
  const list = Array.isArray(task?.assigneeNames) ? task.assigneeNames.filter(Boolean) : [];
  if (list.length) return list;
  return task?.assigneeName ? [task.assigneeName] : [];
}

// Is any of these user ids assigned to the task? ids: array or Set.
export function isAssignedTo(task, ids) {
  const set = ids instanceof Set ? ids : new Set(ids || []);
  return taskAssigneeIds(task).some((id) => set.has(id));
}

// The fields to save for a list of assignees.
export function assigneeFields(ids, names) {
  const cleanIds = (ids || []).filter(Boolean);
  const cleanNames = cleanIds.map((_, i) => String((names || [])[i] || "").trim());
  return {
    assigneeIds: cleanIds,
    assigneeNames: cleanNames,
    assigneeId: cleanIds[0] || null,
    assigneeName: cleanNames[0] || null,
  };
}

// "Arno Mostert, Christo Bezuidenhout" (or a fallback).
export function assigneeText(task, fallback = "Unassigned") {
  const names = taskAssigneeNames(task);
  return names.length ? names.join(", ") : fallback;
}
