// src/App.jsx
// Implemented through Phase 6 + V2 (chat, rules of engagement, improvements).
// Dec 2026: Leads (Business) — sales pipeline.

import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./components/AppLayout";
import ComingSoon from "./components/ComingSoon";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Briefing from "./pages/Briefing";
import Assistant from "./pages/Assistant";
import Projects from "./pages/Projects";
import Tasks from "./pages/Tasks";
import Kanban from "./pages/Kanban";
import Milestones from "./pages/Milestones";
import Team from "./pages/Team";
import Leads from "./pages/Leads";
import Clients from "./pages/Clients";
import Contracts from "./pages/Contracts";
import FinanceApp from "./finance/FinanceApp";
import Deployments from "./pages/Deployments";
import Meetings from "./pages/Meetings";
import Documentation from "./pages/Documentation";
import Decisions from "./pages/Decisions";
import Announcements from "./pages/Announcements";
import Calendar from "./pages/Calendar";
import Search from "./pages/Search";
import Notifications from "./pages/Notifications";
import Administration from "./pages/Administration";
import Accounts from "./pages/Accounts";
import Security from "./pages/Security";
import Settings from "./pages/Settings";
import Chat from "./pages/Chat";
import RulesOfEngagement from "./pages/RulesOfEngagement";
import Improvements from "./pages/Improvements";
import DocumentTemplates from "./pages/DocumentTemplates";
import Workload from "./pages/Workload";
import MonthlyReview from "./pages/MonthlyReview";
import Rates from "./pages/Rates";
import KnowledgeBase from "./pages/KnowledgeBase";
import UpdatedMinutes from "./pages/UpdatedMinutes";
import MinutesUpload from "./pages/MinutesUpload";
import { NAV_SECTIONS } from "./navigation";

const IMPLEMENTED = {
  "/dashboard": Dashboard,
  "/briefing": Briefing,
  "/assistant": Assistant,
  "/projects": Projects,
  "/tasks": Tasks,
  "/kanban": Kanban,
  "/milestones": Milestones,
  "/team": Team,
  "/leads": Leads,
  "/clients": Clients,
  "/contracts": Contracts,
  "/finance": FinanceApp,
  "/deployments": Deployments,
  "/meetings": Meetings,
  "/documentation": Documentation,
  "/decisions": Decisions,
  "/announcements": Announcements,
  "/administration": Administration,
  "/accounts": Accounts,
  "/security": Security,
  "/settings": Settings,
  "/chat": Chat,
  "/rules-of-engagement": RulesOfEngagement,
  "/improvements": Improvements,
  "/document-templates": DocumentTemplates,
  "/workload": Workload,
  "/review": MonthlyReview,
  "/rates": Rates,
  "/knowledge-base": KnowledgeBase,
  "/minutes": UpdatedMinutes,
};

const comingSoonRoutes = NAV_SECTIONS.flatMap((group) =>
  group.items.map((item) => item.to).filter((to) => !IMPLEMENTED[to])
);

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/briefing" replace />} />
        <Route path="/login" element={<Login />} />

        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/briefing" element={<ProtectedRoute><Briefing /></ProtectedRoute>} />
        <Route path="/assistant" element={<ProtectedRoute><Assistant /></ProtectedRoute>} />
        <Route path="/projects" element={<ProtectedRoute><Projects /></ProtectedRoute>} />
        <Route path="/tasks" element={<ProtectedRoute><Tasks /></ProtectedRoute>} />
        <Route path="/kanban" element={<ProtectedRoute><Kanban /></ProtectedRoute>} />
        <Route path="/milestones" element={<ProtectedRoute><Milestones /></ProtectedRoute>} />
        <Route path="/team" element={<ProtectedRoute><Team /></ProtectedRoute>} />
        <Route path="/leads" element={<ProtectedRoute><Leads /></ProtectedRoute>} />
        <Route path="/clients" element={<ProtectedRoute><Clients /></ProtectedRoute>} />
        <Route path="/contracts" element={<ProtectedRoute><Contracts /></ProtectedRoute>} />
        {/* Invoices & Payments now live in the Finance app */}
        <Route path="/invoices" element={<Navigate to="/finance/money/invoices" replace />} />
        <Route path="/payments" element={<Navigate to="/finance/money/payments" replace />} />
        <Route path="/finance/*" element={<ProtectedRoute><FinanceApp /></ProtectedRoute>} />
        <Route path="/deployments" element={<ProtectedRoute><Deployments /></ProtectedRoute>} />
        <Route path="/meetings" element={<ProtectedRoute><Meetings /></ProtectedRoute>} />
        <Route path="/documentation" element={<ProtectedRoute><Documentation /></ProtectedRoute>} />
        <Route path="/decisions" element={<ProtectedRoute><Decisions /></ProtectedRoute>} />
        <Route path="/announcements" element={<ProtectedRoute><Announcements /></ProtectedRoute>} />
        <Route path="/administration" element={<ProtectedRoute><Administration /></ProtectedRoute>} />
        <Route path="/accounts" element={<ProtectedRoute><Accounts /></ProtectedRoute>} />
        <Route path="/security" element={<ProtectedRoute><Security /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
        <Route path="/chat" element={<ProtectedRoute><Chat /></ProtectedRoute>} />
        <Route path="/rules-of-engagement" element={<ProtectedRoute><RulesOfEngagement /></ProtectedRoute>} />
        <Route path="/improvements" element={<ProtectedRoute><Improvements /></ProtectedRoute>} />
        <Route path="/document-templates" element={<ProtectedRoute><DocumentTemplates /></ProtectedRoute>} />
        <Route path="/workload" element={<ProtectedRoute><Workload /></ProtectedRoute>} />
        <Route path="/review" element={<ProtectedRoute><MonthlyReview /></ProtectedRoute>} />
        <Route path="/rates" element={<ProtectedRoute><Rates /></ProtectedRoute>} />
        <Route path="/knowledge-base" element={<ProtectedRoute><KnowledgeBase /></ProtectedRoute>} />
        <Route path="/minutes" element={<ProtectedRoute><UpdatedMinutes /></ProtectedRoute>} />
        <Route path="/minutes/:meetingId" element={<ProtectedRoute><UpdatedMinutes /></ProtectedRoute>} />
        <Route path="/minutes/:meetingId/upload" element={<ProtectedRoute><MinutesUpload /></ProtectedRoute>} />

        <Route path="/calendar" element={<ProtectedRoute><Calendar /></ProtectedRoute>} />
        <Route path="/search" element={<ProtectedRoute><Search /></ProtectedRoute>} />
        <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />

        {comingSoonRoutes.map((path) => (
          <Route
            key={path}
            path={path}
            element={
              <ProtectedRoute>
                <AppLayout>
                  <ComingSoon />
                </AppLayout>
              </ProtectedRoute>
            }
          />
        ))}

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
