import { BrowserRouter, Route, Routes } from 'react-router-dom';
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
import { CustomersPage } from './features/customers/CustomersPage';
import { InvoicesPage } from './features/invoices/InvoicesPage';
import { CsvImportPage } from './features/imports/CsvImportPage';
import { CollectionsQueuePage } from './features/collections/CollectionsQueuePage';
import { CollectionRulesPage } from './features/collections/CollectionRulesPage';
import { PromisesAndDisputesPage } from './features/collections/PromisesAndDisputesPage';
import { AuditLogPage } from './features/audit/AuditLogPage';
import { ReportsPage } from './features/reports/ReportsPage';
import { WorkspaceSettingsPage } from './features/settings/WorkspaceSettingsPage';
import { PublicLayout } from './layouts/PublicLayout';
import { LandingPage } from './features/public/LandingPage';
import { LegalPage } from './features/public/LegalPage';
import { PricingPage } from './features/public/PricingPage';
import { SecurityPage } from './features/public/SecurityPage';
import { ContactPage } from './features/public/ContactPage';
import { AcceptInvitePage } from './features/auth/AcceptInvitePage';
import { ForgotPasswordPage } from './features/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './features/auth/ResetPasswordPage';
import { VerifyEmailPage } from './features/auth/VerifyEmailPage';
import { ProfilePage } from './features/profile/ProfilePage';
import { SupportPage } from './features/support/SupportPage';
import { AdminPortalPage } from './features/admin/AdminPortalPage';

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
                <Route path="/invoices" element={<InvoicesPage />} />
                <Route path="/customers" element={<CustomersPage />} />
                <Route path="/imports" element={<CsvImportPage />} />
                <Route path="/queue" element={<CollectionsQueuePage />} />
                <Route path="/collections/rules" element={<CollectionRulesPage />} />
                <Route path="/collections/cases" element={<PromisesAndDisputesPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/audit-logs" element={<AuditLogPage />} />
                <Route path="/settings" element={<WorkspaceSettingsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/support" element={<SupportPage />} />
                <Route path="/admin" element={<AdminPortalPage />} />
              </Route>
            </Route>

            {/* Public Marketing & Trust Routes */}
          <Route element={<PublicLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/terms" element={<LegalPage variant="terms" />} />
          <Route path="/privacy" element={<LegalPage variant="privacy" />} />
          <Route path="/accept-invite" element={<AcceptInvitePage />} />
          <Route path="/refund-policy" element={<LegalPage variant="refund" />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          </Route>
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;