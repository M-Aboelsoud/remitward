import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './features/auth/AuthProvider';
import { GuestOnly, RequireAuth } from './features/auth/AuthGuard';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { AppShell } from './layouts/AppShell';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { OnboardingPage } from './features/onboarding/OnboardingPage';
import { TeamSettingsPage } from './features/team/TeamSettingsPage';
import { BillingPage } from './features/billing/BillingPage';
import { MilestonePlaceholderPage } from './features/common/MilestonePlaceholderPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route element={<GuestOnly />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>

            <Route element={<RequireAuth />}>
              <Route element={<AppShell />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/onboarding" element={<OnboardingPage />} />
                <Route path="/team" element={<TeamSettingsPage />} />
                <Route path="/billing" element={<BillingPage />} />
                <Route
                  path="/invoices"
                  element={
                    <MilestonePlaceholderPage
                      title="Invoices & Append-Only Payment Ledger"
                      milestone="Milestone 2 (PR #4 & PR #5)"
                      description="Deterministic DECIMAL(19,4) balance tracking, partial payments, ledger reversals, aging buckets, and atomic CSV imports."
                    />
                  }
                />
                <Route
                  path="/customers"
                  element={
                    <MilestonePlaceholderPage
                      title="Customer Directory & Collection Controls"
                      milestone="Milestone 2 (PR #4)"
                      description="Consolidated B2B debtor timelines, payment terms, communication logs, and instant collection pause switches."
                    />
                  }
                />
                <Route
                  path="/queue"
                  element={
                    <MilestonePlaceholderPage
                      title="AI Collections Approval Queue"
                      milestone="Milestone 3 (PR #6 & PR #7)"
                      description="Human-supervised Gemini drafting, suppression guardrails, 1-click Approve & Send, Already Paid reconciliation, and promise/dispute logging."
                    />
                  }
                />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;