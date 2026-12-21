// src/navigation.js
// CoreForge navigation. V1 structure plus the V2 additions:
// Chat (Core), Improvements & Innovation (Business), Rules of Engagement (Knowledge).
// Dec 2026: Knowledge Base (Knowledge) — company manuals, admin-approved.
// Dec 2026: Updated Minutes (Knowledge) — official minutes per meeting.
// Dec 2026: Leads (Business) — sales pipeline, before Clients.

import {
  LayoutDashboard,
  Users,
  FolderKanban,
  ListChecks,
  Columns3,
  Flag,
  Building2,
  FileText,
  Landmark,
  GitBranch,
  Rocket,
  BookOpen,
  CalendarClock,
  Network,
  Shield,
  Settings,
  Megaphone,
  Sparkles,
  Bot,
  KeyRound,
  MessagesSquare,
  Lightbulb,
  ScrollText,
  FileStack,
  Gauge,
  CalendarCheck,
  BadgeDollarSign,
  BookMarked,
  FileCheck2,
  Target,
} from "lucide-react";

export const NAV_SECTIONS = [
  {
    section: "Core",
    items: [
      { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, ready: true },
      { to: "/team", label: "Team", icon: Users, ready: true },
      { to: "/chat", label: "Chat", icon: MessagesSquare, ready: true },
    ],
  },
  {
    section: "Work",
    items: [
      { to: "/projects", label: "Projects", icon: FolderKanban, ready: true },
      { to: "/tasks", label: "Tasks", icon: ListChecks, ready: true },
      { to: "/kanban", label: "Kanban", icon: Columns3, ready: true },
      { to: "/milestones", label: "Milestones", icon: Flag, ready: true },
      { to: "/workload", label: "Team Workload", icon: Gauge, ready: true },
    ],
  },
  {
    section: "Business",
    items: [
      { to: "/leads", label: "Leads", icon: Target, ready: true },
      { to: "/clients", label: "Clients", icon: Building2, ready: true },
      { to: "/contracts", label: "Contracts", icon: FileText, ready: true },
      { to: "/finance", label: "Finance", icon: Landmark, ready: true },
      { to: "/rates", label: "Rates", icon: BadgeDollarSign, ready: true },
      { to: "/review", label: "Monthly Review", icon: CalendarCheck, ready: true },
      { to: "/improvements", label: "Improvements & Innovation", icon: Lightbulb, ready: true },
    ],
  },
  {
    section: "Engineering",
    items: [
      { to: "/github", label: "GitHub", icon: GitBranch, ready: false },
      { to: "/deployments", label: "Deployments", icon: Rocket, ready: true },
    ],
  },
  {
    section: "Knowledge",
    items: [
      { to: "/knowledge-base", label: "Knowledge Base", icon: BookMarked, ready: true },
      { to: "/documentation", label: "Documentation", icon: BookOpen, ready: true },
      { to: "/meetings", label: "Meetings", icon: CalendarClock, ready: true },
      { to: "/minutes", label: "Updated Minutes", icon: FileCheck2, ready: true },
      { to: "/decisions", label: "Decisions", icon: Network, ready: true },
      { to: "/rules-of-engagement", label: "Rules & Engagement", icon: ScrollText, ready: true },
      { to: "/document-templates", label: "Document Templates", icon: FileStack, ready: true },
    ],
  },
  {
    section: "System",
    items: [
      { to: "/administration", label: "Administration", icon: Settings, ready: true },
      { to: "/accounts", label: "Accounts", icon: KeyRound, ready: true },
      { to: "/security", label: "Security", icon: Shield, ready: true },
      { to: "/settings", label: "Settings", icon: Settings, ready: true },
      { to: "/announcements", label: "Announcements", icon: Megaphone, ready: true },
    ],
  },
  {
    section: "Intelligence",
    items: [
      { to: "/briefing", label: "Daily Briefing", icon: Sparkles, ready: true },
      { to: "/assistant", label: "Business Assistant", icon: Bot, ready: true },
    ],
  },
];
