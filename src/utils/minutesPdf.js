// src/utils/minutesPdf.js
// Reads the text out of an uploaded PDF, in the browser, with pdfjs-dist
// (approved Dec 2026). The PDF itself is never uploaded or stored: only the
// structured minutes parsed from it are saved.
//
// Each output line is one row of text on the page. Pieces of text far apart on
// the same row (table cells) are joined with " | " so the parser can split them.

import { parseMinutesLines } from "./minutesParser";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB is plenty for a few pages of minutes

let pdfjsPromise = null;

// Load pdfjs only when someone actually uploads minutes (keeps the app small).
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]).then(([pdfjs, worker]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

// Group text items into rows (same y), left to right.
// Returns [{ page, y, text, cells: [{ x, str }] }]. Pieces of text far apart on
// the same row (table cells) become separate cells; text is "cell | cell".
export function itemsToLines(items, page = 1) {
  const rows = [];
  items
    .filter((it) => typeof it.str === "string" && it.str.trim() !== "")
    .forEach((it) => {
      const x = it.transform[4];
      const y = it.transform[5];
      const h = Math.abs(it.transform[3]) || it.height || 10;
      let row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, h * 0.35));
      if (!row) {
        row = { y, parts: [] };
        rows.push(row);
      }
      row.parts.push({ x, w: it.width || 0, str: it.str, h });
    });

  rows.sort((a, b) => b.y - a.y); // top of page first

  return rows.map((row) => {
    row.parts.sort((a, b) => a.x - b.x);
    const cells = [];
    let end = null;
    row.parts.forEach((p) => {
      const gap = end === null ? Infinity : p.x - end;
      if (gap > Math.max(14, p.h * 1.4)) {
        cells.push({ x: p.x, str: p.str.trim() });
      } else {
        const c = cells[cells.length - 1];
        const joiner = gap > 0.8 && !/\s$/.test(c.str) && !/^\s/.test(p.str) ? " " : "";
        c.str = (c.str + joiner + p.str).replace(/\s+/g, " ");
      }
      end = p.x + p.w;
    });
    const clean = cells.map((c) => ({ x: c.x, str: c.str.trim() })).filter((c) => c.str);
    return { page, y: row.y, cells: clean, text: clean.map((c) => c.str).join(" | ") };
  });
}

// File → { minutes, warnings, recognised }
export async function readMinutesPdf(file) {
  if (!file) throw new Error("Choose a PDF first.");
  if (file.type && file.type !== "application/pdf" && !/\.pdf$/i.test(file.name || "")) {
    throw new Error("That file isn't a PDF. Export the filled-in template as PDF first.");
  }
  if (file.size > MAX_BYTES) throw new Error("That PDF is larger than 10 MB.");

  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;

  const lines = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      lines.push(...itemsToLines(content.items, i));
    }
  } finally {
    doc.destroy();
  }

  if (lines.map((l) => l.text).join("").trim().length < 40) {
    throw new Error("No readable text was found. The PDF may be a scan or a photo. Fill in the template on a computer and use File → Save as PDF.");
  }
  return parseMinutesLines(lines);
}
