// src/components/leads/EmailComposer.jsx
// Email a lead from a template — no EmailJS. The filled-in email opens in
// Gmail (web) or the computer's own mail app, or is copied to paste anywhere.
// Nothing is sent by CoreForge itself; the person sends it from their mailbox.

import { useMemo, useState } from "react";
import { Copy, ExternalLink, Mail, Ban } from "lucide-react";
import { EMAIL_TEMPLATES, TEMPLATE_FOR_STATUS } from "../../content/leadsConfig";
import { buildTemplateVars, fillTemplate, gmailComposeUrl, mailtoHref } from "../../utils/leads";
import { useEscape } from "../../hooks/useEscape";

function EmailComposer({ lead, senderName, onClose, onOpened }) {
  useEscape(onClose);

  const vars = useMemo(() => buildTemplateVars(lead, senderName), [lead, senderName]);
  const startId = TEMPLATE_FOR_STATUS[lead.status] || EMAIL_TEMPLATES[0].id;
  const startTpl = EMAIL_TEMPLATES.find((t) => t.id === startId) || EMAIL_TEMPLATES[0];

  const [templateId, setTemplateId] = useState(startTpl.id);
  const [subject, setSubject] = useState(() => fillTemplate(startTpl.subject, vars));
  const [body, setBody] = useState(() => fillTemplate(startTpl.body, vars));
  const [markContacted, setMarkContacted] = useState(lead.status === "new");
  const [copied, setCopied] = useState("");

  const template = EMAIL_TEMPLATES.find((t) => t.id === templateId) || EMAIL_TEMPLATES[0];
  const blocked = lead.status === "not_interested";
  const hasPlaceholder = body.includes("[add the next step here]");

  function pickTemplate(id) {
    const t = EMAIL_TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    setTemplateId(id);
    setSubject(fillTemplate(t.subject, vars));
    setBody(fillTemplate(t.body, vars));
  }

  function open(how) {
    if (how === "gmail") {
      window.open(gmailComposeUrl(lead.email, subject, body), "_blank", "noopener,noreferrer");
    } else {
      window.location.href = mailtoHref(lead.email, subject, body);
    }
    onOpened({ templateLabel: template.label, how, markContacted });
  }

  async function copy(what) {
    const text = what === "subject" ? subject : body;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 1600);
    } catch (err) {
      console.error(err);
    }
  }

  if (blocked) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal-panel modal-panel-sm" onClick={(e) => e.stopPropagation()}>
          <div className="modal-title">Do not contact</div>
          <p className="modal-text">
            <Ban size={14} /> <span className="modal-emphasis">{lead.name}</span> is marked Not interested. Change the
            status first if they asked to hear from us again.
          </p>
          <div className="modal-actions">
            <button className="modal-btn-secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-panel leads-modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">Email {lead.name}</div>

        <div className="form-row">
          <div className="form-field">
            <label className="form-label">To</label>
            <input className="form-input" value={lead.email} readOnly />
          </div>
          <div className="form-field">
            <label className="form-label">Template</label>
            <select className="form-input" value={templateId} onChange={(e) => pickTemplate(e.target.value)}>
              {EMAIL_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-field">
          <label className="form-label leads-label-row">
            <span>Subject</span>
            <button type="button" className="leads-mini-btn" onClick={() => copy("subject")}>
              <Copy size={11} /> {copied === "subject" ? "Copied" : "Copy"}
            </button>
          </label>
          <input className="form-input" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>

        <div className="form-field">
          <label className="form-label leads-label-row">
            <span>Message</span>
            <button type="button" className="leads-mini-btn" onClick={() => copy("body")}>
              <Copy size={11} /> {copied === "body" ? "Copied" : "Copy"}
            </button>
          </label>
          <textarea
            className="form-input form-textarea leads-email-body"
            rows={14}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>

        {hasPlaceholder && <div className="leads-hint-warn">Replace “[add the next step here]” before sending.</div>}

        {lead.status === "new" && (
          <label className="leads-check">
            <input type="checkbox" checked={markContacted} onChange={(e) => setMarkContacted(e.target.checked)} />
            Mark this lead as Contacted
          </label>
        )}

        <div className="modal-actions">
          <button className="modal-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="modal-btn-secondary" onClick={() => open("mailto")}>
            <Mail size={12} /> Mail app
          </button>
          <button className="modal-btn-primary" onClick={() => open("gmail")}>
            <ExternalLink size={12} /> Open in Gmail
          </button>
        </div>
      </div>
    </div>
  );
}

export default EmailComposer;
