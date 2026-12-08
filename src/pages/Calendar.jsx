// src/pages/Calendar.jsx
// Two views:
//   My Calendar      — your personal entries + CoreForge entries you're part of
//                      (pending ones shown dashed until everyone accepts).
//   Company Calendar — everything dated across CoreForge + confirmed CoreForge entries.
// CoreForge entries need every selected attendee to accept before they're scheduled.

import { useState, useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plus, Check, X, User, Building2 } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { useActor } from "../hooks/useActor";
import { loadCalendarEvents } from "../services/calendarService";
import { listUsers } from "../services/userService";
import {
  ENTRY_KINDS,
  kindLabel,
  listMyEntries,
  listCompanyEntries,
  createSeries,
  updateEntry,
  respondToEntry,
  respondToSeries,
  REPEATS,
  repeatLabel,
  cancelEntry,
  deleteEntry,
} from "../services/scheduleService";
import { toDate, toDisplay, toInputValue } from "../utils/dates";
import { teamDirectory, initials } from "../utils/people";
import "../components/Modal.css";
import "./Calendar.css";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const TYPE_FILTERS = [
  { value: "all", label: "All" },
  { value: "coreforge", label: "CoreForge entries" },
  { value: "task", label: "Tasks" },
  { value: "meeting", label: "Meetings" },
  { value: "invoice", label: "Invoices" },
  { value: "contract", label: "Contracts" },
  { value: "deployment", label: "Deployments" },
];

