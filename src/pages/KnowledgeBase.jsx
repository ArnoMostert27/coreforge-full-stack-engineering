// src/pages/KnowledgeBase.jsx
// Knowledge Base: the company's manuals and how-to articles.
//
//   • Articles — every approved article, searchable and filterable.
//   • My submissions — what you wrote, with its review status.
//   • Review queue (admins) — approve, or send back with a note.
//
// Anyone can write an article; an admin must approve it before the team sees it.
// Admins can publish their own articles directly.

import { useState, useEffect, useMemo } from "react";
import AppLayout from "../components/AppLayout";
import { useActor } from "../hooks/useActor";
import { notify } from "../services/activityService";
import { auditLog } from "../services/auditService";
import { listUsers } from "../services/userService";
import { teamDirectory } from "../utils/people";
import { toDisplay } from "../utils/dates";
import {
  KB_CATEGORIES,
  kbCategoryLabel,
  listArticles,
  createArticle,
  resubmitArticle,
  adminUpdateArticle,
  approveArticle,
  sendBackArticle,
  deleteArticle,
} from "../services/knowledgeService";
import "../components/Modal.css";
import "./KnowledgeBase.css";

const EMPTY_FORM = { title: "", category: "coreforge", summary: "", body: "", tags: "" };

const STATUS_LABEL = { approved: "Published", pending: "Awaiting review", rejected: "Sent back" };

const BODY_HINT = `## Heading
Plain text paragraph.

- Bullet point
1. Numbered step

\`inline code\` and **bold text**

\`\`\`
code block (commands, config)
\`\`\``;

// ---------- Tiny formatter (no extra packages) ----------
// Supports: ## / ### headings, - bullets, 1. numbered steps, ``` code blocks,
// `inline code`, **bold**, and bare https:// links.

function inline(text, keyBase) {
  const parts = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const tok = m[0];
    const key = keyBase + "-" + i++;
    if (tok.startsWith("`")) parts.push(<code key={key}>{tok.slice(1, -1)}</code>);
    else if (tok.startsWith("**")) parts.push(<strong key={key}>{tok.slice(2, -2)}</strong>);
    else parts.push(<a key={key} href={tok} target="_blank" rel="noreferrer">{tok}</a>);
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function ArticleBody({ text }) {
  const lines = String(text || "").split("\n");
  const out = [];
  let i = 0;
  let k = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
      i++;
      out.push(<pre className="kb-code" key={k++}><code>{code.join("\n")}</code></pre>);
      continue;
    }
    if (/^###\s+/.test(line)) { out.push(<h4 key={k++}>{inline(line.replace(/^###\s+/, ""), "h" + k)}</h4>); i++; continue; }
    if (/^##?\s+/.test(line)) { out.push(<h3 key={k++}>{inline(line.replace(/^##?\s+/, ""), "h" + k)}</h3>); i++; continue; }
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ""));
      const key = k++;
      out.push(<ul key={key}>{items.map((t, j) => <li key={j}>{inline(t, key + "-" + j)}</li>)}</ul>);
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ""));
      const key = k++;
      out.push(<ol key={key}>{items.map((t, j) => <li key={j}>{inline(t, key + "-" + j)}</li>)}</ol>);
      continue;
    }
    if (!line.trim()) { i++; continue; }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(##?#?\s|\s*[-*]\s|\s*\d+[.)]\s|\s*```)/.test(lines[i])) para.push(lines[i++]);
    const key = k++;
    out.push(<p key={key}>{inline(para.join(" "), "p" + key)}</p>);
  }
  return <div className="kb-body">{out}</div>;
}

