// src/utils/minutesParser.js
// Turns the text of a filled-in CoreForge Meeting Minutes template
// (CoreForge-04-Meeting-Minutes) into structured minutes.
//
// Input: lines in reading order, as produced by minutesPdf.js:
//   { page, y, text, cells: [{ x, str }] }
// Plain strings also work ("cell | cell"), without position information.
// Pure functions only: no PDF code here.
//
// The template's sections:
//   header        Meeting · Date · Time · Location / platform · Chairperson · Minutes taken by
//   1. Attendance            Name | Role | Attendance
//   2. Opening and Welcome
//   3. Approval of Previous Minutes
//   4. Agenda Items          4.n Title → DISCUSSION … → Decision …
//   5. Action Items          # | Action | Owner | Due | Status
//   6. Next Meeting          Date · Time · Location
//   7. Closure
//   Approval of Minutes      (signature block: ignored)

const PLACEHOLDER = /\[[^\]]*\]/;
const ATTENDANCE_WORDS = /^(present|apology|apologies|absent|late|excused)$/i;

// Repeating page furniture from the template's header and footer.
const NOISE = [
  /^CORE FORGE\b.*We Build\. You Grow\./i,
  /^DOCUMENT REF\b/i,
  /^VERSION\b.*\bDATE\b/i,
  /^INTERNAL$/i,
  /^MEETING MINUTES$/i,
  /^\[?(Street address|Suburb, City, 0000|\+27 00 000 0000|info@coreforge\.co\.za|www\.coreforge\.co\.za)\]?$/i,
  /^Page \d+ of \d+$/i,
];

const SECTIONS = [
  { key: "attendance", re: /^1\.\s*Attendance\b/i },
  { key: "opening", re: /^2\.\s*Opening(\s+and\s+Welcome)?\b/i },
  { key: "previous", re: /^3\.\s*Approval of Previous Minutes\b/i },
  { key: "agenda", re: /^4\.\s*Agenda Items?\b/i },
  { key: "actions", re: /^5\.\s*Action Items?\b/i },
  { key: "next", re: /^6\.\s*Next Meeting\b/i },
  { key: "closure", re: /^7\.\s*Closure\b/i },
  { key: "signoff", re: /^Approval of Minutes\b/i },
];

function squash(s) {
  return String(s || "").replace(/\s+/g, " ").trim();
}

// "D I S C U S S I O N" → "DISCUSSION" (letter-spaced headings in the template).
function unspace(s) {
  return String(s || "").replace(/\b(?:[A-Za-z] ){2,}[A-Za-z]\b/g, (m) => m.replace(/ /g, ""));
}

function normaliseLine(l, i) {
  if (typeof l === "string") {
    const parts = l.split("|").map((c) => squash(unspace(c))).filter(Boolean);
    return { page: 1, y: -i, cells: parts.map((str) => ({ x: undefined, str })), text: parts.join(" | ") };
  }
  const cells = (l.cells || []).map((c) => ({ x: c.x, str: squash(unspace(c.str)) })).filter((c) => c.str);
  return { page: l.page || 1, y: l.y ?? -i, cells, text: cells.map((c) => c.str).join(" | ") };
}

function flat(line) {
  return squash(line.cells.map((c) => c.str).join(" "));
}

// Value after a label, up to the next known label.
function labelValue(text, label, nextLabels) {
  const t = " " + text + " ";
  const i = t.toLowerCase().indexOf(" " + label.toLowerCase() + " ");
  if (i < 0) return "";
  const rest = t.slice(i + label.length + 2);
  let end = rest.length;
  nextLabels.forEach((n) => {
    const j = (" " + rest).toLowerCase().indexOf(" " + n.toLowerCase() + " ");
    if (j >= 0 && j - 1 < end) end = Math.max(0, j - 1);
  });
  return squash(rest.slice(0, end));
}

// Every string value inside an object (for the placeholder check).
function stringsIn(v) {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(stringsIn);
  if (v && typeof v === "object") return Object.values(v).flatMap(stringsIn);
  return [];
}

function isPlaceholder(v) {
  return !v || PLACEHOLDER.test(v);
}

