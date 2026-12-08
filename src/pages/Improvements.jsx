// src/pages/Improvements.jsx
// Improvements & Innovation: anyone logs an idea; once logged it is locked.
// Admins remove it only after it was discussed at the monthly review
// (first Friday of each month). The outcome is written to the audit log.

import { useState, useEffect, useMemo } from "react";
import { Lock } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { useActor } from "../hooks/useActor";
import { notify } from "../services/activityService";
import {
  IDEA_CATEGORIES,
  IDEA_AREAS,
  createIdea,
  listIdeas,
  closeIdea,
  nextReviewDate,
  lastReviewDate,
} from "../services/ideaService";
import { toDisplay } from "../utils/dates";
import { initials } from "../utils/people";
import "../components/Modal.css";
import "./Improvements.css";

const EMPTY_FORM = {
  title: "",
  category: "improvement",
  area: "process",
  problem: "",
  proposal: "",
  benefit: "",
};

const OUTCOMES = ["Approved", "Approved — converted to task", "Parked for later", "Rejected"];

function label(list, v) {
  return list.find((x) => x.value === v)?.label || v;
}

function longDate(d) {
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function isoDate(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function Improvements() {
  const actor = useActor();
  const isAdmin = actor.role === "admin";

  const [ideas, setIdeas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [closeTarget, setCloseTarget] = useState(null);
  const [reviewForm, setReviewForm] = useState({ outcome: OUTCOMES[0], meetingDate: "", note: "", discussed: false });
  const [closing, setClosing] = useState(false);

  const nextReview = useMemo(() => nextReviewDate(), []);
  const isReviewDay = isoDate(nextReview) === isoDate(new Date());

  async function load() {
    setLoading(true);
    setError("");
    try {
      setIdeas(await listIdeas());
    } catch (err) {
      console.error(err);
      setError("Could not load ideas.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const visible = useMemo(() => {
    if (filter === "all") return ideas;
    return ideas.filter((i) => i.category === filter);
  }, [ideas, filter]);

  function field(f, v) {
    setForm((prev) => ({ ...prev, [f]: v }));
  }

  function openForm() {
    setForm(EMPTY_FORM);
    setFormError("");
    setShowForm(true);
  }

  function closeForm() {
    if (saving) return;
    setShowForm(false);
  }

  async function handleSave() {
    setFormError("");
    if (!form.title.trim()) return setFormError("Give the idea a short title.");
    if (!form.proposal.trim()) return setFormError("Describe what you propose.");
    setSaving(true);
    try {
      await createIdea(form, actor);
      notify({
        type: "idea",
        title: "New " + label(IDEA_CATEGORIES, form.category).toLowerCase() + " logged",
        description: `${form.title} — for the review on ${toDisplay(nextReview)}`,
        link: "/improvements",
        actor,
      });
      setShowForm(false);
      await load();
    } catch (err) {
      console.error(err);
      setFormError("Could not log the idea.");
    } finally {
      setSaving(false);
    }
  }

  function askClose(idea) {
    setCloseTarget(idea);
    setReviewForm({ outcome: OUTCOMES[0], meetingDate: isoDate(lastReviewDate()), note: "", discussed: false });
  }

  async function confirmClose() {
    if (!closeTarget || !reviewForm.discussed) return;
    setClosing(true);
    try {
      await closeIdea(closeTarget, reviewForm, actor);
      notify({
        type: "idea",
        title: "Idea reviewed: " + reviewForm.outcome,
        description: closeTarget.title,
        link: "/improvements",
        actor,
      });
      setCloseTarget(null);
      await load();
    } catch (err) {
      console.error(err);
      setError("Could not remove the idea.");
    } finally {
      setClosing(false);
    }
  }

  return (
    <AppLayout>
      <div className="ii-head">
        <div className="page-title">Improvements &amp; Innovation</div>
        <button className="ii-new-btn" onClick={openForm}>Log an Idea</button>
      </div>

      <div className={"ii-review" + (isReviewDay ? " is-today" : "")}>
        <div>
          <div className="ii-review-label">{isReviewDay ? "Review meeting today" : "Next review meeting"}</div>
          <div className="ii-review-date">{longDate(nextReview)}</div>
        </div>
        <div className="ii-review-note">
          Held on the first Friday of every month. Logged ideas are locked and cannot be edited.
          They are removed only after they have been discussed.
        </div>
        <div className="ii-review-count">
          <span>{ideas.length}</span>
          on the agenda
        </div>
      </div>

      {!loading && !error && ideas.length > 0 && (
        <div className="ii-filters">
          {[{ value: "all", label: "All" }, ...IDEA_CATEGORIES].map((c) => (
            <button
              key={c.value}
              className={"ii-filter" + (filter === c.value ? " is-active" : "")}
              onClick={() => setFilter(c.value)}
            >
              {c.label}
              <span className="ii-filter-count">
                {c.value === "all" ? ideas.length : ideas.filter((i) => i.category === c.value).length}
              </span>
            </button>
          ))}
        </div>
      )}

      {loading && <div className="ii-status">Loading ideas…</div>}
      {error && <div className="ii-status ii-error">{error}</div>}

      {!loading && !error && ideas.length === 0 && (
        <div className="ii-empty">No ideas on the agenda. Log an improvement, innovation or change for the next review.</div>
      )}

      {!loading && !error && visible.length > 0 && (
        <div className="ii-grid">
          {visible.map((i) => (
            <div className={"ii-card cat-" + i.category} key={i.id}>
              <div className="ii-card-top">
                <span className={"ii-cat cat-" + i.category}>{label(IDEA_CATEGORIES, i.category)}</span>
                <span className="ii-area">{label(IDEA_AREAS, i.area)}</span>
                <span className="ii-lock" title="Locked — cannot be edited"><Lock size={12} strokeWidth={2} /></span>
              </div>

              <div className="ii-title">{i.title}</div>

              {i.problem && (
                <div className="ii-block">
                  <div className="ii-block-label">Problem / opportunity</div>
                  <div className="ii-block-text">{i.problem}</div>
                </div>
              )}
              <div className="ii-block">
                <div className="ii-block-label">Proposal</div>
                <div className="ii-block-text">{i.proposal}</div>
              </div>
              {i.benefit && (
                <div className="ii-block">
                  <div className="ii-block-label">Expected benefit</div>
                  <div className="ii-block-text">{i.benefit}</div>
                </div>
              )}

              <div className="ii-card-foot">
                <span className="ii-author">
                  <span className="ii-avatar">{initials(i.authorName)}</span>
                  {i.authorName} · {toDisplay(i.createdAt)}
                </span>
                {isAdmin && (
                  <button className="ii-close-btn" onClick={() => askClose(i)}>Discussed — Remove</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="modal-overlay" onClick={closeForm}>
          <div className="modal-panel ii-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Log an Idea</div>
            <div className="ii-warn">
              <Lock size={12} strokeWidth={2} /> Once logged, this entry cannot be changed. It will be discussed on {longDate(nextReview)}.
            </div>
            {formError && <div className="form-error">{formError}</div>}

            <div className="form-field">
              <label className="form-label">Title</label>
              <input className="form-input" value={form.title} onChange={(e) => field("title", e.target.value)} disabled={saving} autoFocus maxLength={120} />
            </div>

            <div className="form-row">
              <div className="form-field">
                <label className="form-label">Type</label>
                <select className="form-input" value={form.category} onChange={(e) => field("category", e.target.value)} disabled={saving}>
                  {IDEA_CATEGORIES.map((c) => (<option key={c.value} value={c.value}>{c.label}</option>))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Area</label>
                <select className="form-input" value={form.area} onChange={(e) => field("area", e.target.value)} disabled={saving}>
                  {IDEA_AREAS.map((a) => (<option key={a.value} value={a.value}>{a.label}</option>))}
                </select>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Problem / opportunity</label>
              <textarea className="form-input form-textarea" rows={2} value={form.problem} onChange={(e) => field("problem", e.target.value)} disabled={saving} placeholder="What isn't working, or what could we do better?" />
            </div>
            <div className="form-field">
              <label className="form-label">Proposal</label>
              <textarea className="form-input form-textarea" rows={3} value={form.proposal} onChange={(e) => field("proposal", e.target.value)} disabled={saving} placeholder="What do you suggest we do?" />
            </div>
            <div className="form-field">
              <label className="form-label">Expected benefit</label>
              <textarea className="form-input form-textarea" rows={2} value={form.benefit} onChange={(e) => field("benefit", e.target.value)} disabled={saving} placeholder="Time saved, revenue, quality, team…" />
            </div>

            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={closeForm} disabled={saving}>Cancel</button>
              <button className="modal-btn-primary" onClick={handleSave} disabled={saving}>{saving ? "Logging…" : "Log Idea"}</button>
            </div>
          </div>
        </div>
      )}

      {closeTarget && (
        <div className="modal-overlay" onClick={() => !closing && setCloseTarget(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Remove after review</div>
            <p className="modal-text">
              <span className="modal-emphasis">{closeTarget.title}</span> will be removed from the board.
              The outcome is kept in the Security audit log.
            </p>

            <div className="form-row">
              <div className="form-field">
                <label className="form-label">Outcome</label>
                <select className="form-input" value={reviewForm.outcome} onChange={(e) => setReviewForm((f) => ({ ...f, outcome: e.target.value }))} disabled={closing}>
                  {OUTCOMES.map((o) => (<option key={o} value={o}>{o}</option>))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Review meeting date</label>
                <input className="form-input" type="date" value={reviewForm.meetingDate} onChange={(e) => setReviewForm((f) => ({ ...f, meetingDate: e.target.value }))} disabled={closing} />
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Note (optional)</label>
              <input className="form-input" value={reviewForm.note} onChange={(e) => setReviewForm((f) => ({ ...f, note: e.target.value }))} disabled={closing} placeholder="Decision, owner, next step…" />
            </div>

            <label className="ii-confirm">
              <input type="checkbox" checked={reviewForm.discussed} onChange={(e) => setReviewForm((f) => ({ ...f, discussed: e.target.checked }))} disabled={closing} />
              This idea was discussed at the monthly review meeting.
            </label>

            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={() => setCloseTarget(null)} disabled={closing}>Cancel</button>
              <button className="modal-btn-danger" onClick={confirmClose} disabled={closing || !reviewForm.discussed || !reviewForm.meetingDate}>
                {closing ? "Removing…" : "Remove"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export default Improvements;
