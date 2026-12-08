// src/finance/layout/sections.js
// The Finance sidebar sections and their tabs.

import { LayoutDashboard, Wallet, Repeat, HandCoins, Target, BarChart3, Settings } from "lucide-react";

export const SECTIONS = [
  { key: "dashboard", to: "/finance", label: "Dashboard", icon: LayoutDashboard, tabs: [] },
  {
    key: "money", to: "/finance/money", label: "Money", icon: Wallet,
    tabs: [["transactions", "Transactions"], ["accounts", "Accounts"], ["expenses", "Expenses"], ["invoices", "Invoices"], ["payments", "Payments"]],
  },
  {
    key: "recurring", to: "/finance/recurring", label: "Recurring", icon: Repeat,
    tabs: [["subscriptions", "Subscriptions"], ["income", "Recurring Income"], ["projects", "Income Projects"]],
  },
  { key: "owed", to: "/finance/owed", label: "Owed", icon: HandCoins, tabs: [["commissions", "Commissions"], ["reimbursements", "Reimbursements"]] },
  { key: "planning", to: "/finance/planning", label: "Planning", icon: Target, tabs: [["budgets", "Budgets"], ["upcoming", "Upcoming"], ["assets", "Assets & Warranties"]] },
  { key: "reports", to: "/finance/reports", label: "Reports", icon: BarChart3, tabs: [["pnl", "Profit & Loss"], ["tax-year", "Tax Year"], ["split", "Profit Split"], ["export", "Export"]] },
  { key: "settings", to: "/finance/settings", label: "Settings", icon: Settings, tabs: [["general", "General"], ["categories", "Categories"], ["lock", "Month Lock"], ["audit", "Audit Trail"]] },
];