function readMinutes(text) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function KnowledgeBase() {
  const actor = useActor();
  const isAdmin = actor.role === "admin";
  const me = (actor.email || "").toLowerCase();

  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [tab, setTab] = useState("articles");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  const [reading, setReading] = useState(null); // article being read
  const [editor, setEditor] = useState(null); // { mode: "new" | "edit", article? }
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [preview, setPreview] = useState(false);

  const [sendBack, setSendBack] = useState(null); // article being sent back
  const [sendBackNote, setSendBackNote] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      setArticles(await listArticles({ isAdmin, email: me }));
    } catch (err) {
      console.error(err);
      setError("Could not load the knowledge base.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, me]);

  const published = useMemo(() => articles.filter((a) => a.status === "approved"), [articles]);
  const mine = useMemo(() => articles.filter((a) => a.authorEmail === me), [articles, me]);
  const queue = useMemo(() => articles.filter((a) => a.status === "pending"), [articles]);
  const sentBack = useMemo(() => articles.filter((a) => a.status === "rejected"), [articles]);

  const visible = useMemo(() => {
    let list = tab === "mine" ? mine : tab === "review" ? [...queue, ...sentBack] : published;
    if (category !== "all") list = list.filter((a) => a.category === category);
    const term = search.trim().toLowerCase();
    if (term) {
      list = list.filter((a) =>
        [a.title, a.summary, a.body, a.tags, a.authorName].join(" ").toLowerCase().includes(term)
      );
    }
    return list;
  }, [tab, mine, queue, sentBack, published, category, search]);

  // ---------- Editor ----------

  function openNew() {
    setEditor({ mode: "new" });
    setForm(EMPTY_FORM);
    setFormError("");
    setPreview(false);
  }

  function openEdit(a) {
    setReading(null);
    setEditor({ mode: "edit", article: a });
    setForm({ title: a.title || "", category: a.category || "coreforge", summary: a.summary || "", body: a.body || "", tags: a.tags || "" });
    setFormError("");
    setPreview(false);
  }

  function closeEditor() {
    if (saving) return;
    setEditor(null);
  }

  function field(f, v) {
    setForm((prev) => ({ ...prev, [f]: v }));
  }

  async function adminEmails() {
    try {
      return teamDirectory(await listUsers()).filter((p) => p.role === "admin").map((p) => p.email);
    } catch {
      return [];
    }
  }

  async function handleSave({ publish = false } = {}) {
    setFormError("");
    if (!form.title.trim()) return setFormError("Give the article a title.");
    if (!form.summary.trim()) return setFormError("Add a one-line summary.");
    if (form.body.trim().length < 80) return setFormError("The article is too short. Write out the steps so someone else can follow them.");

    setSaving(true);
    try {
      const editing = editor?.mode === "edit" ? editor.article : null;

      if (!editing) {
        await createArticle(form, actor, { publish: isAdmin && publish });
        if (isAdmin && publish) {
          auditLog({ action: "Publish article", module: "Knowledge Base", user: actor.name, details: form.title.trim() }).catch(() => {});
        } else {
          notify({
            type: "knowledge",
            title: "Article submitted for review",
            description: `${actor.name} submitted "${form.title.trim()}"`,
            link: "/knowledge-base",
            actor,
            recipients: await adminEmails(),
            email: true,
            mail: { label: "Knowledge Base", headline: form.title.trim(), intro: `${actor.name} submitted a new article for review: ${form.summary.trim()}`, button: "Review it" },
          });
        }
      } else if (isAdmin) {
        await adminUpdateArticle(editing.id, form);
        auditLog({ action: "Edit article", module: "Knowledge Base", user: actor.name, details: form.title.trim() }).catch(() => {});
      } else {
        await resubmitArticle(editing.id, form);
        notify({
          type: "knowledge",
          title: "Article resubmitted",
          description: `${actor.name} updated "${form.title.trim()}" for review`,
          link: "/knowledge-base",
          actor,
          recipients: await adminEmails(),
        });
      }

      setEditor(null);
      setTab(isAdmin && (publish || editing?.status === "approved") ? "articles" : isAdmin ? tab : "mine");
      await load();
    } catch (err) {
      console.error(err);
      setFormError("Could not save the article.");
    } finally {
      setSaving(false);
    }
  }

  // ---------- Review ----------

  async function handleApprove(a) {
    setBusy(true);
    try {
      await approveArticle(a.id, actor);
      auditLog({ action: "Approve article", module: "Knowledge Base", user: actor.name, details: a.title }).catch(() => {});
      notify({
        type: "knowledge",
        title: "Your article was published",
        description: `"${a.title}" is now in the Knowledge Base`,
        link: "/knowledge-base",
        actor,
        recipients: [a.authorEmail],
        email: true,
        mail: { label: "Knowledge Base", headline: a.title, intro: `${actor.name} approved your article. The whole team can now read it.`, button: "Open the Knowledge Base" },
      });
      setReading(null);
      await load();
    } catch (err) {
      console.error(err);
      setError("Could not approve the article.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmSendBack() {
    if (!sendBack || !sendBackNote.trim()) return;
    setBusy(true);
    try {
      const wasPublished = sendBack.status === "approved";
      await sendBackArticle(sendBack.id, actor, sendBackNote);
      auditLog({ action: wasPublished ? "Unpublish article" : "Send back article", module: "Knowledge Base", user: actor.name, details: `${sendBack.title}: ${sendBackNote.trim()}` }).catch(() => {});
      notify({
        type: "knowledge",
        title: wasPublished ? "Your article was unpublished" : "Your article needs changes",
        description: `"${sendBack.title}": ${sendBackNote.trim()}`,
        link: "/knowledge-base",
        actor,
        recipients: [sendBack.authorEmail],
        email: true,
        mail: { label: "Knowledge Base", headline: sendBack.title, intro: `${actor.name} sent your article back with this note: ${sendBackNote.trim()}`, button: "Edit your article" },
      });
      setSendBack(null);
      setSendBackNote("");
      setReading(null);
      await load();
    } catch (err) {
      console.error(err);
      setError("Could not send the article back.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteArticle(deleteTarget.id);
      auditLog({ action: "Delete article", module: "Knowledge Base", user: actor.name, details: deleteTarget.title }).catch(() => {});
      setDeleteTarget(null);
      setReading(null);
      await load();
    } catch (err) {
      console.error(err);
      setError("Could not delete the article.");
    } finally {
      setBusy(false);
    }
  }

  // ---------- Rendering ----------

  function canEdit(a) {
    return isAdmin || (a.authorEmail === me && a.status !== "approved");
  }
  function canDelete(a) {
    return isAdmin || (a.authorEmail === me && a.status !== "approved");
  }

  function renderCard(a) {
    return (
      <button type="button" className={"kb-card status-" + a.status} key={a.id} onClick={() => setReading(a)}>
        <div className="kb-card-top">
          <span className={"kb-cat cat-" + a.category}>{kbCategoryLabel(a.category)}</span>
          {a.status !== "approved" && <span className={"kb-status s-" + a.status}>{STATUS_LABEL[a.status]}</span>}
        </div>
        <div className="kb-card-title">{a.title}</div>
        {a.summary && <div className="kb-card-summary">{a.summary}</div>}
        <div className="kb-card-meta">
          <span>{a.authorName || a.authorEmail}</span>
          <span>·</span>
          <span>{toDisplay(a.updatedAt || a.createdAt)}</span>
          <span>·</span>
          <span>{readMinutes(a.body)} min read</span>
        </div>
        {a.status === "rejected" && a.reviewNote && (
          <div className="kb-card-note"><strong>Note:</strong> {a.reviewNote}</div>
        )}
      </button>
    );
  }

  const tabs = [
    { id: "articles", label: "Articles", count: published.length },
    { id: "mine", label: "My submissions", count: mine.length },
    ...(isAdmin ? [{ id: "review", label: "Review queue", count: queue.length, alert: queue.length > 0 }] : []),
  ];

  const emptyText =
    tab === "review" ? "Nothing waiting for review."
      : tab === "mine" ? "You haven't written an article yet. Documented something useful? Share it with the team."
        : "No articles yet. Be the first to write one.";

  return (
    <AppLayout>
      <div className="kb-head">
        <div>
          <div className="page-title">Knowledge Base</div>
          <div className="kb-sub">Company manuals and how-tos. Document your work so the whole team can follow it.</div>
        </div>
        <button className="kb-new-btn" onClick={openNew}>Write article</button>
      </div>

      <div className="kb-tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={"kb-tab" + (tab === t.id ? " is-active" : "")}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            <span className={"kb-tab-count" + (t.alert ? " is-alert" : "")}>{t.count}</span>
          </button>
        ))}
      </div>

      <div className="kb-controls">
        <input className="kb-search" placeholder="Search articles…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="kb-filter" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="all">All categories</option>
          {KB_CATEGORIES.map((c) => (<option key={c.value} value={c.value}>{c.label}</option>))}
        </select>
      </div>

      {loading && <div className="kb-status-line">Loading…</div>}
      {error && <div className="kb-status-line kb-error">{error}</div>}

      {!loading && !error && visible.length === 0 && <div className="kb-empty">{emptyText}</div>}

      {!loading && !error && visible.length > 0 && <div className="kb-grid">{visible.map(renderCard)}</div>}

      {/* ---------- Reader ---------- */}
      {reading && (
        <div className="modal-overlay kb-overlay" onClick={() => setReading(null)}>
          <div className="kb-modal kb-reader" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={reading.title}>
            <div className="kb-modal-head">
              <div>
                <div className="kb-card-top">
                  <span className={"kb-cat cat-" + reading.category}>{kbCategoryLabel(reading.category)}</span>
                  {reading.status !== "approved" && <span className={"kb-status s-" + reading.status}>{STATUS_LABEL[reading.status]}</span>}
                </div>
                <h2 className="kb-reader-title">{reading.title}</h2>
                <div className="kb-card-meta">
                  <span>By {reading.authorName || reading.authorEmail}</span>
                  <span>·</span>
                  <span>Updated {toDisplay(reading.updatedAt || reading.createdAt)}</span>
                  {reading.status === "approved" && reading.reviewedByName && (<><span>·</span><span>Approved by {reading.reviewedByName}</span></>)}
                </div>
              </div>
              <button type="button" className="kb-close" onClick={() => setReading(null)} aria-label="Close">×</button>
            </div>

            <div className="kb-modal-body">
              {reading.status === "rejected" && reading.reviewNote && (
                <div className="kb-review-note"><strong>Sent back by {reading.reviewedByName || "an admin"}:</strong> {reading.reviewNote}</div>
              )}
              {reading.summary && <p className="kb-reader-summary">{reading.summary}</p>}
              <ArticleBody text={reading.body} />
              {reading.tags && (
                <div className="kb-tags">
                  {reading.tags.split(",").map((t) => t.trim()).filter(Boolean).map((t) => <span className="kb-tag" key={t}>{t}</span>)}
                </div>
              )}
            </div>

            <div className="kb-modal-foot">
              <div className="kb-foot-left">
                {canDelete(reading) && <button className="kb-link-danger" onClick={() => setDeleteTarget(reading)} disabled={busy}>Delete</button>}
                {isAdmin && reading.status === "approved" && (
                  <button className="kb-link-danger" onClick={() => { setSendBack(reading); setSendBackNote(""); }} disabled={busy}>Unpublish</button>
                )}
              </div>
              <div className="kb-foot-right">
                {canEdit(reading) && <button className="modal-btn-secondary" onClick={() => openEdit(reading)} disabled={busy}>Edit</button>}
                {isAdmin && reading.status === "pending" && (
                  <>
                    <button className="modal-btn-secondary" onClick={() => { setSendBack(reading); setSendBackNote(""); }} disabled={busy}>Send back</button>
                    <button className="modal-btn-primary" onClick={() => handleApprove(reading)} disabled={busy}>{busy ? "Working…" : "Approve & publish"}</button>
                  </>
                )}
                {isAdmin && reading.status === "rejected" && (
                  <button className="modal-btn-primary" onClick={() => handleApprove(reading)} disabled={busy}>Publish anyway</button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------- Editor ---------- */}
      {editor && (
        <div className="modal-overlay kb-overlay" onClick={closeEditor}>
          <div className="kb-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Article editor">
            <div className="kb-modal-head">
              <div>
                <div className="kb-modal-title">{editor.mode === "edit" ? "Edit article" : "Write an article"}</div>
                <div className="kb-sub">
                  {isAdmin ? "As an admin you can publish straight away." : "An admin reviews every article before the team sees it."}
                </div>
              </div>
              <button type="button" className="kb-close" onClick={closeEditor} disabled={saving} aria-label="Close">×</button>
            </div>

            <div className="kb-modal-body">
              {formError && <div className="form-error">{formError}</div>}
              {editor.mode === "edit" && editor.article.status === "rejected" && editor.article.reviewNote && (
                <div className="kb-review-note"><strong>Admin's note:</strong> {editor.article.reviewNote}</div>
              )}

              <div className="form-row">
                <div className="form-field kb-grow">
                  <label className="form-label">Title</label>
                  <input className="form-input" value={form.title} onChange={(e) => field("title", e.target.value)} disabled={saving} autoFocus placeholder="How to deploy CoreForge to Vercel" />
                </div>
                <div className="form-field">
                  <label className="form-label">Category</label>
                  <select className="form-input" value={form.category} onChange={(e) => field("category", e.target.value)} disabled={saving}>
                    {KB_CATEGORIES.map((c) => (<option key={c.value} value={c.value}>{c.label}</option>))}
                  </select>
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">Summary</label>
                <input className="form-input" value={form.summary} onChange={(e) => field("summary", e.target.value)} disabled={saving} maxLength={200} placeholder="One line: what this article helps someone do" />
              </div>

              <div className="form-field">
                <div className="kb-body-label">
                  <label className="form-label">Article</label>
                  <div className="kb-toggle">
                    <button type="button" className={!preview ? "is-active" : ""} onClick={() => setPreview(false)}>Write</button>
                    <button type="button" className={preview ? "is-active" : ""} onClick={() => setPreview(true)}>Preview</button>
                  </div>
                </div>
                {!preview && (
                  <textarea className="form-input form-textarea kb-editor" value={form.body} onChange={(e) => field("body", e.target.value)} disabled={saving} rows={14} placeholder={BODY_HINT} spellCheck />
                )}
                {preview && (
                  <div className="kb-preview">{form.body.trim() ? <ArticleBody text={form.body} /> : <div className="kb-empty-preview">Nothing to preview yet.</div>}</div>
                )}
                <div className="form-hint">Formatting: <code>## Heading</code> · <code>- bullet</code> · <code>1. step</code> · <code>`code`</code> · <code>**bold**</code> · code blocks between <code>```</code> lines. Never paste passwords; they belong in Accounts.</div>
              </div>

              <div className="form-field">
                <label className="form-label">Tags</label>
                <input className="form-input" value={form.tags} onChange={(e) => field("tags", e.target.value)} disabled={saving} placeholder="vercel, deploy, git (comma separated)" />
              </div>
            </div>

            <div className="kb-modal-foot">
              <div className="kb-foot-left" />
              <div className="kb-foot-right">
                <button className="modal-btn-secondary" onClick={closeEditor} disabled={saving}>Cancel</button>
                {editor.mode === "new" && isAdmin && (
                  <>
                    <button className="modal-btn-secondary" onClick={() => handleSave()} disabled={saving}>Submit for review</button>
                    <button className="modal-btn-primary" onClick={() => handleSave({ publish: true })} disabled={saving}>{saving ? "Saving…" : "Publish"}</button>
                  </>
                )}
                {editor.mode === "new" && !isAdmin && (
                  <button className="modal-btn-primary" onClick={() => handleSave()} disabled={saving}>{saving ? "Submitting…" : "Submit for review"}</button>
                )}
                {editor.mode === "edit" && (
                  <button className="modal-btn-primary" onClick={() => handleSave()} disabled={saving}>
                    {saving ? "Saving…" : isAdmin ? "Save changes" : "Resubmit for review"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------- Send back / unpublish ---------- */}
      {sendBack && (
        <div className="modal-overlay kb-overlay" onClick={() => !busy && setSendBack(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">{sendBack.status === "approved" ? "Unpublish article" : "Send back to author"}</div>
            <p className="modal-text">
              <span className="modal-emphasis">{sendBack.title}</span> goes back to {sendBack.authorName || sendBack.authorEmail}. Tell them what to change.
            </p>
            <div className="form-field">
              <label className="form-label">Note to the author</label>
              <textarea className="form-input form-textarea" rows={3} value={sendBackNote} onChange={(e) => setSendBackNote(e.target.value)} disabled={busy} autoFocus placeholder="e.g. Add the exact git commands and a screenshot of the Vercel settings." />
            </div>
            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={() => setSendBack(null)} disabled={busy}>Cancel</button>
              <button className="modal-btn-primary" onClick={confirmSendBack} disabled={busy || !sendBackNote.trim()}>{busy ? "Sending…" : "Send back"}</button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- Delete ---------- */}
      {deleteTarget && (
        <div className="modal-overlay kb-overlay" onClick={() => !busy && setDeleteTarget(null)}>
          <div className="modal-panel modal-panel-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">Delete article</div>
            <p className="modal-text">
              Delete <span className="modal-emphasis">{deleteTarget.title}</span>? This cannot be undone.
            </p>
            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={() => setDeleteTarget(null)} disabled={busy}>Cancel</button>
              <button className="modal-btn-danger" onClick={confirmDelete} disabled={busy}>{busy ? "Deleting…" : "Delete"}</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

export default KnowledgeBase;
