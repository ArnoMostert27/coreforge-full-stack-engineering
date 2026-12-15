// src/content/standardAccounts.js
// The company's standard Accounts entries: platforms, logins and links.
//
// The Accounts page shows admins an "Add standard entries" button while any
// of these are missing (matched by platform name). One click adds them.
//
// No passwords live here on purpose: this file is in GitHub. Admins type
// passwords into each entry by hand, using Edit on the Accounts page.
//
// shareWith: first names of non-admin team members who may see the entry.
// They're matched to real accounts when the entries are added.

export const STANDARD_ACCOUNTS = [
  {
    platform: "CoreForge Internal",
    category: "dev",
    accountLabel: "Team logins",
    url: "https://coreforge-full-stack-engineering-sigma.vercel.app/",
    owner: "Admin Team",
    links: "Internal system | https://coreforge-full-stack-engineering-sigma.vercel.app/",
    notes:
      "Each person signs in with their own email and password.\n" +
      "Admins: arnomostert27@gmail.com, ruanadmin@gmail.com",
    shareWith: ["Christo", "Stephen"],
  },
  {
    platform: "GitHub",
    category: "dev",
    accountLabel: "Company organisation",
    url: "https://github.com/coreforge-full-stack-engineering",
    username: "coreforge-full-stack-engineering",
    owner: "Admin Team",
    links: "Organisation | https://github.com/coreforge-full-stack-engineering",
    notes: "Password: add by hand with Edit.",
    shareWith: [],
  },
  {
    platform: "Google (Gmail)",
    category: "email",
    accountLabel: "Company email",
    url: "https://mail.google.com",
    email: "coreforge.engineering@gmail.com",
    owner: "Admin Team",
    notes: "Connected to EmailJS for CoreForge notifications.\nPassword: add by hand with Edit.",
    shareWith: [],
  },
  {
    platform: "Portfolio",
    category: "hosting",
    accountLabel: "Company portfolio (Netlify)",
    url: "https://coreforge-portfolio.netlify.app/",
    owner: "Admin Team",
    links: "Portfolio | https://coreforge-portfolio.netlify.app/",
    shareWith: ["Christo", "Stephen"],
  },
  {
    platform: "LinkedIn",
    category: "social",
    accountLabel: "Company page",
    url: "https://www.linkedin.com/company/core-forge/",
    owner: "Admin Team",
    links: "Company page | https://www.linkedin.com/company/core-forge/",
    shareWith: ["Christo", "Stephen"],
  },
  {
    platform: "Canva",
    category: "tooling",
    accountLabel: "Brand team",
    url: "https://www.canva.com",
    owner: "Admin Team",
    links: "Team invite | https://www.canva.com/brand/join?token=v1NxDNgK0pvmwPacqoyaBA&referrer=team-invite",
    notes: "Invite link: share only with team members.",
    shareWith: ["Christo"],
  },
];
