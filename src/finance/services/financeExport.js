// src/finance/services/financeExport.js
// CSV and PDF exports for the accountant. Everything is built in the browser.

import { jsPDF } from "jspdf";
import { totals, inMonth, inMonths, byCategory, taxYearLabel, monthLabel, profitSplit } from "./financeCalc";

function csvCell(v) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function download(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function exportTransactionsCsv(entries, months, { cat, acc }, fileLabel) {
  const rows = inMonths(entries, months).slice().sort((a, b) => a.date - b.date);
  const head = ["Date", "Type", "Amount (ZAR)", "Signed amount", "Category", "Account", "To account", "Description", "Party", "Source", "Reversal of", "Reversed", "Captured by"];
  const lines = rows.map((e) => [
    iso(e.date), e.type, e.amount.toFixed(2), (e.type === "out" ? -e.amount : e.type === "in" ? e.amount : 0).toFixed(2),
    cat[e.categoryId]?.name || "", acc[e.accountId]?.name || "", acc[e.toAccountId]?.name || "", e.description, e.party, e.source,
    e.reversalOf || "", e.reversedBy ? "yes" : "", e.createdByName || "",
  ].map(csvCell).join(","));
  download(`CoreForge-Transactions-${fileLabel}.csv`, "﻿" + [head.join(","), ...lines].join("\r\n"), "text/csv;charset=utf-8");
}

export function exportPnlCsv(entries, months, { cat }, fileLabel) {
  const catIds = Object.keys(byCategory(inMonths(entries, months)));
  const head = ["Month", "Money in", "Money out", "Profit", ...catIds.map((id) => cat[id]?.name || id)];
  const lines = months.map((k) => {
    const t = totals(inMonth(entries, k));
    const bc = byCategory(inMonth(entries, k));
    return [k, t.in.toFixed(2), t.out.toFixed(2), t.profit.toFixed(2), ...catIds.map((id) => ((bc[id]?.in || 0) - (bc[id]?.out || 0)).toFixed(2))].map(csvCell).join(",");
  });
  const t = totals(inMonths(entries, months));
  lines.push(["TOTAL", t.in.toFixed(2), t.out.toFixed(2), t.profit.toFixed(2)].map(csvCell).join(","));
  download(`CoreForge-ProfitLoss-${fileLabel}.csv`, "﻿" + [head.join(","), ...lines].join("\r\n"), "text/csv;charset=utf-8");
}

const R = (n) => {
  const v = Number(n) || 0;
  const [i, d] = Math.abs(v).toFixed(2).split(".");
  return (v < 0 ? "-" : "") + "R" + i.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + "." + d;
};

// One-page (or more) summary: P&L by month, category totals, profit split.
export function exportSummaryPdf(entries, months, { cat }, split, title, fileLabel) {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const W = 595.28;
  const M = 42;
  let y = M;
  const orange = [242, 109, 17];

  pdf.setFillColor(...orange);
  pdf.rect(0, 0, W, 6, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.setTextColor(21, 24, 29);
  pdf.text("CoreForge — Financial summary", M, (y += 20));
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.setTextColor(90, 90, 90);
  pdf.text(`${title} · generated ${new Date().toLocaleDateString("en-ZA")} · amounts in ZAR`, M, (y += 16));

  const t = totals(inMonths(entries, months));
  y += 26;
  [["Money in", t.in], ["Money out", t.out], ["Profit", t.profit]].forEach(([l, v], i) => {
    const x = M + i * 170;
    pdf.setFontSize(9);
    pdf.setTextColor(120, 120, 120);
    pdf.text(l.toUpperCase(), x, y);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(14);
    pdf.setTextColor(21, 24, 29);
    pdf.text(R(v), x, y + 18);
    pdf.setFont("helvetica", "normal");
  });
  y += 46;

  const table = (heading, header, rows, widths) => {
    if (y > 740) { pdf.addPage(); y = M; }
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(11);
    pdf.setTextColor(21, 24, 29);
    pdf.text(heading, M, y);
    y += 14;
    pdf.setFontSize(9);
    pdf.setFillColor(240, 240, 240);
    pdf.rect(M, y - 10, W - 2 * M, 16, "F");
    let x = M + 4;
    header.forEach((h, i) => {
      const right = i > 0;
      pdf.text(h, right ? x + widths[i] - 8 : x, y + 2, { align: right ? "right" : "left" });
      x += widths[i];
    });
    pdf.setFont("helvetica", "normal");
    y += 18;
    rows.forEach((r, ri) => {
      if (y > 800) { pdf.addPage(); y = M; }
      x = M + 4;
      const bold = ri === rows.length - 1 && r[0] === "Total";
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      r.forEach((c, i) => {
        const right = i > 0;
        pdf.text(String(c), right ? x + widths[i] - 8 : x, y, { align: right ? "right" : "left" });
        x += widths[i];
      });
      y += 15;
    });
    y += 14;
  };

  table(
    "Profit & loss by month",
    ["Month", "Money in", "Money out", "Profit"],
    [...months.map((k) => { const m = totals(inMonth(entries, k)); return [monthLabel(k), R(m.in), R(m.out), R(m.profit)]; }), ["Total", R(t.in), R(t.out), R(t.profit)]],
    [160, 115, 115, 115],
  );

  const bc = byCategory(inMonths(entries, months));
  const catRows = Object.entries(bc)
    .map(([id, v]) => [cat[id]?.name || id, R(v.in), R(v.out)])
    .sort((a, b) => a[0].localeCompare(b[0]));
  table("By category", ["Category", "In", "Out"], catRows, [230, 140, 140]);

  const s = profitSplit(t.profit, split);
  table("Profit split", ["Share", "%", "Amount"], s.map((x) => [x.label, `${x.pct}%`, R(x.amount)]), [230, 100, 180]);

  pdf.setFontSize(8);
  pdf.setTextColor(140, 140, 140);
  pdf.text("Prepared from CoreForge Finance. Ledger entries are permanent; corrections appear as reversing entries.", M, 822);
  pdf.save(`CoreForge-Summary-${fileLabel}.pdf`);
}

export { taxYearLabel };
