// src/pages/DocumentTemplates.jsx
// Download the official CoreForge Word / PDF document templates.
// Files are static assets in /public/templates, served by Vercel.

import { useState, useMemo } from "react";
import { FileText, FileDown, Eye, Type, Info } from "lucide-react";
import AppLayout from "../components/AppLayout";
import { useActor } from "../hooks/useActor";
import { auditLog } from "../services/auditService";
import {
  DOCUMENT_TEMPLATES,
  TEMPLATE_GROUPS,
  TEMPLATE_EXTRAS,
  TEMPLATE_VERSION,
  TEMPLATE_UPDATED,
} from "../content/documentTemplates";
import "./DocumentTemplates.css";

function DocumentTemplates() {
  const actor = useActor();
  const [group, setGroup] = useState("all");

  const visible = useMemo(
    () => (group === "all" ? DOCUMENT_TEMPLATES : DOCUMENT_TEMPLATES.filter((t) => t.group === group)),
    [group]
  );

  function logDownload(name, kind) {
    auditLog({ action: "template-download", module: "templates", user: actor.email, details: `${name} (${kind})` });
  }

  return (
    <AppLayout>
      <div className="dt-head">
        <div className="page-title">Document Templates</div>
        <div className="dt-head-actions">
          <a className="dt-btn dt-btn-ghost" href={TEMPLATE_EXTRAS.fonts} download onClick={() => logDownload("Fonts", "zip")}>
            <Type size={14} strokeWidth={2} /> Fonts
          </a>
          <a className="dt-btn dt-btn-primary" href={TEMPLATE_EXTRAS.master} download onClick={() => logDownload("Master template", "dotx")}>
            <FileDown size={14} strokeWidth={2} /> Master Template
          </a>
        </div>
      </div>

      <div className="dt-intro">
        <Info size={16} strokeWidth={2} />
        <div>
          <b>Use these for every company document.</b> Download the <b>Word template</b> to start a new document (Word opens an untitled copy).
          Grey text in [brackets] is a placeholder. Headings number themselves, and the header, footer and page numbers are automatic.
          <span className="dt-version">Version {TEMPLATE_VERSION} · updated {TEMPLATE_UPDATED}</span>
        </div>
      </div>

      <div className="dt-filters">
        {TEMPLATE_GROUPS.map((g) => (
          <button key={g.value} className={"dt-filter" + (group === g.value ? " is-active" : "")} onClick={() => setGroup(g.value)}>
            {g.label}
            <span className="dt-filter-count">
              {g.value === "all" ? DOCUMENT_TEMPLATES.length : DOCUMENT_TEMPLATES.filter((t) => t.group === g.value).length}
            </span>
          </button>
        ))}
      </div>

      <div className="dt-grid">
        {visible.map((t) => (
          <article className="dt-card" key={t.code}>
            <a className="dt-thumb" href={t.pdf} target="_blank" rel="noreferrer" title="Open PDF preview" onClick={() => logDownload(t.name, "pdf-view")}>
              <img src={t.thumb} alt={t.name + " preview"} loading="lazy" />
              <span className="dt-thumb-hover"><Eye size={16} strokeWidth={2} /> Preview</span>
            </a>
            <div className="dt-body">
              <div className="dt-top">
                <span className="dt-code">{t.code}</span>
                <span className="dt-pages">{t.pages} {t.pages === 1 ? "page" : "pages"}</span>
              </div>
              <h3 className="dt-name">{t.name}</h3>
              <p className="dt-desc">{t.description}</p>
              <div className="dt-use">
                {t.useFor.map((u) => (
                  <span className="dt-tag" key={u}>{u}</span>
                ))}
              </div>
              <div className="dt-actions">
                <a className="dt-btn dt-btn-primary" href={t.dotx} download onClick={() => logDownload(t.name, "dotx")} title="Start a new document from this template">
                  <FileDown size={14} strokeWidth={2} /> Word Template
                </a>
                <a className="dt-btn dt-btn-ghost" href={t.docx} download onClick={() => logDownload(t.name, "docx")} title="Editable Word document">
                  <FileText size={14} strokeWidth={2} /> .docx
                </a>
                <a className="dt-btn dt-btn-ghost" href={t.pdf} target="_blank" rel="noreferrer" onClick={() => logDownload(t.name, "pdf")} title="Open the PDF">
                  PDF
                </a>
              </div>
            </div>
          </article>
        ))}
      </div>
    </AppLayout>
  );
}

export default DocumentTemplates;