const STATUS_LABEL = {
  confirmed: "Scheduled",
  pending: "Awaiting approval",
  declined: "Declined",
  cancelled: "Cancelled",
};

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function isoDate(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function whenText(entry) {
  const t = entry.startTime ? " · " + entry.startTime + (entry.endTime ? "–" + entry.endTime : "") : "";
  return toDisplay(entry.date) + t;
}

const EMPTY_FORM = {
  title: "",
  scope: "personal",
  kind: "event",
  date: "",
  startTime: "",
  endTime: "",
  notes: "",
  attendeeEmails: [],
  repeat: "none",
  repeatCount: 6,
};

// One row per repeating series in the approvals list (the first upcoming one).
function dedupeSeries(list) {
  const seen = new Set();
  return list.filter((e) => {
    if (!e.seriesId) return true;
    if (seen.has(e.seriesId)) return false;
    seen.add(e.seriesId);
    return true;
  });
}

function Calendar() {
  const navigate = useNavigate();
  const actor = useActor();
  const [searchParams, setSearchParams] = useSearchParams();

  const [view, setView] = useState("mine");
  const [events, setEvents] = useState([]);
  const [myEntries, setMyEntries] = useState([]);
  const [companyEntries, setCompanyEntries] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());

  const [formMode, setFormMode] = useState(null); // "create" | "edit"
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [detailId, setDetailId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [detailError, setDetailError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [agg, mine, company, users] = await Promise.all([
        loadCalendarEvents(),
        listMyEntries(actor.email).catch(() => []),
        listCompanyEntries().catch(() => []),
        listUsers(),
      ]);
      setEvents(agg);
      setMyEntries(mine);
      setCompanyEntries(company);
      setDirectory(teamDirectory(users));
    } catch (err) {
      console.error(err);
      setError("Could not load calendar.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (actor.email) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor.email]);

  // All entries visible to me, de-duplicated (my own coreforge entries are in both lists).
  const allEntries = useMemo(() => {
    const map = new Map();
    [...myEntries, ...companyEntries].forEach((e) => map.set(e.id, e));
    return Array.from(map.values());
  }, [myEntries, companyEntries]);

  // Notification links open an entry directly: /calendar?entry=<id>
  const entryParam = searchParams.get("entry");
  const detail = allEntries.find((e) => e.id === (detailId || entryParam)) || null;

  function myResponse(entry) {
    return (entry.attendees || []).find((a) => a.email === actor.email)?.response || null;
  }

  const awaitingMe = useMemo(
    () => companyEntries.filter((e) => e.status === "pending" && myResponse(e) === "pending"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [companyEntries, actor.email]
  );
  const waitingOnOthers = useMemo(
    () => myEntries.filter((e) => e.scope === "coreforge" && (e.status === "pending" || e.status === "declined")),
    [myEntries]
  );

  // Calendar items for the current view, as { id, title, date, type, entry?, link? }.
  const items = useMemo(() => {
    if (view === "company") {
      return events.map((ev) => (ev.entryId ? { ...ev, entry: allEntries.find((x) => x.id === ev.entryId) } : ev));
    }
    return allEntries
      .filter((e) => e.status !== "cancelled")
      .filter((e) => e.scope === "personal" ? e.ownerEmail === actor.email : (e.attendeeEmails || []).includes(actor.email))
      .map((e) => ({
        id: "entry-" + e.id,
        title: (e.startTime ? e.startTime + " " : "") + e.title,
        date: toDate(e.date),
        type: e.scope === "personal" ? "personal" : "coreforge",
        entry: e,
      }))
      .filter((x) => x.date);
  }, [view, events, allEntries, actor.email]);

  const filteredItems = useMemo(() => {
    if (view === "mine" || typeFilter === "all") return items;
    return items.filter((e) => e.type === typeFilter);
  }, [items, typeFilter, view]);

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const result = [];
    for (let i = 0; i < first.getDay(); i++) result.push(null);
    for (let d = 1; d <= daysInMonth; d++) result.push(new Date(viewYear, viewMonth, d));
    return result;
  }, [viewYear, viewMonth]);

  function itemsForDay(day) {
    return filteredItems.filter((e) => sameDay(e.date, day));
  }

  function prevMonth() {
    if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); } else setViewMonth((m) => m - 1);
  }
  function nextMonth() {
    if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); } else setViewMonth((m) => m + 1);
  }
  function goToday() {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
  }

  // ---- create / edit ----
  function openCreate(day) {
    setFormMode("create");
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      date: day ? isoDate(day) : isoDate(new Date()),
      attendeeEmails: directory.map((p) => p.email).filter((e) => e !== actor.email),
    });
    setFormError("");
  }

  function openEdit(entry) {
    setDetailId(null);
    if (entryParam) setSearchParams({}, { replace: true });
    setFormMode("edit");
    setEditing(entry);
    setForm({
      title: entry.title || "",
      scope: entry.scope,
      kind: entry.kind || "event",
      date: toInputValue(entry.date),
      startTime: entry.startTime || "",
      endTime: entry.endTime || "",
      notes: entry.notes || "",
      attendeeEmails: (entry.attendeeEmails || []).filter((e) => e !== actor.email),
    });
    setFormError("");
  }

  function closeForm() {
    if (saving) return;
    setFormMode(null);
    setEditing(null);
  }

  function field(f, v) {
    setForm((prev) => ({ ...prev, [f]: v }));
  }

  function toggleAttendee(email) {
    setForm((prev) => ({
      ...prev,
      attendeeEmails: prev.attendeeEmails.includes(email)
        ? prev.attendeeEmails.filter((e) => e !== email)
        : [...prev.attendeeEmails, email],
    }));
  }

  const otherPeople = directory.filter((p) => p.email !== actor.email);

  async function handleSave() {
    setFormError("");
    if (!form.title.trim()) return setFormError("Title is required.");
    if (!form.date) return setFormError("Pick a date.");
    if (form.startTime && form.endTime && form.endTime <= form.startTime) return setFormError("End time must be after start time.");
    if (form.scope === "coreforge" && form.attendeeEmails.length === 0 && otherPeople.length > 0) {
      return setFormError("Select at least one person to approve this CoreForge entry.");
    }
    setSaving(true);
    try {
      if (formMode === "edit" && editing) {
        await updateEntry(editing, form, actor, directory);
      } else {
        await createSeries(form, actor, directory);
      }
      setFormMode(null);
      setEditing(null);
      await load();
    } catch (err) {
      console.error(err);
      setFormError("Could not save. " + (err.message || ""));
    } finally {
      setSaving(false);
    }
  }

  // ---- detail actions ----
  function closeDetail() {
    if (busy) return;
    setDetailId(null);
    setDetailError("");
    if (entryParam) setSearchParams({}, { replace: true });
  }

  async function runAction(fn) {
    setBusy(true);
    setDetailError("");
    try {
      await fn();
      await load();
    } catch (err) {
      console.error(err);
      setDetailError(err.message || "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  function onItemClick(e, item) {
    e.stopPropagation();
    if (item.entry) setDetailId(item.entry.id);
    else if (item.link) navigate(item.link);
  }

  const isOwner = detail && detail.ownerEmail === actor.email;
  const detailResponse = detail ? myResponse(detail) : null;

  return (
    <AppLayout>
      <div className="cal-head">
        <div className="page-title">Calendar</div>
        <div className="cal-controls">
          <div className="cal-views">
            <button className={"cal-view" + (view === "mine" ? " is-active" : "")} onClick={() => setView("mine")}>
              <User size={13} strokeWidth={2} /> My Calendar
            </button>
            <button className={"cal-view" + (view === "company" ? " is-active" : "")} onClick={() => setView("company")}>
              <Building2 size={13} strokeWidth={2} /> Company Calendar
            </button>
          </div>
          {view === "company" && (
            <select className="cal-filter" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              {TYPE_FILTERS.map((f) => (<option key={f.value} value={f.value}>{f.label}</option>))}
            </select>
          )}
          <button className="cal-nav-btn" onClick={prevMonth}>‹</button>
          <button className="cal-today-btn" onClick={goToday}>Today</button>
          <button className="cal-nav-btn" onClick={nextMonth}>›</button>
          <button className="cal-new-btn" onClick={() => openCreate(null)}><Plus size={13} strokeWidth={2.5} /> New Entry</button>
        </div>
      </div>

      {!loading && (awaitingMe.length > 0 || waitingOnOthers.length > 0) && (
        <div className="cal-approvals">
          {awaitingMe.length > 0 && (
            <div className="cal-approval-group">
              <div className="cal-approval-label">Awaiting your response</div>
              {dedupeSeries(awaitingMe).map((e) => (
                <div className="cal-approval" key={e.id}>
                  <div className="cal-approval-main" onClick={() => setDetailId(e.id)}>
                    <span className="cal-approval-title">{e.title}</span>
                    <span className="cal-approval-meta">{kindLabel(e.kind)} · {whenText(e)} · from {e.ownerName}</span>
                  </div>
                  {e.seriesId ? (
                    <>
                      <button className="cal-accept" disabled={busy} onClick={() => runAction(() => respondToSeries(e.seriesId, "accepted", actor))}><Check size={13} strokeWidth={2.5} /> Accept all</button>
                      <button className="cal-decline" disabled={busy} onClick={() => runAction(() => respondToSeries(e.seriesId, "declined", actor))}><X size={13} strokeWidth={2.5} /> Decline all</button>
                    </>
                  ) : (
                    <>
                      <button className="cal-accept" disabled={busy} onClick={() => runAction(() => respondToEntry(e.id, "accepted", actor))}><Check size={13} strokeWidth={2.5} /> Accept</button>
                      <button className="cal-decline" disabled={busy} onClick={() => runAction(() => respondToEntry(e.id, "declined", actor))}><X size={13} strokeWidth={2.5} /> Decline</button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
          {waitingOnOthers.length > 0 && (
            <div className="cal-approval-group">
              <div className="cal-approval-label">Your requests</div>
              {waitingOnOthers.map((e) => (
                <div className="cal-approval" key={e.id} onClick={() => setDetailId(e.id)}>
                  <div className="cal-approval-main">
                    <span className="cal-approval-title">{e.title}</span>
                    <span className="cal-approval-meta">{whenText(e)}</span>
                  </div>
                  <div className="cal-chips">
                    {(e.attendees || []).filter((a) => a.email !== actor.email).map((a) => (
                      <span key={a.email} className={"cal-chip resp-" + a.response} title={a.name + ": " + a.response}>{initials(a.name)}</span>
                    ))}
                  </div>
                  <span className={"cal-status status-" + e.status}>{STATUS_LABEL[e.status]}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="cal-monthlabel">
        {MONTHS[viewMonth]} {viewYear}
        <span className="cal-monthhint">{view === "mine" ? "Your personal entries and CoreForge entries you're part of" : "Everything scheduled across CoreForge"}</span>
      </div>

      {loading && <div className="cal-status-line">Loading calendar…</div>}
      {error && <div className="cal-status-line cal-error">{error}</div>}

      {!loading && !error && (
        <div className="cal-grid">
          {WEEKDAYS.map((w) => (<div className="cal-weekday" key={w}>{w}</div>))}
          {cells.map((day, i) => {
            if (!day) return <div className="cal-cell cal-cell-empty" key={"e" + i} />;
            const dayItems = itemsForDay(day);
            const isToday = sameDay(day, today);
            return (
              <div className={"cal-cell" + (isToday ? " is-today" : "")} key={day.toISOString()} onClick={() => openCreate(day)} title="Click to add an entry">
                <div className="cal-cell-date">{day.getDate()}<span className="cal-cell-add">+</span></div>
                <div className="cal-cell-events">
                  {dayItems.slice(0, 4).map((ev) => {
                    const pending = ev.entry && ev.entry.status !== "confirmed";
                    return (
                      <div
                        key={ev.id}
                        className={"cal-event type-" + ev.type + (pending ? " is-pending" : "")}
                        title={(ev.source || (ev.type === "personal" ? "Personal" : "CoreForge")) + ": " + ev.title + (pending ? " (" + STATUS_LABEL[ev.entry.status] + ")" : "")}
                        onClick={(e) => onItemClick(e, ev)}
                      >
                        {ev.title}
                      </div>
                    );
                  })}
                  {dayItems.length > 4 && <div className="cal-event-more">+{dayItems.length - 4} more</div>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="cal-legend">
        <span><i className="lg lg-personal" /> Personal</span>
        <span><i className="lg lg-coreforge" /> CoreForge</span>
        <span><i className="lg lg-pending" /> Awaiting approval</span>
      </div>

      {formMode && (
        <div className="modal-overlay" onClick={closeForm}>
          <div className="modal-panel cal-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{formMode === "edit" ? "Edit Entry" : "New Calendar Entry"}</div>
            {formError && <div className="form-error">{formError}</div>}

            {formMode === "create" && (
              <div className="cal-scope">
                <button className={"cal-scope-btn" + (form.scope === "personal" ? " is-active" : "")} onClick={() => field("scope", "personal")} disabled={saving}>
                  <User size={14} strokeWidth={2} />
                  <span><b>Personal</b><small>Only you see it. Scheduled straight away.</small></span>
                </button>
                <button className={"cal-scope-btn" + (form.scope === "coreforge" ? " is-active" : "")} onClick={() => field("scope", "coreforge")} disabled={saving}>
                  <Building2 size={14} strokeWidth={2} />
                  <span><b>CoreForge</b><small>Everyone selected must accept first.</small></span>
                </button>
              </div>
            )}

            <div className="form-field">
              <label className="form-label">Title</label>
              <input className="form-input" value={form.title} onChange={(e) => field("title", e.target.value)} disabled={saving} autoFocus />
            </div>

            <div className="form-row">
              <div className="form-field">
                <label className="form-label">Type</label>
                <select className="form-input" value={form.kind} onChange={(e) => field("kind", e.target.value)} disabled={saving}>
                  {ENTRY_KINDS.map((k) => (<option key={k.value} value={k.value}>{k.label}</option>))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Date</label>
                <input className="form-input" type="date" value={form.date} onChange={(e) => field("date", e.target.value)} disabled={saving} />
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label className="form-label">Start</label>
                <input className="form-input" type="time" value={form.startTime} onChange={(e) => field("startTime", e.target.value)} disabled={saving} />
              </div>
              <div className="form-field">
                <label className="form-label">End</label>
                <input className="form-input" type="time" value={form.endTime} onChange={(e) => field("endTime", e.target.value)} disabled={saving} />
              </div>
            </div>

            {formMode === "create" && (
              <div className="form-row">
                <div className="form-field">
                  <label className="form-label">Repeats</label>
                  <select className="form-input" value={form.repeat} onChange={(e) => field("repeat", e.target.value)} disabled={saving}>
                    {REPEATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                {form.repeat !== "none" && (
                  <div className="form-field">
                    <label className="form-label">How many times</label>
                    <input className="form-input" type="number" min="2" max="26" value={form.repeatCount} onChange={(e) => field("repeatCount", e.target.value)} disabled={saving} />
                  </div>
                )}
              </div>
            )}
            {formMode === "create" && form.repeat !== "none" && (
              <div className="form-hint">Creates {Math.max(2, Math.min(26, Number(form.repeatCount) || 6))} entries. People approve the whole series at once.</div>
            )}

            <div className="form-field">
              <label className="form-label">Notes / agenda</label>
              <textarea className="form-input form-textarea" rows={2} value={form.notes} onChange={(e) => field("notes", e.target.value)} disabled={saving} />
            </div>

            {form.scope === "coreforge" && (
              <div className="form-field">
                <label className="form-label">
                  Who must approve
                  <button className="cal-link" type="button" onClick={() => field("attendeeEmails", form.attendeeEmails.length === otherPeople.length ? [] : otherPeople.map((p) => p.email))}>
                    {form.attendeeEmails.length === otherPeople.length ? "Clear" : "Select all"}
                  </button>
                </label>
                <div className="cal-people">
                  {otherPeople.length === 0 && <div className="form-hint">No other active team members found.</div>}
                  {otherPeople.map((p) => (
                    <label key={p.email} className={"cal-person" + (form.attendeeEmails.includes(p.email) ? " is-on" : "")}>
                      <input type="checkbox" checked={form.attendeeEmails.includes(p.email)} onChange={() => toggleAttendee(p.email)} disabled={saving} />
                      <span className="cal-person-avatar">{initials(p.name)}</span>
                      <span className="cal-person-name">{p.name}</span>
                    </label>
                  ))}
                </div>
                <div className="form-hint">
                  They get a notification and an email. Only when all of them accept does this go on the company calendar
                  {form.kind === "meeting" ? " and into Meetings" : ""}. Changing the date, time or people later asks them again.
                </div>
              </div>
            )}

            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={closeForm} disabled={saving}>Cancel</button>
              <button className="modal-btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? "Saving…" : formMode === "edit" ? "Save Changes" : form.scope === "coreforge" ? "Send for Approval" : "Add to My Calendar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {!detail && entryParam && !loading && (
        <div className="modal-overlay" onClick={closeDetail}>
          <div className="modal-panel cal-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Entry not found</div>
            <div className="cal-answer">
              <span>This calendar entry was deleted, or it isn't shared with you. You're signed in as {actor.email}.</span>
            </div>
            <div className="modal-actions"><button className="modal-btn-secondary" onClick={closeDetail}>Close</button></div>
          </div>
        </div>
      )}

      {detail && (
        <div className="modal-overlay" onClick={closeDetail}>
          <div className="modal-panel cal-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cal-detail-top">
              <span className={"cal-scope-tag scope-" + detail.scope}>{detail.scope === "personal" ? "Personal" : "CoreForge"}</span>
              <span className="cal-kind-tag">{kindLabel(detail.kind)}</span>
              {detail.scope === "coreforge" && <span className={"cal-status status-" + detail.status}>{STATUS_LABEL[detail.status]}</span>}
            </div>
            <div className="modal-title cal-detail-title">{detail.title}</div>
            <div className="cal-detail-when">{whenText(detail)}</div>
            {detail.seriesId && <div className="cal-detail-owner">Repeats: {repeatLabel(detail.repeat).toLowerCase()} · {detail.seriesIndex} of {detail.seriesTotal}</div>}
            <div className="cal-detail-owner">Created by {detail.ownerName}</div>
            {detail.notes && <div className="cal-detail-notes">{detail.notes}</div>}

            {detail.scope === "coreforge" && detail.status !== "cancelled" && (
              <div className={"cal-answer" + (!isOwner && detailResponse === "pending" ? " is-needed" : "")}>
                {isOwner ? (
                  <span>
                    You organised this.{" "}
                    {(detail.attendees || []).filter((a) => a.response === "pending" && a.email !== detail.ownerEmail).length
                      ? "Waiting on " + (detail.attendees || []).filter((a) => a.response === "pending" && a.email !== detail.ownerEmail).map((a) => a.name).join(", ") + " to respond."
                      : "Everyone has responded."}
                  </span>
                ) : detailResponse ? (
                  <>
                    <span>
                      {detailResponse === "pending" ? "Can you make it?" : "Your answer: "}
                      {detailResponse !== "pending" && <b className={"resp-" + detailResponse}>{detailResponse}</b>}
                    </span>
                    <span className="cal-answer-btns">
                      {detailResponse !== "declined" && (
                        <button className="cal-decline" onClick={() => runAction(() => respondToEntry(detail.id, "declined", actor))} disabled={busy}><X size={14} strokeWidth={2.5} /> Decline</button>
                      )}
                      {detailResponse !== "accepted" && (
                        <button className="cal-accept" onClick={() => runAction(() => respondToEntry(detail.id, "accepted", actor))} disabled={busy}><Check size={14} strokeWidth={2.5} /> Accept</button>
                      )}
                      {detail.seriesId && (
                        <button className="cal-accept" onClick={() => runAction(() => respondToSeries(detail.seriesId, "accepted", actor))} disabled={busy}><Check size={14} strokeWidth={2.5} /> Accept whole series</button>
                      )}
                    </span>
                  </>
                ) : (
                  <span>You're not on this invite. You're signed in as {actor.email}, so there's nothing for you to answer.</span>
                )}
              </div>
            )}

            {detail.scope === "coreforge" && (
              <div className="cal-detail-people">
                {(detail.attendees || []).map((a) => (
                  <div className="cal-detail-person" key={a.email}>
                    <span className="cal-person-avatar">{initials(a.name)}</span>
                    <span className="cal-person-name">{a.name}{a.email === detail.ownerEmail ? " (organiser)" : ""}</span>
                    <span className={"cal-resp resp-" + a.response}>{a.response}</span>
                  </div>
                ))}
              </div>
            )}

            {detail.meetingId && (
              <button className="cal-link cal-meeting-link" onClick={() => navigate("/meetings?minutes=" + detail.meetingId)}>Open in Meetings →</button>
            )}

            {detailError && <div className="form-error">{detailError}</div>}

            <div className="modal-actions cal-detail-actions">
              <button className="modal-btn-secondary" onClick={closeDetail} disabled={busy}>Close</button>
              {isOwner && detail.status !== "cancelled" && (
                <button className="modal-btn-secondary" onClick={() => openEdit(detail)} disabled={busy}>Edit</button>
              )}
              {isOwner && detail.scope === "coreforge" && detail.status !== "cancelled" && (
                <button className="modal-btn-danger" onClick={() => runAction(() => cancelEntry(detail, actor))} disabled={busy}>Cancel Entry</button>
              )}
              {isOwner && (detail.scope === "personal" || detail.status === "cancelled") && (
                <button className="modal-btn-danger" onClick={() => runAction(async () => { await deleteEntry(detail); setDetailId(null); if (entryParam) setSearchParams({}, { replace: true }); })} disabled={busy}>Delete</button>
              )}
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export default Calendar;
