// src/content/rulesOfEngagement.js
// Content for the static Rules & Engagement page.
// Source: Core_Forge_Rules_and_Engagement.pdf, page 1 (rules 01-05) + guiding principle.
// Rule 06 (signed meeting minutes) added Dec 2026.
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
  ],
  guidingPrinciple:
    "The internal system should become the central place for recording company activity, coordinating work and keeping the team informed.",
  tagline: "Core Forge | We build. You grow.",
};
