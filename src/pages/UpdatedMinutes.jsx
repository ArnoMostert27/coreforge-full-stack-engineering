// src/pages/UpdatedMinutes.jsx
// "View updated minutes".
//   /minutes            every meeting and the state of its official minutes
//   /minutes/:meetingId the minutes of one meeting, laid out like the template,
//                       with Rule 06 approval by someone other than the writer.

import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import AppLayout from "../components/AppLayout";
import { useActor } from "../hooks/useActor";
import { db } from "../firebase";
import { listMeetings } from "../services/meetingService";
import { meetingHeld } from "../services/minutesService";
import { listOfficialMinutes, getOfficialMinutes, approveOfficialMinutes, meetingWhen } from "../services/officialMinutesService";
import { toDate, toDisplay } from "../utils/dates";
import "../components/Modal.css";
import "./Minutes.css";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Awaiting approval" },
  { value: "missing", label: "Not uploaded" },
  { value: "approved", label: "Approved" },
];

function stateOf(meeting, rec) {
  if (rec) return rec.approvalStatus === "approved" ? "approved" : "pending";
  if (meeting.status === "cancelled") return "cancelled";
  return meetingHeld(meeting) ? "missing" : "upcoming";
}

const STATE_LABEL = {
  approved: "Approved",
  pending: "Awaiting approval",
  missing: "Not uploaded",
  upcoming: "Upcoming",
  cancelled: "Cancelled",
};

function stamp(ts) {
  const d = ts?.toDate ? ts.toDate() : null;
  return d ? d.toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
}

