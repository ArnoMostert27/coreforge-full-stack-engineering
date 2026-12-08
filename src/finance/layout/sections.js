// src/finance/layout/sections.js
// The Finance sidebar sections, their tabs, and the line under each page title.

import { LayoutDashboard, Wallet, Repeat, HandCoins, Target, BarChart3, Settings } from "lucide-react";

export const SECTIONS = [
  { key: "dashboard", to: "/finance", label: "Dashboard", icon: LayoutDashboard, subtitle: "Real-time financial overview", tabs: [] },
  {
    key: "money", to: "/finance/money", label: "Money", icon: Wallet, subtitle: "Every rand in and out, permanently recorded",
    tabs: [["transactions", "Transactions"], ["accounts", "Accounts"], ["expenses", "Expenses"], ["invoices", "Invoices"], ["payments", "Payments"]],
  },
  {
    key: "recurring", to: "/finance/recurring", label: "Recurring", icon: Repeat, subtitle: "Subscriptions, retainers and income projects",
    tabs: [["subscriptions", "Subscriptions"], ["income", "Recurring Income"], ["projects", "Income Projects"]],
  },
  { key: "owed", to: "/finance/owed", label: "Owed", icon: HandCoins, subtitle: "Commissions and money owed back to the team", tabs: [["commissions", "Commissions"], ["reimbursements", "Reimbursements"]] },
  { key: "planning", to: "/finance/planning", label: "Planning", icon: Target, subtitle: "Budgets, what's due, and what we own", tabs: [["budgets", "Budgets"], ["upcoming", "Upcoming"], ["assets", "Assets & Warranties"]] },
  { key: "reports", to: "/finance/reports", label: "Reports", icon: BarChart3, subtitle: "Profit, the tax year, the split and exports", tabs: [["pnl", "Profit & Loss"], ["tax-year", "Tax Year"], ["split", "Profit Split"], ["export", "Export"]] },
  { key: "settings", to: "/finance/settings", label: "Settings", icon: Settings, subtitle: "How Finance is set up", tabs: [["general", "General"], ["categories", "Categories"], ["lock", "Month Lock"], ["audit", "Audit Trail"]] },
];