export function emptyMinutes() {
  return {
    title: "",
    date: "",
    time: "",
    location: "",
    chairperson: "",
    takenBy: "",
    docRef: "",
    attendance: [],
    opening: "",
    previousMinutes: "",
    agendaItems: [],
    actionItems: [],
    nextMeeting: { date: "", time: "", location: "" },
    closure: "",
  };
}

// ---- Tables ----
// Columns come from the header row's cell positions. Rows are lines that fill
// two or more columns; a line that fills only one column is a wrapped piece of
// a cell and joins the nearest row (above it → in front, below it → after).
function parseTable(lines, isHeader, keys) {
  const hi = lines.findIndex(isHeader);
  const header = hi >= 0 ? lines[hi] : null;
  const body = hi >= 0 ? lines.slice(hi + 1) : lines;
  const positioned = header && header.cells.every((c) => typeof c.x === "number");
  const colX = positioned ? header.cells.map((c) => c.x) : null;

  function columnOf(cell, idx) {
    if (!colX || typeof cell.x !== "number") return Math.min(idx, keys.length - 1);
    let col = 0;
    colX.forEach((x, k) => { if (cell.x >= x - 8) col = k; });
    return Math.min(col, keys.length - 1);
  }

  const placed = body.map((l) => {
    const cols = {};
    l.cells.forEach((c, idx) => {
      const k = columnOf(c, idx);
      cols[k] = cols[k] ? cols[k] + " " + c.str : c.str;
    });
    return { line: l, cols, count: Object.keys(cols).length };
  });

  const rows = placed.filter((p) => p.count >= 2).map((p) => ({ ...p, cols: { ...p.cols } }));
  const fragments = placed.filter((p) => p.count < 2);

  fragments.forEach((f) => {
    if (rows.length === 0) return;
    let best = null;
    rows.forEach((r) => {
      if (r.line.page !== f.line.page) return;
      const d = Math.abs(r.line.y - f.line.y);
      if (!best || d < best.d) best = { r, d };
    });
    if (!best) return;
    const [k, v] = Object.entries(f.cols)[0] || [];
    if (k === undefined) return;
    const above = f.line.y > best.r.line.y; // PDF y grows upwards
    const cur = best.r.cols[k] || "";
    best.r.cols[k] = squash(above ? v + " " + cur : cur + " " + v);
  });

  return rows.map((r) => {
    const o = {};
    keys.forEach((key, k) => { o[key] = squash(r.cols[k] || ""); });
    return o;
  });
}