// ---------------- List ----------------
function MinutesList() {
  const navigate = useNavigate();
  const actor = useActor();
  const [meetings, setMeetings] = useState([]);
  const [records, setRecords] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    (async () => {
      try {
        const [list, recs] = await Promise.all([listMeetings(), listOfficialMinutes()]);
        setMeetings(list);
        setRecords(Object.fromEntries(recs.map((r) => [r.id, r])));
      } catch (err) {
        console.error(err);
        setError("Could not load minutes.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const rows = useMemo(() => {
    const all = meetings
      .filter((m) => m.status !== "cancelled")
      .map((m) => ({ m, rec: records[m.id], state: stateOf(m, records[m.id]) }))
      .filter((r) => r.state !== "upcoming")
      .sort((a, b) => (toDate(b.m.date)?.getTime() || 0) - (toDate(a.m.date)?.getTime() || 0));
    return filter === "all" ? all : all.filter((r) => r.state === filter);
  }, [meetings, records, filter]);

  const mineToUpload = meetings.filter((m) => m.minutesTakerEmail === actor.email && !records[m.id] && meetingHeld(m) && m.status !== "cancelled");

  return (
    <AppLayout>
      <div className="mn-head">
        <div>
          <div className="page-title">Updated Minutes</div>
          <div className="mn-sub">The official minutes of every meeting, uploaded by the minute-taker and approved by a second person (Rule 06).</div>
        </div>
      </div>

      {mineToUpload.length > 0 && (
        <div className="mn-callout is-warn">
          <b>You owe minutes for {mineToUpload.length} meeting{mineToUpload.length > 1 ? "s" : ""}:</b>{" "}
          {mineToUpload.map((m, i) => (
            <span key={m.id}>{i > 0 && ", "}<Link to={"/minutes/" + m.id + "/upload"}>{m.title}</Link></span>
          ))}
        </div>
      )}

      <div className="mn-tabs">
        {FILTERS.map((f) => (
          <button key={f.value} className={"mn-tab" + (filter === f.value ? " is-active" : "")} onClick={() => setFilter(f.value)}>{f.label}</button>
        ))}
      </div>

      {loading && <div className="mn-status">Loading…</div>}
      {error && <div className="mn-status mn-error">{error}</div>}
      {!loading && !error && rows.length === 0 && <div className="mn-empty">Nothing here yet.</div>}

      {!loading && !error && rows.length > 0 && (
        <div className="mn-table">
          <div className="mn-trow mn-thead">
            <div>Meeting</div><div>Date</div><div>Minutes taker</div><div>Status</div>
          </div>
          {rows.map(({ m, rec, state }) => (
            <button type="button" className="mn-trow" key={m.id} onClick={() => navigate("/minutes/" + m.id)}>
              <div className="mn-tcell-title">{m.title}</div>
              <div>{toDisplay(m.date)}{m.time ? " " + m.time : ""}</div>
              <div>{m.minutesTakerName || m.minutesTakerEmail || <span className="mn-dim">Not set</span>}</div>
              <div><span className={"mn-state s-" + state}>{STATE_LABEL[state]}</span>{rec?.approvedByName && state === "approved" ? <span className="mn-dim"> · {rec.approvedByName}</span> : null}</div>
            </button>
          ))}
        </div>
      )}
    </AppLayout>
  );
}

// ---------------- One meeting ----------------
function MinutesDetail({ meetingId }) {
  const navigate = useNavigate();
  const actor = useActor();
  const [meeting, setMeeting] = useState(null);
  const [rec, setRec] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  async function load() {
    setLoading(true);
    try {
      const snap = await getDoc(doc(db, "meetings", meetingId));
      if (!snap.exists()) { setError("Meeting not found."); return; }
      setMeeting({ id: snap.id, ...snap.data() });
      setRec(await getOfficialMinutes(meetingId));
    } catch (err) {
      console.error(err);
      setError("Could not load the minutes.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meetingId]);

  async function approve() {
    setBusy(true);
    setActionError("");
    try {
      await approveOfficialMinutes(rec, actor);
      await load();
    } catch (err) {
      console.error(err);
      setActionError(err.message || "Could not approve.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return (<AppLayout><div className="page-title">Updated Minutes</div><div className="mn-status">Loading…</div></AppLayout>);
  if (error || !meeting) return (<AppLayout><Link className="mn-back" to="/minutes">← All updated minutes</Link><div className="mn-status mn-error">{error || "Meeting not found."}</div></AppLayout>);

  const isTaker = meeting.minutesTakerEmail && meeting.minutesTakerEmail === actor.email;
  const held = meetingHeld(meeting);
  const canApprove = rec && rec.approvalStatus !== "approved" && rec.authorEmail !== actor.email;

  return (
    <AppLayout>
      <Link className="mn-back" to="/minutes">← All updated minutes</Link>

      <div className="mn-head">
        <div>
          <div className="page-title">{meeting.title}</div>
          <div className="mn-sub">{meetingWhen(meeting) || "No date"} · Minutes taker: {meeting.minutesTakerName || meeting.minutesTakerEmail || "not set"}</div>
        </div>
        <div className="mn-head-actions">
          {isTaker && held && (
            <button className="modal-btn-primary" onClick={() => navigate("/minutes/" + meeting.id + "/upload")}>{rec ? "Update minutes" : "Add updated minutes"}</button>
          )}
          {rec && <button className="modal-btn-secondary" onClick={() => window.print()}>Print</button>}
        </div>
      </div>

      {!rec && (
        <div className="mn-empty">
          {!held && "This meeting hasn't been held yet."}
          {held && isTaker && "You're the minute-taker. Upload the minutes for this meeting with “Add updated minutes”."}
          {held && !isTaker && `No minutes yet. ${meeting.minutesTakerName || "The minute-taker"} still needs to upload them.`}
        </div>
      )}

      {rec && (
        <>
          <div className={"mn-approval" + (rec.approvalStatus === "approved" ? " is-ok" : "")}>
            <div>
              <b>{rec.approvalStatus === "approved" ? "Approved" : "Awaiting approval (Rule 06)"}</b>
              <div className="mn-dim">
                Written by {rec.authorName} · {stamp(rec.updatedAt)}
                {rec.approvalStatus === "approved" && ` · Approved by ${rec.approvedByName} · ${stamp(rec.approvedAt)}`}
              </div>
            </div>
            {canApprove && <button className="modal-btn-primary" onClick={approve} disabled={busy}>{busy ? "Approving…" : "I've read these — approve"}</button>}
            {rec.approvalStatus !== "approved" && rec.authorEmail === actor.email && <span className="mn-dim">Someone else must approve your minutes.</span>}
          </div>
          {actionError && <div className="form-error">{actionError}</div>}

          <article className="mn-doc">
            <header className="mn-doc-head">
              <div className="mn-doc-kicker">Meeting minutes{rec.docRef ? " · " + rec.docRef : ""}</div>
              <h2>{rec.title || meeting.title}</h2>
              <dl className="mn-meta">
                <div><dt>Date</dt><dd>{rec.date || "—"}</dd></div>
                <div><dt>Time</dt><dd>{rec.time || "—"}</dd></div>
                <div><dt>Location / platform</dt><dd>{rec.location || "—"}</dd></div>
                <div><dt>Chairperson</dt><dd>{rec.chairperson || "—"}</dd></div>
                <div><dt>Minutes taken by</dt><dd>{rec.takenBy || rec.authorName}</dd></div>
              </dl>
            </header>

            <h3>1. Attendance</h3>
            {(rec.attendance || []).length === 0 ? <p className="mn-dim">None recorded.</p> : (
              <table className="mn-t">
                <thead><tr><th>Name</th><th>Role</th><th>Attendance</th></tr></thead>
                <tbody>{rec.attendance.map((a, i) => (<tr key={i}><td>{a.name}</td><td>{a.role}</td><td><span className={"mn-att a-" + String(a.attendance).toLowerCase()}>{a.attendance}</span></td></tr>))}</tbody>
              </table>
            )}

            <h3>2. Opening and Welcome</h3>
            <p>{rec.opening || <span className="mn-dim">—</span>}</p>

            <h3>3. Approval of Previous Minutes</h3>
            <p>{rec.previousMinutes || <span className="mn-dim">—</span>}</p>

            <h3>4. Agenda Items</h3>
            {(rec.agendaItems || []).map((a, i) => (
              <div className="mn-item" key={i}>
                <h4><span className="mn-num">4.{i + 1}</span> {a.title}</h4>
                {a.discussion && (<><div className="mn-label">Discussion</div><p>{a.discussion}</p></>)}
                {a.decision && (<><div className="mn-label is-decision">Decision</div><p>{a.decision}</p></>)}
              </div>
            ))}

            <h3>5. Action Items</h3>
            {(rec.actionItems || []).length === 0 ? <p className="mn-dim">None recorded.</p> : (
              <table className="mn-t">
                <thead><tr><th>#</th><th>Action</th><th>Owner</th><th>Due</th><th>Status</th></tr></thead>
                <tbody>{rec.actionItems.map((a, i) => (<tr key={i}><td>{i + 1}</td><td>{a.action}</td><td>{a.owner}</td><td>{a.due}</td><td>{a.status}</td></tr>))}</tbody>
              </table>
            )}

            <h3>6. Next Meeting</h3>
            <dl className="mn-meta">
              <div><dt>Date</dt><dd>{rec.nextMeeting?.date || "—"}</dd></div>
              <div><dt>Time</dt><dd>{rec.nextMeeting?.time || "—"}</dd></div>
              <div><dt>Location</dt><dd>{rec.nextMeeting?.location || "—"}</dd></div>
            </dl>

            <h3>7. Closure</h3>
            <p>{rec.closure || <span className="mn-dim">—</span>}</p>
          </article>
        </>
      )}
    </AppLayout>
  );
}

function UpdatedMinutes() {
  const { meetingId } = useParams();
  return meetingId ? <MinutesDetail meetingId={meetingId} /> : <MinutesList />;
}

export default UpdatedMinutes;
