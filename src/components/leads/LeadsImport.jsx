// src/components/leads/LeadsImport.jsx
// Import leads from a CSV file: pick file → check every row → import.
// Nothing is saved until "Import" is clicked. Rows with errors are never
// imported; duplicates are skipped unless you choose to include them.

import { useMemo, useRef, useState } from "react";
import { Upload, Download, AlertTriangle, CheckCircle2, XCircle, Copy } from "lucide-react";
import { STATUS_MAP } from "../../content/leadsConfig";
import { MAX_IMPORT_ROWS, downloadLeadsTemplate, mapCsvToLeads } from "../../utils/leadsCsv";
import { useEscape } from "../../hooks/useEscape";

function rowState(r) {
  if (r.errors.length) return "error";
  if (r.duplicates.length) return "duplicate";
  return "ready";
}

function LeadsImport({ existingLeads, assignees, onImport, onClose }) {
  const inputRef = useRef(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState(null); // mapCsvToLeads output
  const [readError, setReadError] = useState("");
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [importing, setImporting] = useState(false);
  const [done, setDone] = useState(null); // number imported
  const [saveError, setSaveError] = useState("");

  useEscape(() => {
    if (!importing) onClose();
  });

  const counts = useMemo(() => {
    const c = { ready: 0, duplicate: 0, error: 0, warnings: 0 };
    (result?.rows || []).forEach((r) => {
      c[rowState(r)] += 1;
      if (r.warnings.length) c.warnings += 1;
    });
    return c;
  }, [result]);

  const toImport = useMemo(
    () => (result?.rows || []).filter((r) => {
      const s = rowState(r);
      return s === "ready" || (s === "duplicate" && includeDuplicates);
    }),
    [result, includeDuplicates]
  );

  async function handleFile(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setReadError("");
    setResult(null);
    setDone(null);
    setSaveError("");
    if (!/\.csv$/i.test(file.name)) {
      setReadError("Choose a .csv file. In Excel: File → Save As → CSV UTF-8.");
      return;
    }
    try {
      const text = await file.text();
      const mapped = mapCsvToLeads(text, { existingLeads, assignees });
      setFileName(file.name);
      if (mapped.error) setReadError(mapped.error);
      else setResult(mapped);
    } catch (err) {
      console.error(err);
      setReadError("Could not read the file.");
    }
  }

  async function handleImport() {
    if (!toImport.length) return;
    setImporting(true);
    setSaveError("");
    try {
      const saved = await onImport(
        toImport.map((r) => ({ data: r.data, note: r.note })),
        fileName
      );
      setDone(saved);
    } catch (err) {
      console.error(err);
      setSaveError("Import failed — nothing after the last saved batch was imported. " + (err.message || ""));
    } finally {
      setImporting(false);
    }
  }

  let importLabel = "Import " + toImport.length + " lead" + (toImport.length === 1 ? "" : "s");
  if (importing) importLabel = "Importing…";

  return (
    <div className="modal-overlay" onClick={() => !importing && onClose()}>
      <div className="modal-panel leads-modal-wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">Import leads from CSV</div>

        {done !== null && (
          <>
            <div className="leads-import-done">
              <CheckCircle2 size={18} /> {done} lead{done === 1 ? "" : "s"} imported from {fileName}.
            </div>
            <div className="modal-actions">
              <button className="modal-btn-primary" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        )}

        {done === null && (
          <>
            <ol className="leads-import-steps">
              <li>
                Download the template, or use a file exported from Leads.{" "}
                <button type="button" className="leads-mini-btn" onClick={downloadLeadsTemplate}>
                  <Download size={11} /> Template
                </button>
              </li>
              <li>
                Fill in one lead per row. <strong>Name</strong> and <strong>Location</strong> are required. Projects can be
                several, separated by a semicolon (Website; CRM).
              </li>
              <li>Save as CSV (in Excel: File → Save As → CSV UTF-8) and choose the file below. Up to {MAX_IMPORT_ROWS} rows.</li>
            </ol>

            <input ref={inputRef} type="file" accept=".csv,text/csv" onChange={handleFile} hidden />
            <button type="button" className="leads-file-btn" onClick={() => inputRef.current && inputRef.current.click()} disabled={importing}>
              <Upload size={14} /> {fileName ? "Choose another file" : "Choose CSV file"}
            </button>
            {fileName && <span className="leads-file-name">{fileName}</span>}

            {readError && <div className="form-error leads-import-error">{readError}</div>}

            {result && (
              <>
                <div className="leads-import-summary">
                  <span className="leads-import-pill ready">
                    <CheckCircle2 size={12} /> {counts.ready} ready
                  </span>
                  <span className="leads-import-pill duplicate">
                    <Copy size={12} /> {counts.duplicate} duplicate{counts.duplicate === 1 ? "" : "s"}
                  </span>
                  <span className="leads-import-pill error">
                    <XCircle size={12} /> {counts.error} with errors (skipped)
                  </span>
                  {counts.warnings > 0 && (
                    <span className="leads-import-pill warn">
                      <AlertTriangle size={12} /> {counts.warnings} with notes
                    </span>
                  )}
                </div>

                {result.unknownColumns.length > 0 && (
                  <div className="leads-hint-warn">Columns ignored: {result.unknownColumns.join(", ")}</div>
                )}

                {counts.duplicate > 0 && (
                  <label className="leads-check">
                    <input type="checkbox" checked={includeDuplicates} onChange={(e) => setIncludeDuplicates(e.target.checked)} />
                    Import duplicates too (not recommended)
                  </label>
                )}

                <div className="leads-import-table">
                  <div className="leads-import-row head">
                    <span>Row</span>
                    <span>Lead</span>
                    <span>Status</span>
                    <span>Check</span>
                  </div>
                  {result.rows.map((r) => {
                    const state = rowState(r);
                    const messages = [...r.errors, ...r.duplicates, ...r.warnings];
                    return (
                      <div key={r.line} className={"leads-import-row " + state}>
                        <span className="leads-dim">{r.line}</span>
                        <span>
                          <strong>{r.data.name || "—"}</strong>
                          <span className="leads-dim"> · {r.data.location || "no location"}</span>
                        </span>
                        <span>{STATUS_MAP[r.data.status] ? STATUS_MAP[r.data.status].label : "New"}</span>
                        <span className="leads-import-msgs">
                          {messages.length === 0 && <span className="leads-import-ok">OK</span>}
                          {messages.map((m, i) => (
                            <span key={i}>{m}</span>
                          ))}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {saveError && <div className="form-error leads-import-error">{saveError}</div>}

            <div className="modal-actions">
              <button className="modal-btn-secondary" onClick={onClose} disabled={importing}>
                Cancel
              </button>
              <button className="modal-btn-primary" onClick={handleImport} disabled={importing || toImport.length === 0}>
                {importLabel}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default LeadsImport;
