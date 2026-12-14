// src/content/rulesOfEngagement.js
// Content for the static Rules & Engagement page.
// Source: Core_Forge_Rules_and_Engagement.pdf, page 1 (rules 01-05) + guiding principle.
// Rule 06 (signed meeting minutes) added Dec 2026.
// Rules 07-18 added 14 Dec 2026 (new part-time staff). They carry isNew: true,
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
        "No client work shall commence until a signed agreement or an accepted proposal has been saved in Contracts. All prices and payment terms are set by CFO Arno Mostert.",
      isNew: true,
    },
    {
      heading: "Scope changes in writing",
      intro:
        "Any request outside the agreed scope shall be documented in writing, priced by CFO Arno Mostert and approved by the Directors (CFO Arno Mostert and CTO Ruan van Niekerk) before any work commences.",
      isNew: true,
    },
    {
      heading: "One lead per client",
      intro:
        "Each client shall be assigned a named client lead in CoreForge. The client lead manages the relationship and day-to-day communication with the client. Only the Directors may commit to prices, timelines or scope. All matters relating to pricing, invoicing or payment shall be referred to CFO Arno Mostert.",
      isNew: true,
    },
    {
      heading: "Credentials only in the Accounts vault",
      intro:
        "All passwords, API keys and client login details shall be stored exclusively in the CoreForge Accounts vault. Credentials shall never be shared via chat, email, documents or screenshots. Access to individual entries is granted by the Directors.",
      isNew: true,
    },
    {
      heading: "Prompt removal of access",
      intro:
        "When a team member leaves a project or the company, their access to CoreForge, client systems, code repositories and shared accounts shall be revoked within one working day. The Directors are responsible for ensuring that access is removed.",
      isNew: true,
    },
    {
      heading: "Two-factor authentication",
      intro:
        "Two-factor authentication shall be enabled on all company email, GitHub, Firebase and Vercel accounts, and on client systems wherever the client's platform permits it.",
      isNew: true,
    },
    {
      heading: "Confidentiality",
      intro:
        "Client information, pricing and internal company plans shall not be disclosed outside the company without the written approval of the Directors. Company financial information is restricted to administrators. Client work may only be published in the company portfolio with the client's written permission.",
      isNew: true,
    },
    {
      heading: "Second review before release",
      intro:
        "All code shall be reviewed by a second team member before it is released. All client-facing documents shall be reviewed by a second team member before they are sent.",
      isNew: true,
    },
    {
      heading: "Code stored in the company GitHub",
      intro:
        "All source code shall be stored in the company GitHub organisation and committed at least daily while work is in progress. Client files shall be stored in approved company storage and shall never be kept solely on a personal device.",
      isNew: true,
    },
    {
      heading: "Task ownership and due dates",
      intro:
        "Every task in CoreForge shall have one assigned owner and a due date. Any unassigned task shall be allocated at the next team meeting.",
      isNew: true,
    },
    {
      heading: "Knowledge Base articles are mandatory",
      intro:
        "All employees shall follow the approved Knowledge Base articles at all times when performing company work. AI assistants such as ChatGPT, Gemini or Claude shall not be used as a substitute for an approved article or manual. Where no article exists for the task at hand, the employee shall contact a Director (CFO Arno Mostert or CTO Ruan van Niekerk) by phone or email for guidance, and the Directors will assist in creating the required article.",
      isNew: true,
    },
    {
      heading: "Approved AI platforms only",
      intro:
        "Employees may only use AI platforms that have been approved by the Directors (CFO Arno Mostert and CTO Ruan van Niekerk). No other AI tool shall be used for company or client work, and no company or client information shall be entered into an unapproved AI platform. The current list of approved AI platforms is published in the Knowledge Base.",
      isNew: true,
    },
  ],
  guidingPrinciple:
    "The internal system should become the central place for recording company activity, coordinating work and keeping the team informed.",
  tagline: "Core Forge | We build. You grow.",
};
