// src/services/rateService.js
// Rates (admins + managers):
//   rateSheets   — one pricing sheet per project type (packages, add-ons, monthly,
//                  recommended package, additional costs, payment terms)
//   projectRates — the agreed rate for each client project
//   fixedCosts   — running costs such as domains, hosting and databases

import { collection, doc, getDocs, addDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";

const sheetsRef = collection(db, "rateSheets");
const projectRatesRef = collection(db, "projectRates");
const fixedCostsRef = collection(db, "fixedCosts");

const all = (ref) => getDocs(ref).then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() })));

export const SECTION_DEFAULTS = {
  packages: "Development Packages",
  services: "Additional Development Services",
  monthly: "Monthly Services",
  recommended: "Recommended CoreForge Package",
  extraCosts: "Additional Costs",
  paymentTerms: "Payment Terms",
};

export function emptySheet(title = "") {
  return {
    title,
    heading: title ? `${title} Pricing` : "",
    currency: "South African Rand (ZAR)",
    order: 50,
    sections: { ...SECTION_DEFAULTS },
    packages: [{ name: "", description: "", price: "" }],
    services: [{ name: "", price: "" }],
    monthly: [{ name: "", price: "" }],
    recommended: { name: "", price: "", priceNote: "Once-off development fee", includes: [], optionalName: "", optionalPrice: "", optionalNote: "" },
    extraCostsIntro: "The following are charged separately:",
    extraCosts: [],
    paymentTermsIntro: "Recommended payment structure:",
    paymentTerms: [],
  };
}

// The approved Static Website sheet, word for word.
export const STATIC_WEBSITE_SHEET = {
  title: "Static Website Development",
  heading: "Static Website Development Pricing",
  currency: "South African Rand (ZAR)",
  order: 1,
  sections: { ...SECTION_DEFAULTS, packages: "Website Development Packages" },
  packages: [
    { name: "Landing Page", description: "Single-page professional website", price: "R2,500 – R4,000" },
    { name: "Starter Website", description: "3–4 pages, ideal for small businesses", price: "R4,000 – R6,000" },
    { name: "Professional Website", description: "5–7 pages, custom design and branding", price: "R6,000 – R10,000" },
    { name: "Premium Website", description: "8–12 pages, advanced UI and animations", price: "R10,000 – R18,000" },
    { name: "Enterprise Website", description: "Bespoke design, extensive content and integrations", price: "R18,000 – R35,000+" },
  ],
  services: [
    { name: "Additional Page", price: "R500 – R900" },
    { name: "Custom Animations", price: "R800 – R2,000" },
    { name: "Copywriting", price: "R500 – R1,500" },
    { name: "Basic SEO Setup", price: "R750 – R1,500" },
    { name: "Additional Revisions", price: "R350 – R500/hour" },
  ],
  monthly: [
    { name: "Website Maintenance", price: "R500 – R1,200" },
    { name: "Hosting Management", price: "R150 – R350" },
  ],
  recommended: {
    name: "CoreForge Starter",
    price: "R5,999",
    priceNote: "Once-off development fee",
    includes: [
      "Up to 5 custom-designed pages.",
      "Responsive desktop, tablet and mobile layouts.",
      "Premium UI and custom branding.",
      "Contact form and WhatsApp integration.",
      "Basic SEO configuration.",
      "Website performance optimisation.",
      "Deployment and launch.",
      "Two revision rounds.",
    ],
    optionalName: "Optional Monthly Care Plan",
    optionalPrice: "R650/month",
    optionalNote: "Includes ongoing website maintenance and basic technical support.",
  },
  extraCostsIntro: "The following are charged separately:",
  extraCosts: [
    "Domain registration and renewal.",
    "Hosting costs.",
    "Ongoing maintenance.",
    "Additional functionality and feature requests.",
    "Content updates outside the agreed scope.",
  ],
  paymentTermsIntro: "Recommended payment structure:",
  paymentTerms: [
    "50% deposit before development begins.",
    "50% upon project completion, before final handover.",
    "Additional work outside the original agreement is quoted separately.",
  ],
};

// ---------- rate sheets ----------

export async function listRateSheets() {
  const list = await all(sheetsRef);
  return list.sort((a, b) => (a.order || 50) - (b.order || 50) || String(a.title).localeCompare(String(b.title)));
}

export async function seedStaticWebsiteSheet(actor) {
  await setDoc(doc(db, "rateSheets", "static-website"), { ...STATIC_WEBSITE_SHEET, updatedByName: actor?.name || "", createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
}

export async function saveRateSheet(sheet, actor) {
  const { id, ...data } = sheet;
  const clean = { ...data, title: String(data.title || "").trim(), updatedByName: actor?.name || "", updatedAt: serverTimestamp() };
  if (!clean.title) throw new Error("Give the project type a name.");
  if (id) {
    await updateDoc(doc(db, "rateSheets", id), clean);
    return id;
  }
  const ref = await addDoc(sheetsRef, { ...clean, createdAt: serverTimestamp() });
  return ref.id;
}

export async function deleteRateSheet(id) {
  await deleteDoc(doc(db, "rateSheets", id));
}

// ---------- client project rates ----------

export const RATE_TYPES = [["hourly", "Hourly"], ["fixed", "Fixed price"], ["retainer", "Monthly retainer"], ["milestone", "Per milestone"], ["daily", "Daily"]];

export const listProjectRates = () => all(projectRatesRef);

export async function saveProjectRate(r, actor) {
  const { id, ...data } = r;
  const clean = {
    client: String(data.client || "").trim(), project: String(data.project || "").trim(), rateType: data.rateType || "hourly",
    rate: Number(data.rate) || 0, sheetId: data.sheetId || "", startDate: data.startDate || "", status: data.status || "active",
    notes: String(data.notes || "").trim(), updatedByName: actor?.name || "", updatedAt: serverTimestamp(),
  };
  if (!clean.client || !clean.project) throw new Error("Add the client and the project.");
  if (id) await updateDoc(doc(db, "projectRates", id), clean);
  else await addDoc(projectRatesRef, { ...clean, createdAt: serverTimestamp() });
}

export const deleteProjectRate = (id) => deleteDoc(doc(db, "projectRates", id));

// ---------- fixed costs ----------

export const COST_TYPES = [["domain", "Domain"], ["hosting", "Hosting"], ["database", "Database"], ["email", "Email"], ["ssl", "SSL / security"], ["software", "Software / licence"], ["api", "API / service"], ["other", "Other"]];
export const COST_FREQ = [["monthly", "Monthly"], ["yearly", "Yearly"], ["once", "Once-off"]];

export const listFixedCosts = () => all(fixedCostsRef);

export async function saveFixedCost(c, actor) {
  const { id, ...data } = c;
  const clean = {
    item: String(data.item || "").trim(), type: data.type || "other", provider: String(data.provider || "").trim(),
    cost: Number(data.cost) || 0, frequency: data.frequency || "monthly", renewalDate: data.renewalDate || "",
    client: String(data.client || "").trim(), project: String(data.project || "").trim(),
    billedTo: data.billedTo || "client", markupPct: Number(data.markupPct) || 0, notes: String(data.notes || "").trim(),
    updatedByName: actor?.name || "", updatedAt: serverTimestamp(),
  };
  if (!clean.item) throw new Error("Name the cost (e.g. athena.co.za domain).");
  if (id) await updateDoc(doc(db, "fixedCosts", id), clean);
  else await addDoc(fixedCostsRef, { ...clean, createdAt: serverTimestamp() });
}

export const deleteFixedCost = (id) => deleteDoc(doc(db, "fixedCosts", id));
