// src/content/rulesOfEngagement.js
// Content for the static Rules of Engagement page.
//
// This is the ONLY file to edit when the code of conduct changes.
// While `pending` is true the page shows a "draft — awaiting content" banner.
// Once the PDF content is pasted in, set pending: false.
//
// Shape of each section:
//   { heading: "1. Communication", intro: "optional paragraph",
//     points: ["Rule one.", "Rule two."] }

export const RULES_OF_ENGAGEMENT = {
  pending: true,
  title: "Rules of Engagement",
  subtitle: "How we work together at CoreForge",
  version: "Draft",
  effectiveDate: "",
  approvedBy: "",
  intro:
    "This page sets out the standards every CoreForge team member agrees to work by. The full content will be added from the official Rules of Engagement document.",
  sections: [
    {
      heading: "Content pending",
      intro: "The official Rules of Engagement document has not been added yet.",
      points: [
        "Replace this section with the sections from the PDF.",
        "Add one object per section in src/content/rulesOfEngagement.js.",
        "Set pending to false when the content is final.",
      ],
    },
  ],
  acknowledgement:
    "By using CoreForge, every team member confirms they have read and agree to follow these Rules of Engagement.",
};
