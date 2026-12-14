// src/pages/Meetings.jsx
// V2: past meetings stay browsable with their minutes. Changes notify the team.
// Dec 2026: every meeting has ONE minute-taker. They're notified when assigned
// and are the only person who can upload the minutes (PDF → /minutes/:id).

import { useState, useEffect, useMemo } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import { useAuth } from "../context/AuthContext";
import { useActor } from "../hooks/useActor";
import { notify } from "../services/activityService";
import { deleteMinutesForMeeting, meetingHeld } from "../services/minutesService";
import { listOfficialMinutes, deleteOfficialMinutes, notifyMinutesTaker, meetingWhen } from "../services/officialMinutesService";
import { listUsers } from "../services/userService";
import { teamDirectory } from "../utils/people";
import {
  createMeeting,
  listMeetings,
  updateMeeting,
  deleteMeeting,
} from "../services/meetingService";
import { toInputValue, toDisplay, toDate } from "../utils/dates";
import "../components/Modal.css";
import "./Meetings.css";

const TYPE_OPTIONS = [
  { value: "internal", label: "Internal" },
  { value: "client", label: "Client" },
  { value: "planning", label: "Planning" },
  { value: "review", label: "Review" },
];

const STATUS_OPTIONS = [
  { value: "scheduled", label: "Scheduled" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const EMPTY_FORM = {
  title: "",
  date: "",
  time: "",
  duration: "",
  participants: "",
  type: "internal",
  agenda: "",
  notes: "",
  actionItems: "",
  status: "scheduled",
  minutesTakerEmail: "",
};

function typeLabel(v) {
  return TYPE_OPTIONS.find((t) => t.value === v)?.label || v;
}
function statusLabel(v) {
  return STATUS_OPTIONS.find((s) => s.value === v)?.label || v;
}

const VIEW_TABS = [
  { value: "all", label: "All" },
  { value: "upcoming", label: "Upcoming" },
  { value: "past", label: "Past" },
];

function dateMillis(m) {
  const d = toDate(m.date);
  return d ? d.getTime() : 0;
}

function Meetings() {
  const { user } = useAuth();
  const actor = useActor();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [meetings, setMeetings] = useState([]);
  const [minutesById, setMinutesById] = useState({});
  const [directory, setDirectory] = useState([]);
  const [view, setView] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [modalMode, setModalMode] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [list, official, users] = await Promise.all([
        listMeetings(),
        listOfficialMinutes().catch(() => []),
        listUsers().catch(() => []),
      ]);
      setMeetings(list);
      setMinutesById(Object.fromEntries(official.map((m) => [m.id, m])));
      setDirectory(teamDirectory(users));
    } catch (err) {
      console.error(err);
      setError("Could not load meetings.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  // Older notification links (/meetings?minutes=<id>) go to the minutes page.
  const minutesParam = searchParams.get("minutes");
  useEffect(() => {
    if (minutesParam) navigate("/minutes/" + minutesParam, { replace: true });
  }, [minutesParam, navigate]);

  function minutesLabel(m) {
    const rec = minutesById[m.id];
    if (rec) return rec.approvalStatus === "approved" ? "Minutes ✓" : "Minutes · awaiting approval";
    return meetingHeld(m) ? "Minutes · not uploaded" : "Minutes";
  }

  const visibleMeetings = useMemo(() => {
    if (view === "upcoming") {
      return meetings.filter((m) => !meetingHeld(m) && m.status !== "cancelled").sort((a, b) => dateMillis(a) - dateMillis(b));
    }
    if (view === "past") {
      return meetings.filter((m) => meetingHeld(m)).sort((a, b) => dateMillis(b) - dateMillis(a));
    }
    return meetings;
  }, [meetings, view]);

  function openCreate() {
    setModalMode("create");
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError("");
  }
  function openEdit(m) {
    setModalMode("edit");
    setEditingId(m.id);
    setForm({
      title: m.title || "",
      date: toInputValue(m.date),
      time: m.time || "",
      duration: m.duration || "",
      participants: m.participants || "",
      type: m.type || "internal",
      agenda: m.agenda || "",
      notes: m.notes || "",
      actionItems: m.actionItems || "",
      status: m.status || "scheduled",
      minutesTakerEmail: m.minutesTakerEmail || "",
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
  function field(f, v) {
    setForm((prev) => ({ ...prev, [f]: v }));
  }

  async function handleSave() {
    setFormError("");
    if (!form.title.trim()) {
      setFormError("Meeting title is required.");
      return;
    }
    if (!form.minutesTakerEmail) {
      setFormError("Choose who takes the minutes for this meeting.");
      return;
    }
    const taker = directory.find((p) => p.email === form.minutesTakerEmail);
    const data = { ...form, minutesTakerName: taker?.name || form.minutesTakerEmail };
    const previousTaker = modalMode === "edit" ? (meetings.find((m) => m.id === editingId)?.minutesTakerEmail || "") : "";
    const when = meetingWhen({ date: form.date ? new Date(form.date + "T00:00:00") : null, time: form.time });
    setSaving(true);
    try {
      if (modalMode === "edit" && editingId) {
        await updateMeeting(editingId, data);
        if (data.minutesTakerEmail !== previousTaker) {
          notifyMinutesTaker({ takerEmail: data.minutesTakerEmail, meetingTitle: form.title.trim(), when, link: "/minutes/" + editingId, actor });
        }
        notify({
          type: "meeting",
          title: form.status === "cancelled" ? "Meeting cancelled" : "Meeting updated",
          description: `${form.title} — ${toDisplay(form.date ? new Date(form.date + "T00:00:00") : null)}${form.time ? " " + form.time : ""}`,
          link: "/meetings",
          actor,
        });
      } else {
        const newId = await createMeeting(data, user?.uid);
        notifyMinutesTaker({ takerEmail: data.minutesTakerEmail, meetingTitle: form.title.trim(), when, link: "/minutes/" + newId, actor });
        notify({
          type: "meeting",
          title: "Meeting scheduled",
          description: `${form.title} — ${toDisplay(form.date ? new Date(form.date + "T00:00:00") : null)}${form.time ? " " + form.time : ""}`,
          link: "/meetings",
          actor,
        });
      }
      closeModal();
      await load();
    } catch (err) {
      console.error(err);
      setFormError("Could not save meeting.");
    } finally {
      setSaving(false);
    }
  }

  function askDelete(m) {
    setDeleteTarget({ id: m.id, title: m.title });
  }
  function cancelDelete() {
    if (deleting) return;
    setDeleteTarget(null);
  }
  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteMeeting(deleteTarget.id);
      deleteMinutesForMeeting(deleteTarget.id).catch((err) => console.error(err));
      if (minutesById[deleteTarget.id]) deleteOfficialMinutes(deleteTarget.id).catch((err) => console.error(err));
      notify({ type: "meeting", title: "Meeting deleted", description: deleteTarget.title, link: "/meetings", actor });
      setDeleteTarget(null);
      await load();
    } catch (err) {
      console.error(err);
      setError("Could not delete meeting.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppLayout>
      <div className="mt-head">
        <div className="page-title">Meetings</div>
        <button className="mt-new-btn" onClick={openCreate}>New Meeting</button>
      </div>

      {loading && <div className="mt-status">Loading meetings…</div>}
      {error && <div className="mt-status mt-error">{error}</div>}

      {!loading && !error && meetings.length > 0 && (
        <div className="mt-tabs">
          {VIEW_TABS.map((t) => (
            <button key={t.value} className={"mt-tab" + (view === t.value ? " is-active" : "")} onClick={() => setView(t.value)}>
              {t.label}
            </button>
          ))}
        </div>
      )}

      {!loading && !error && meetings.length > 0 && visibleMeetings.length === 0 && (
        <div className="mt-empty">{view === "past" ? "No meetings have been held yet." : "No upcoming meetings."}</div>
      )}

      {!loading && !error && meetings.length === 0 && (
        <div className="mt-empty">No meetings yet. Schedule your first meeting.</div>
      )}

      {!loading && !error && visibleMeetings.length > 0 && (
        <div className="mt-table">
          <div className="mt-row mt-row-header">
            <div className="mt-cell mt-cell-title">Title</div>
            <div className="mt-cell mt-cell-type">Type</div>
            <div className="mt-cell mt-cell-date">Date</div>
            <div className="mt-cell mt-cell-time">Time</div>
            <div className="mt-cell mt-cell-status">Status</div>
            <div className="mt-cell mt-cell-actions">Actions</div>
          </div>

          {visibleMeetings.map((m) => (
            <div className="mt-row" key={m.id}>
              <div className="mt-cell mt-cell-title">{m.title}</div>
              <div className="mt-cell mt-cell-type">
                <span className={"mt-type type-" + m.type}>{typeLabel(m.type)}</span>
              </div>
              <div className="mt-cell mt-cell-date">{toDisplay(m.date)}</div>
              <div className="mt-cell mt-cell-time">{m.time || "—"}</div>
              <div className="mt-cell mt-cell-status">
                <span className={"mt-badge status-" + m.status}>{statusLabel(m.status)}</span>
              </div>
              <div className="mt-cell mt-cell-actions">
                <button className={"mt-action-btn mt-minutes-btn" + (meetingHeld(m) ? "" : " is-muted")} onClick={() => navigate("/minutes/" + m.id)} title={m.minutesTakerName ? "Minutes taker: " + m.minutesTakerName : "No minutes taker set"}>
                  {minutesLabel(m)}
                </button>
                <button className="mt-action-btn" onClick={() => openEdit(m)}>Edit</button>
                <button className="mt-action-btn mt-action-danger" onClick={() => askDelete(m)}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalMode && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{modalMode === "edit" ? "Edit Meeting" : "New Meeting"}</div>
            {formError && <div className="form-error">{formError}</div>}

            <div className="form-field">
              <label className="form-label">Title</label>
              <input className="form-input" value={form.title} onChange={(e) => field("title", e.target.value)} disabled={saving} autoFocus />
            </div>

            <div className="form-row">
              <div className="form-field">
                <label className="form-label">Date</label>
                <input className="form-input" type="date" value={form.date} onChange={(e) => field("date", e.target.value)} disabled={saving} />
              </div>
              <div className="form-field">
                <label className="form-label">Time</label>
                <input className="form-input" type="time" value={form.time} onChange={(e) => field("time", e.target.value)} disabled={saving} />
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label className="form-label">Duration</label>
                <input className="form-input" value={form.duration} onChange={(e) => field("duration", e.target.value)} disabled={saving} placeholder="1h" />
              </div>
              <div className="form-field">
                <label className="form-label">Type</label>
                <select className="form-input" value={form.type} onChange={(e) => field("type", e.target.value)} disabled={saving}>
                  {TYPE_OPTIONS.map((t) => (<option key={t.value} value={t.value}>{t.label}</option>))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label className="form-label">Participants</label>
                <input className="form-input" value={form.participants} onChange={(e) => field("participants", e.target.value)} disabled={saving} placeholder="Comma-separated" />
              </div>
              <div className="form-field">
                <label className="form-label">Status</label>
                <select className="form-input" value={form.status} onChange={(e) => field("status", e.target.value)} disabled={saving}>
                  {STATUS_OPTIONS.map((s) => (<option key={s.value} value={s.value}>{s.label}</option>))}
                </select>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Minutes taker</label>
              <select className="form-input" value={form.minutesTakerEmail} onChange={(e) => field("minutesTakerEmail", e.target.value)} disabled={saving}>
                <option value="">Choose who takes the minutes…</option>
                {directory.map((p) => (<option key={p.email} value={p.email}>{p.name}{p.email === actor.email ? " (me)" : ""}</option>))}
              </select>
              <span className="form-hint">They're notified now. After the meeting, only they can upload the minutes.</span>
            </div>

            <div className="form-field">
              <label className="form-label">Agenda</label>
              <textarea className="form-input form-textarea" value={form.agenda} onChange={(e) => field("agenda", e.target.value)} disabled={saving} rows={2} />
            </div>

            <div className="form-field">
              <label className="form-label">Notes</label>
              <textarea className="form-input form-textarea" value={form.notes} onChange={(e) => field("notes", e.target.value)} disabled={saving} rows={2} />
            </div>

            <div className="form-field">
              <label className="form-label">Action Items</label>
              <textarea className="form-input form-textarea" value={form.actionItems} onChange={(e) => field("actionItems", e.target.value)} disabled={saving} rows={2} />
            </div>

            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={closeModal} disabled={saving}>Cancel</button>
              <button className="modal-btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? "Saving…" : modalMode === "edit" ? "Save Changes" : "Create Meeting"}
              </button>
            </div>
          </div>
        </div>
      )}


      {deleteTarget && (
        <div className="modal-overlay" onClick={cancelDelete}>
          <div className="modal-panel modal-panel-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Delete Meeting</div>
            <p className="modal-text">
              Delete <span className="modal-emphasis">{deleteTarget.title}</span>? This action cannot be undone.
            </p>
            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={cancelDelete} disabled={deleting}>Cancel</button>
              <button className="modal-btn-danger" onClick={confirmDelete} disabled={deleting}>
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export default Meetings;