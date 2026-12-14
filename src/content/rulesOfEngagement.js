// src/content/rulesOfEngagement.js
// Content for the static Rules & Engagement page.
// Source: Core_Forge_Rules_and_Engagement.pdf, page 1 (rules 01-05) + guiding principle.
// Rule 06 (signed meeting minutes) added Dec 2026.
// Rules 07-16 added 14 Dec 2026 (new part-time staff). They carry isNew: true,
// which shows a "NEW" badge on the page. Remove isNew once everyone has read them.
//
// This is the ONLY file to edit when the guidelines change.
// Set pending: true to show a "draft" banner while a revision is in progress.

export const RULES_OF_ENGAGEMENT = {
  pending: false,
  title: "Rules & Engagement Guidelines",
  subtitle: "Internal company standards and working practices",
  version: "",
  effectiveDate: "",
  approvedBy: "",
  intro: "",
  sections: [
    {
      heading: "Professional company documentation",
      intro:
        "All memos, business proposals, company documents and formal communications must meet the Core Forge standard. They should include the company logo where appropriate and be presented in a clear, consistent and professional format.",
    },
    {
      heading: "Continuous improvement",
      intro:
        "At least once a month, during one of our weekly meetings, we will discuss and propose a new idea or innovation aimed at improving a company process, service or way of working.",
    },
    {
      heading: "Daily use of the internal system",
      intro:
        "The internal system must be used daily to record relevant company activity. This includes, for example, client meetings, new leads, project updates, tasks, decisions and other important business information.",
    },
    {
      heading: "Clear communication",
      intro:
        "Communication must be clear, respectful and timely. Team members should share relevant updates, raise questions or concerns early, and make sure that responsibilities and expectations are understood.",
    },
    {
      heading: "Structured and focused project work",
      intro:
        "Work should be organised into clear projects, priorities and delegated tasks. For example, when the team is working on marketing, the focus should remain on marketing activities. When the focus shifts to lead generation, the team should concentrate on lead-related work. Responsibilities and task ownership should be clearly assigned.",
    },
    {
      heading: "Signed meeting minutes",
      intro:
        "All meeting minutes, whether a Word document or a PDF, must be signed by the person who wrote them. They must also be signed by a second person who has read through them and approves them.",
    },
    {
      heading: "Signed agreement before work starts",
      intro:
        "No client work begins until a signed agreement or accepted proposal is saved in Contracts. Prices and payment terms are set by Arno.",
      isNew: true,
    },
    {
      heading: "Scope changes in writing",
      intro:
        "Any request outside the agreed scope is written down, priced by Arno and approved by a director before work starts.",
      isNew: true,
    },
    {
      heading: "One lead per client",
      intro:
        "Each client has a named lead in CoreForge. The lead manages the relationship and day-to-day contact. Only a director commits to prices, dates or scope. Any conversation about money goes to Arno.",
      isNew: true,
    },
    {
      heading: "Credentials only in the Accounts vault",
      intro:
        "Passwords, API keys and client logins are kept only in the CoreForge Accounts vault. They are never shared in chat, email, documents or screenshots.",
      isNew: true,
    },
    {
      heading: "Access is removed promptly",
      intro:
        "When someone leaves a project or the company, their access to CoreForge, client systems, repositories and shared accounts is removed within one working day.",
      isNew: true,
    },
    {
      heading: "Two-factor authentication everywhere",
      intro:
        "Two-factor sign-in is switched on for company email, GitHub, Firebase, Vercel and client systems wherever possible.",
      isNew: true,
    },
    {
      heading: "Confidentiality",
      intro:
        "Client information, pricing and internal plans are not shared outside the company without director approval. Company finances are visible to admins only. Portfolio posts of client work need the client's permission.",
      isNew: true,
    },
    {
      heading: "Second check before release",
      intro:
        "All code is reviewed by a second person before it is released. Client documents are read by a second person before they are sent.",
      isNew: true,
    },
    {
      heading: "Code lives in the company GitHub",
      intro:
        "All code is stored in the company GitHub and committed at least daily while work is active. Client files live in agreed company storage, never only on a personal laptop.",
      isNew: true,
    },
    {
      heading: "Tasks always have an owner and a date",
      intro:
        "Every task in CoreForge has one assignee and a due date. Tasks without an owner are assigned at the next team meeting.",
      isNew: true,
    },
  ],
  guidingPrinciple:
    "The internal system should become the central place for recording company activity, coordinating work and keeping the team informed.",
  tagline: "Core Forge | We build. You grow.",
};
