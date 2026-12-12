// src/finance/FinanceApp.jsx
// CoreForge Finance — its own app inside the CoreForge project, at /finance.
// Same login and database as CoreForge, admins only.

import { Routes, Route, Navigate, Link } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { FinanceProvider } from "./context/FinanceContext";
import FinanceLayout from "./layout/FinanceLayout";
import Dashboard from "./pages/Dashboard";
import Transactions from "./pages/Transactions";
import Accounts from "./pages/Accounts";
import Expenses from "./pages/Expenses";
import Recurring from "./pages/Recurring";
import IncomeProjects from "./pages/IncomeProjects";
import { Commissions, Reimbursements } from "./pages/Owed";
import { Budgets, Upcoming } from "./pages/Planning";
import Assets from "./pages/Assets";
import { ProfitLoss, TaxYear, ProfitSplit, Export } from "./pages/Reports";
import { General, Categories, MonthLock, AuditTrail } from "./pages/Settings";
import Invoices from "../pages/Invoices";
import Payments from "../pages/Payments";
import "./styles/finance.css";

// Invoices and Payments moved here from CoreForge. Same pages, Finance shell.
const InvoicesShell = ({ children }) => <FinanceLayout section="money" tab="invoices" title="Invoices">{children}</FinanceLayout>;
const PaymentsShell = ({ children }) => <FinanceLayout section="money" tab="payments" title="Payments">{children}</FinanceLayout>;

function AdminsOnly() {
  return (
    <div className="fin-denied">
      <ShieldAlert size={34} strokeWidth={1.6} />
      <h1>Finance is for admins only</h1>
      <p>Ask an admin if you need a figure from Finance.</p>
      <Link className="fin-btn primary" to="/briefing">Back to CoreForge</Link>
    </div>
  );
}

function FinanceApp() {
  const { profile } = useAuth();
  // Admins only. A missing profile is NOT an admin.
  if (!profile || profile.role !== "admin") return <AdminsOnly />;

  return (
    <FinanceProvider>
      <Routes>
        <Route index element={<Dashboard />} />

        <Route path="money" element={<Navigate to="transactions" replace />} />
        <Route path="money/transactions" element={<Transactions />} />
        <Route path="money/accounts" element={<Accounts />} />
        <Route path="money/expenses" element={<Expenses />} />
        <Route path="money/invoices" element={<Invoices Layout={InvoicesShell} />} />
        <Route path="money/payments" element={<Payments Layout={PaymentsShell} />} />

        <Route path="recurring" element={<Navigate to="subscriptions" replace />} />
        <Route path="recurring/subscriptions" element={<Recurring kind="subscriptions" key="subs" />} />
        <Route path="recurring/income" element={<Recurring kind="income" key="income" />} />
        <Route path="recurring/projects" element={<IncomeProjects />} />

        <Route path="owed" element={<Navigate to="commissions" replace />} />
        <Route path="owed/commissions" element={<Commissions />} />
        <Route path="owed/reimbursements" element={<Reimbursements />} />

        <Route path="planning" element={<Navigate to="budgets" replace />} />
        <Route path="planning/budgets" element={<Budgets />} />
        <Route path="planning/upcoming" element={<Upcoming />} />
        <Route path="planning/assets" element={<Assets />} />

        <Route path="reports" element={<Navigate to="pnl" replace />} />
        <Route path="reports/pnl" element={<ProfitLoss />} />
        <Route path="reports/tax-year" element={<TaxYear />} />
        <Route path="reports/split" element={<ProfitSplit />} />
        <Route path="reports/export" element={<Export />} />

        <Route path="settings" element={<Navigate to="general" replace />} />
        <Route path="settings/general" element={<General />} />
        <Route path="settings/categories" element={<Categories />} />
        <Route path="settings/lock" element={<MonthLock />} />
        <Route path="settings/audit" element={<AuditTrail />} />

        <Route path="*" element={<Navigate to="/finance" replace />} />
      </Routes>
    </FinanceProvider>
  );
}

export default FinanceApp;
