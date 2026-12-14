// src/pages/MinutesUpload.jsx
// "Add updated minutes" for one meeting: /minutes/:meetingId/upload
//
// Only the meeting's minute-taker can use this page.
//   1. Download the Meeting Minutes template and fill it in.
//   2. Upload it as PDF. It's read in the browser; the PDF is never stored.
//   3. Check what was read, fix anything, and save.

import { useState, useEffect } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import AppLayout from "../components/AppLayout";
import { useActor } from "../hooks/useActor";
import { db } from "../firebase";
import { meetingHeld } from "../services/minutesService";
import { getOfficialMinutes, saveOfficialMinutes, meetingWhen } from "../services/officialMinutesService";
import { readMinutesPdf } from "../utils/minutesPdf";
import { emptyMinutes } from "../utils/minutesParser";
import "../components/Modal.css";
import "./Minutes.css";

const TEMPLATE_PDF = "/templates/pdf/CoreForge-04-Meeting-Minutes.pdf";
const TEMPLATE_WORD = "/templates/word/CoreForge-04-Meeting-Minutes.docx";

function MinutesUpload() {
  const { meetingId } = useParams();
  const navigate = useNavigate();
  const actor = useActor();

  const [meeting, setMeeting] = useState(null);
  const [existing, setExisting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [reading, setReading] = useState(false);
  const [fileName, setFileName] = useState("");
  const [warnings, setWarnings] = useState([]);
  const [minutes, setMinutes] = useState(null); // null = nothing uploaded yet
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      try {
        const snap = await getDoc(doc(db, "meetings", meetingId));
        if (!alive) return;
        if (!snap.exists()) { setError("Meeting not found."); return; }
        setMeeting({ id: snap.id, ...snap.data() });
        setExisting(await getOfficialMinutes(meetingId));
      } catch (err) {
        console.error(err);
        if (alive) setError("Could not load the meeting.");
      } finally {
        if (alive) setLoading(false);
      }
    }
    load();
    return () => { alive = false; };
  }, [meetingId]);

  const isTaker = meeting && meeting.minutesTakerEmail && meeting.minutesTakerEmail === actor.email;
  const held = meeting && meetingHeld(meeting);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setReading(true);
    setSaveError("");
    setWarnings([]);
    try {
      const result = await readMinutesPdf(file);
      setFileName(file.name);
      if (!result.recognised) {
        setWarnings(result.warnings);
        setMinutes(null);
        return;
      }
      const m = result.minutes;
      if (!m.title) m.title = meeting.title || "";
      setMinutes(m);
      setWarnings(result.warnings);
    } catch (err) {
      console.error(err);
      setWarnings([err.message || "Could not read that PDF."]);
      setMinutes(null);
    } finally {
      setReading(false);
    }
  }

  function editExisting() {
    const base = emptyMinutes();
    Object.keys(base).forEach((k) => { if (existing[k] !== undefined) base[k] = existing[k]; });
    setMinutes(base);
    setFileName(existing.sourceFile || "");
    setWarnings([]);
  }

  // ---------- form helpers ----------
  function set(field, value) {
    setMinutes((m) => ({ ...m, [field]: value }));
  }
  function setNext(field, value) {
    setMinutes((m) => ({ ...m, nextMeeting: { ...m.nextMeeting, [field]: value } }));
  }
  function setRow(list, i, field, value) {
    setMinutes((m) => ({ ...m, [list]: m[list].map((r, j) => (j === i ? { ...r, [field]: value } : r)) }));
  }
  function addRow(list, row) {
    setMinutes((m) => ({ ...m, [list]: [...m[list], row] }));
  }
  function removeRow(list, i) {
    setMinutes((m) => ({ ...m, [list]: m[list].filter((_, j) => j !== i) }));
  }

  async function handleSave() {
    setSaveError("");
    if (!minutes.title.trim()) return setSaveError("The minutes need a meeting title.");
    if (minutes.agendaItems.length === 0) return setSaveError("Add at least one agenda item.");
    const strings = (v) => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === "object" ? Object.values(v).flatMap(strings) : []);
    if (strings(minutes).some((v) => /\[[^\]]+\]/.test(v))) return setSaveError("Some fields still contain template text in [square brackets]. Replace or clear them first.");
    setSaving(true);
    try {
      await saveOfficialMinutes(meeting, minutes, actor, fileName);
      navigate("/minutes/" + meeting.id);
    } catch (err) {
      console.error(err);
      setSaveError("Could not save the minutes. Only the assigned minute-taker can save them.");
    } finally {
      setSaving(false);
    }
  }

  // ---------- render ----------
  if (loading) {
    return (<AppLayout><div className="page-title">Add updated minutes</div><div className="mn-status">Loading…</div></AppLayout>);
  }
  if (error || !meeting) {
    return (<AppLayout><div className="page-title">Add updated minutes</div><div className="mn-status mn-error">{error || "Meeting not found."}</div><Link className="mn-back" to="/minutes">← All updated minutes</Link></AppLayout>);
  }

  return (
    <AppLayout>
      <Link className="mn-back" to={"/minutes/" + meeting.id}>← Back to the minutes</Link>
      <div className="mn-head">
        <div>
          <div className="page-title">Add updated minutes</div>
          <div className="mn-sub">{meeting.title} · {meetingWhen(meeting) || "No date"} · Minutes taker: {meeting.minutesTakerName || meeting.minutesTakerEmail || "not set"}</div>
        </div>
      </div>

      {!isTaker && (
        <div className="mn-callout is-error">
          Only the minute-taker for this meeting ({meeting.minutesTakerName || meeting.minutesTakerEmail || "not assigned yet"}) can upload its minutes.
          {!meeting.minutesTakerEmail && " Ask whoever scheduled the meeting to choose a minute-taker."}
        </div>
      )}

      {isTaker && !held && (
        <div className="mn-callout">This meeting hasn't been held yet. You can upload the minutes on or after the meeting date.</div>
      )}

      {isTaker && held && !minutes && (
        <div className="mn-steps">
          <div className="mn-step">
            <div className="mn-step-num">1</div>
            <div>
              <div className="mn-step-title">Fill in the template</div>
              <div className="mn-step-text">Use the CoreForge Meeting Minutes template. Keep its headings (1. Attendance … 7. Closure) so CoreForge can read it.</div>
              <div className="mn-step-links">
                <a href={TEMPLATE_WORD} download>Download Word template</a>
                <a href={TEMPLATE_PDF} target="_blank" rel="noreferrer">View PDF template</a>
              </div>
            </div>
          </div>
          <div className="mn-step">
            <div className="mn-step-num">2</div>
            <div>
              <div className="mn-step-title">Save it as PDF and upload it</div>
              <div className="mn-step-text">In Word: File → Save as → PDF. Scans and photos can't be read. The PDF is read on your computer and is <b>not</b> stored; only the text is saved.</div>
              <label className={"mn-upload" + (reading ? " is-busy" : "")}>
                <input type="file" accept="application/pdf,.pdf" onChange={onFile} disabled={reading} />
                {reading ? "Reading PDF…" : "Choose PDF"}
              </label>
              {existing && (
                <button type="button" className="mn-linkbtn" onClick={editExisting}>Or edit the minutes already saved</button>
              )}
            </div>
          </div>
          <div className="mn-step">
            <div className="mn-step-num">3</div>
            <div>
              <div className="mn-step-title">Check and save</div>
              <div className="mn-step-text">You'll see everything CoreForge read from the PDF. Fix anything that's wrong, then save. A second person then approves them (Rule 06).</div>
            </div>
          </div>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="mn-callout is-warn">
          {warnings.map((w, i) => <div key={i}>{w}</div>)}
        </div>
      )}

      {isTaker && held && minutes && (
        <div className="mn-form">
          <div className="mn-form-bar">
            <span>{fileName ? "Read from " + fileName : "Editing saved minutes"}. Check every section, then save.</span>
            <label className="mn-linkbtn">
              <input type="file" accept="application/pdf,.pdf" onChange={onFile} disabled={reading} hidden />
              {reading ? "Reading…" : "Upload a different PDF"}
            </label>
          </div>

          <section className="mn-section">
            <h3>Meeting details</h3>
            <div className="mn-grid">
              <Field label="Meeting" value={minutes.title} onChange={(v) => set("title", v)} />
              <Field label="Date" value={minutes.date} onChange={(v) => set("date", v)} />
              <Field label="Time" value={minutes.time} onChange={(v) => set("time", v)} />
              <Field label="Location / platform" value={minutes.location} onChange={(v) => set("location", v)} />
              <Field label="Chairperson" value={minutes.chairperson} onChange={(v) => set("chairperson", v)} />
              <Field label="Minutes taken by" value={minutes.takenBy} onChange={(v) => set("takenBy", v)} />
            </div>
          </section>

          <section className="mn-section">
            <h3>1. Attendance</h3>
            {minutes.attendance.map((a, i) => (
              <div className="mn-rowedit" key={i}>
                <input className="form-input" placeholder="Name" value={a.name} onChange={(e) => setRow("attendance", i, "name", e.target.value)} />
                <input className="form-input" placeholder="Role" value={a.role} onChange={(e) => setRow("attendance", i, "role", e.target.value)} />
                <select className="form-input mn-narrow" value={a.attendance} onChange={(e) => setRow("attendance", i, "attendance", e.target.value)}>
                  {["Present", "Apology", "Absent", "Late"].concat(["Present", "Apology", "Absent", "Late"].includes(a.attendance) ? [] : [a.attendance]).map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
                <button type="button" className="mn-x" onClick={() => removeRow("attendance", i)} aria-label="Remove">×</button>
              </div>
            ))}
            <button type="button" className="mn-add" onClick={() => addRow("attendance", { name: "", role: "", attendance: "Present" })}>+ Add person</button>
          </section>

          <section className="mn-section">
            <h3>2. Opening and Welcome</h3>
            <textarea className="form-input form-textarea" rows={2} value={minutes.opening} onChange={(e) => set("opening", e.target.value)} />
            <h3>3. Approval of Previous Minutes</h3>
            <textarea className="form-input form-textarea" rows={2} value={minutes.previousMinutes} onChange={(e) => set("previousMinutes", e.target.value)} />
          </section>

          <section className="mn-section">
            <h3>4. Agenda Items</h3>
            {minutes.agendaItems.map((a, i) => (
              <div className="mn-agenda" key={i}>
                <div className="mn-agenda-head">
                  <span className="mn-num">4.{i + 1}</span>
                  <input className="form-input" placeholder="Agenda item" value={a.title} onChange={(e) => setRow("agendaItems", i, "title", e.target.value)} />
                  <button type="button" className="mn-x" onClick={() => removeRow("agendaItems", i)} aria-label="Remove">×</button>
                </div>
                <label className="form-label">Discussion</label>
                <textarea className="form-input form-textarea" rows={2} value={a.discussion} onChange={(e) => setRow("agendaItems", i, "discussion", e.target.value)} />
                <label className="form-label">Decision</label>
                <textarea className="form-input form-textarea" rows={2} value={a.decision} onChange={(e) => setRow("agendaItems", i, "decision", e.target.value)} />
              </div>
            ))}
            <button type="button" className="mn-add" onClick={() => addRow("agendaItems", { number: "", title: "", discussion: "", decision: "" })}>+ Add agenda item</button>
          </section>

          <section className="mn-section">
            <h3>5. Action Items</h3>
            {minutes.actionItems.map((a, i) => (
              <div className="mn-rowedit" key={i}>
                <input className="form-input mn-wide" placeholder="Action" value={a.action} onChange={(e) => setRow("actionItems", i, "action", e.target.value)} />
                <input className="form-input" placeholder="Owner" value={a.owner} onChange={(e) => setRow("actionItems", i, "owner", e.target.value)} />
                <input className="form-input mn-narrow" placeholder="Due" value={a.due} onChange={(e) => setRow("actionItems", i, "due", e.target.value)} />
                <input className="form-input mn-narrow" placeholder="Status" value={a.status} onChange={(e) => setRow("actionItems", i, "status", e.target.value)} />
                <button type="button" className="mn-x" onClick={() => removeRow("actionItems", i)} aria-label="Remove">×</button>
              </div>
            ))}
            <button type="button" className="mn-add" onClick={() => addRow("actionItems", { action: "", owner: "", due: "", status: "Open" })}>+ Add action</button>
          </section>

          <section className="mn-section">
            <h3>6. Next Meeting</h3>
            <div className="mn-grid">
              <Field label="Date" value={minutes.nextMeeting.date} onChange={(v) => setNext("date", v)} />
              <Field label="Time" value={minutes.nextMeeting.time} onChange={(v) => setNext("time", v)} />
              <Field label="Location" value={minutes.nextMeeting.location} onChange={(v) => setNext("location", v)} />
            </div>
            <h3>7. Closure</h3>
            <textarea className="form-input form-textarea" rows={2} value={minutes.closure} onChange={(e) => set("closure", e.target.value)} />
          </section>

          {saveError && <div className="form-error">{saveError}</div>}

          <div className="mn-form-foot">
            <button className="modal-btn-secondary" onClick={() => navigate("/minutes/" + meeting.id)} disabled={saving}>Cancel</button>
            <button className="modal-btn-primary" onClick={handleSave} disabled={saving}>{saving ? "Saving…" : existing ? "Save updated minutes" : "Save minutes"}</button>
          </div>
          {existing && existing.approvalStatus === "approved" && (
            <div className="mn-foot-note">These minutes were already approved. Saving changes sends them back for approval (Rule 06).</div>
          )}
        </div>
      )}
    </AppLayout>
  );
}

function Field({ label, value, onChange }) {
  return (
    <div className="form-field">
      <label className="form-label">{label}</label>
      <input className="form-input" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export default MinutesUpload;
