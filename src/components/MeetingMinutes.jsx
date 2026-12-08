// src/components/MeetingMinutes.jsx
// Read every attendee's minutes for a meeting and add / edit your own.

import { useState, useEffect } from "react";
import {
  listMinutes,
  saveMinutes,
  deleteMinutes,
  meetingHeld,
} from "../services/minutesService";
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

function MeetingMinutes({ meeting, actor, onClose, onChanged }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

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
        title: mine ? "Minutes updated" : "Minutes added",
        description: `${actor.name} on "${meeting.title}" (${toDisplay(meeting.date)})`,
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

  return (
    <div className="modal-overlay" onClick={() => !saving && onClose()}>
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
                  <div className="mm-block-label">Summary</div>
                  <div className="mm-block">{e.summary}</div>
                  {e.decisions && (<><div className="mm-block-label">Decisions</div><div className="mm-block">{e.decisions}</div></>)}
                  {e.actionItems && (<><div className="mm-block-label">Action items</div><div className="mm-block">{e.actionItems}</div></>)}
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
              <label className="form-label">Action items (who, what, when)</label>
              <textarea className="form-input form-textarea" rows={3} value={form.actionItems} onChange={(e) => setForm((f) => ({ ...f, actionItems: e.target.value }))} disabled={saving} />
            </div>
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
    </div>
  );
}

export default MeetingMinutes;
