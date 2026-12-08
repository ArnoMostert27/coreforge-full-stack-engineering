// src/services/emailService.js
// Email notifications through EmailJS's REST API, called with fetch.
// No SDK dependency, no Cloud Functions, works on the Firebase Spark plan.
//
// Configure with Vite env vars (local .env.local AND Vercel project settings):
//   VITE_EMAILJS_SERVICE_ID   e.g. service_xxxxxxx
//   VITE_EMAILJS_TEMPLATE_ID  e.g. template_xxxxxxx
//   VITE_EMAILJS_PUBLIC_KEY   EmailJS "Public Key" (safe to ship to the browser)
//   VITE_APP_URL              e.g. https://coreforge.vercel.app (for links in emails)
//
// When any of the first three is missing, email is OFF and every call is a no-op.
//
// Template parameters sent with every email:
//   {{to_email}} {{to_name}} {{subject}} {{preheader}}
//   {{type_label}} {{headline}} {{from_name}} {{sent_at}} {{intro}}
//   {{{details}}}  (ready-made HTML rows: note the THREE braces)
//   {{button_text}} {{link}} {{app_link}}
//   {{message}}    (plain-text summary, kept for older templates)

const ENDPOINT = "https://api.emailjs.com/api/v1.0/email/send";

const SERVICE_ID = import.meta.env.VITE_EMAILJS_SERVICE_ID || "";
const TEMPLATE_ID = import.meta.env.VITE_EMAILJS_TEMPLATE_ID || "";
const PUBLIC_KEY = import.meta.env.VITE_EMAILJS_PUBLIC_KEY || "";
const APP_URL = (import.meta.env.VITE_APP_URL || "").replace(/\/$/, "");

export function emailEnabled() {
  return Boolean(SERVICE_ID && TEMPLATE_ID && PUBLIC_KEY);
}

function absoluteLink(link) {
  if (!link) return APP_URL || "";
  if (/^https?:\/\//.test(link)) return link;
  return (APP_URL || window.location.origin) + link;
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const PRIORITY_COLOURS = {
  urgent: ["#ff7a7e", "rgba(255,90,95,.5)", "rgba(255,90,95,.1)"],
  critical: ["#ff7a7e", "rgba(255,90,95,.5)", "rgba(255,90,95,.1)"],
  high: ["#ff7a7e", "rgba(255,90,95,.5)", "rgba(255,90,95,.1)"],
  medium: ["#ffb052", "rgba(255,160,60,.5)", "rgba(255,160,60,.1)"],
  low: ["#5fdca3", "rgba(63,214,143,.45)", "rgba(63,214,143,.1)"],
};

// rows: [[label, value], ...]. A value of { chip: "high", text: "High" } draws a coloured chip.
export function detailsHtml(rows) {
  const list = (rows || []).filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== "—");
  if (list.length === 0) return "";
  const cells = list.map(([label, value], i) => {
    const line = i < list.length - 1 ? "border-bottom:1px solid #262a31;" : "";
    let shown;
    if (value && typeof value === "object" && value.chip) {
      const [fg, border, bg] = PRIORITY_COLOURS[value.chip] || PRIORITY_COLOURS.medium;
      shown = `<span style="display:inline-block;padding:2px 10px;border-radius:999px;border:1px solid ${border};background:${bg};color:${fg};font-size:12px;font-weight:700;">${esc(value.text)}</span>`;
    } else {
      shown = `<span style="color:#eceef1;font-weight:600;">${esc(value)}</span>`;
    }
    return `<tr><td style="padding:12px 16px;${line}font-size:12px;color:#7d828c;width:96px;vertical-align:top;">${esc(label)}</td><td style="padding:12px 16px;${line}">${shown}</td></tr>`;
  });
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#181b21;border:1px solid #262a31;border-radius:12px;margin:0 0 6px 0;">${cells.join("")}</table>`;
}

function sentAt() {
  return new Date().toLocaleString("en-ZA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

// Send one email. Resolves true/false; never throws.
export async function sendEmail({ toEmail, toName, subject, message, link, typeLabel, headline, fromName, intro, rows, buttonText }) {
  if (!emailEnabled() || !toEmail) return false;
  const name = toName || toEmail.split("@")[0];
  const firstName = String(name).split(" ")[0];
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service_id: SERVICE_ID,
        template_id: TEMPLATE_ID,
        user_id: PUBLIC_KEY,
        template_params: {
          to_email: toEmail,
          to_name: firstName,
          subject: subject || "CoreForge notification",
          preheader: intro || message || "",
          type_label: (typeLabel || "Notification").toUpperCase(),
          headline: headline || subject || "CoreForge notification",
          from_name: fromName || "CoreForge",
          sent_at: sentAt(),
          intro: intro || message || "",
          details: detailsHtml(rows),
          button_text: buttonText || "Open in CoreForge",
          message: message || intro || "",
          link: absoluteLink(link),
          app_link: absoluteLink("/briefing"),
        },
      }),
    });
    if (!res.ok) {
      console.error("Email send failed:", res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error("Email send failed:", err);
    return false;
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Send several emails one after another (EmailJS allows ~1 request/second).
// Fire-and-forget from the UI: do not await this in a save handler.
export async function sendEmails(list) {
  if (!emailEnabled()) return;
  for (let i = 0; i < list.length; i++) {
    await sendEmail(list[i]);
    if (i < list.length - 1) await wait(1100);
  }
}