export function parseMinutesLines(rawLines) {
  const out = emptyMinutes();
  const warnings = [];
  const all = rawLines.map(normaliseLine);

  // Document ref (from the page header) before the noise filter removes it.
  const refLine = all.find((l) => /DOCUMENT REF/i.test(flat(l)));
  if (refLine) {
    const m = flat(refLine).match(/DOCUMENT REF\s+(.+)$/i);
    if (m && !isPlaceholder(m[1])) out.docRef = squash(m[1]);
  }

  const lines = all.filter((l) => l.cells.length && !NOISE.some((re) => re.test(flat(l))));

  // Split into sections.
  const buckets = { header: [] };
  let current = "header";
  lines.forEach((l) => {
    const hit = SECTIONS.find((s) => s.re.test(flat(l)));
    if (hit) {
      current = hit.key;
      buckets[current] = buckets[current] || [];
      return;
    }
    (buckets[current] = buckets[current] || []).push(l);
  });

  if (!buckets.attendance && !buckets.agenda && !buckets.actions) {
    return { minutes: out, warnings: ["This doesn't look like the CoreForge Meeting Minutes template. Check that you uploaded the right PDF."], recognised: false };
  }

  // ---- Header ----
  const head = (buckets.header || []).map(flat).join(" ");
  out.title = labelValue(head, "Meeting", ["Date", "Time", "Location / platform", "Chairperson", "Minutes taken by"]);
  out.date = labelValue(head, "Date", ["Time", "Location / platform", "Chairperson", "Minutes taken by"]);
  out.time = labelValue(head, "Time", ["Location / platform", "Chairperson", "Minutes taken by"]);
  out.location = labelValue(head, "Location / platform", ["Chairperson", "Minutes taken by"]);
  out.chairperson = labelValue(head, "Chairperson", ["Minutes taken by"]);
  out.takenBy = labelValue(head, "Minutes taken by", []);
  if (!out.title && buckets.header && buckets.header[0]) out.title = flat(buckets.header[0]);

  // ---- 1. Attendance ----
  out.attendance = parseTable(
    buckets.attendance || [],
    (l) => /^name$/i.test(l.cells[0]?.str || "") && l.cells.some((c) => /^role$/i.test(c.str)),
    ["name", "role", "attendance"]
  ).map((r) => {
    // Two cells only: was the second one the attendance?
    if (!r.attendance && ATTENDANCE_WORDS.test(r.role)) return { name: r.name, role: "", attendance: r.role };
    return { ...r, attendance: r.attendance || "Present" };
  });

  // ---- 2 / 3 / 7. Free text ----
  out.opening = (buckets.opening || []).map(flat).join(" ");
  out.previousMinutes = (buckets.previous || []).map(flat).join(" ");
  out.closure = (buckets.closure || []).map(flat).join(" ");

  // ---- 4. Agenda items ----
  let item = null;
  let mode = "";
  (buckets.agenda || []).forEach((l) => {
    const plain = flat(l);
    const start = plain.match(/^4\.(\d+)\s*(.*)$/);
    if (start) {
      item = { number: "4." + start[1], title: squash(start[2]), discussion: "", decision: "" };
      out.agendaItems.push(item);
      mode = "";
      return;
    }
    if (/^discussion:?$/i.test(plain)) { mode = "discussion"; return; }
    if (/^decisions?:?$/i.test(plain)) { mode = "decision"; return; }
    if (!item) { item = { number: "4.1", title: "", discussion: "", decision: "" }; out.agendaItems.push(item); }
    const inlineD = plain.match(/^discussion[:\s]+(.+)$/i);
    const inlineDec = plain.match(/^decisions?[:\s]+(.+)$/i);
    if (inlineD) { mode = "discussion"; item.discussion = squash(item.discussion + " " + inlineD[1]); return; }
    if (inlineDec) { mode = "decision"; item.decision = squash(item.decision + " " + inlineDec[1]); return; }
    if (mode === "decision") item.decision = squash(item.decision + " " + plain);
    else if (mode === "discussion") item.discussion = squash(item.discussion + " " + plain);
    else item.title = squash(item.title + " " + plain);
  });

  // ---- 5. Action items ----
  out.actionItems = parseTable(
    buckets.actions || [],
    (l) => l.cells[0]?.str === "#" || (/^action$/i.test(l.cells[0]?.str || "") && l.cells.some((c) => /^owner$/i.test(c.str))),
    ["number", "action", "owner", "due", "status"]
  ).map((r) => {
    // No "#" column found (plain text input): shift left.
    if (!/^\d*$/.test(r.number)) return { action: r.number, owner: r.action, due: r.owner, status: r.due || "Open" };
    return { action: r.action, owner: r.owner, due: r.due, status: r.status || "Open" };
  });

  // ---- 6. Next meeting ----
  const nextText = (buckets.next || []).map(flat).join(" ");
  out.nextMeeting = {
    date: labelValue(nextText, "Date", ["Time", "Location"]),
    time: labelValue(nextText, "Time", ["Location"]),
    location: labelValue(nextText, "Location", []),
  };

  // ---- Clean-up ----
  out.attendance = out.attendance.filter((a) => a.name && !(isPlaceholder(a.name) && isPlaceholder(a.role)));
  out.actionItems = out.actionItems.filter((a) => a.action && !isPlaceholder(a.action));
  out.agendaItems = out.agendaItems.filter((a) => !(isPlaceholder(a.title) && isPlaceholder(a.discussion) && isPlaceholder(a.decision)));

  if (stringsIn(out).some((v) => PLACEHOLDER.test(v))) {
    warnings.push("Some fields still contain template placeholders in [square brackets]. Fill them in below before saving.");
  }
  if (out.agendaItems.length === 0) warnings.push("No agenda items were found. Add them below.");
  if (out.attendance.length === 0) warnings.push("No attendance rows were found. Add them below.");

  return { minutes: out, warnings, recognised: true };
}
