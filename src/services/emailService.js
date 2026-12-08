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
// The EmailJS template must use: {{to_email}} {{to_name}} {{subject}} {{message}} {{link}}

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

// Send one email. Resolves true/false; never throws.
export async function sendEmail({ toEmail, toName, subject, message, link }) {
  if (!emailEnabled() || !toEmail) return false;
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
          to_name: toName || toEmail.split("@")[0],
          subject: subject || "CoreForge notification",
          message: message || "",
          link: absoluteLink(link),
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
