import { useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Building2, LifeBuoy, LogOut, Menu, ShieldAlert, X } from 'lucide-react';
import { NAVIGATION_DIVISIONS } from '../config/navigation';
import { useAuth } from '../features/auth/authContext';
import { SampleDataBanner } from '../components/finance/SampleDataBanner';
import { EmailVerificationBanner } from '../components/common/EmailVerificationBanner';
import { NoWorkspaceRecovery } from '../components/common/NoWorkspaceRecovery';
import { SupportImpersonationBanner } from '../components/common/SupportImpersonationBanner';

const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner',
  admin: 'Admin',
  finance: 'Finance',
  read_only: 'Read-Only',
};

export function AppShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { user, organizations, activeOrganization, impersonation, switchOrganization, logout, isBootstrapping } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-surface">
      {/* Brand header */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-600 text-sm font-bold text-white shadow-xs">
            RW
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-tight text-ink">RemitWard</div>
            <div className="text-[11px] font-medium text-ink-muted">Financial Operations</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="flex h-10 w-10 items-center justify-center rounded-md text-ink-muted hover:bg-slate-100 hover:text-ink lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Organization Switcher */}
      <div className="border-b border-line p-3">
        <label htmlFor="org-switcher" className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          Active Entity
        </label>
        <div className="relative">
          <Building2 className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <select
            id="org-switcher"
            value={activeOrganization?.id ?? ''}
            onChange={(e) => switchOrganization(Number(e.target.value))}
            className="w-full appearance-none rounded-md border border-line bg-canvas py-2 pl-8 pr-3 text-sm font-medium text-ink focus:border-brand-600 focus:bg-surface focus:outline-none"
          >
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Division-grouped Navigation */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        {NAVIGATION_DIVISIONS.map((division) => {
          const visibleItems = division.items.filter((item) =>
            activeOrganization?.permissions.includes(item.permission)
          );

          if (visibleItems.length === 0) {
            return null;
          }

          return (
            <div key={division.id}>
              <div className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                {division.label}
              </div>
              <ul className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) =>
                          [
                            'flex min-h-10 items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                            isActive
                              ? 'bg-brand-50 text-brand-700'
                              : 'text-ink-muted hover:bg-slate-100 hover:text-ink',
                          ].join(' ')
                        }
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span>{item.label}</span>
                        </span>
                        {item.badge ? (
                          <span className="rounded border border-line bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted">
                            {item.badge}
                          </span>
                        ) : null}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        <div>
        <div className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          Support
        </div>
        <ul className="space-y-1">
          <li>
            <NavLink
              to="/support"
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                [
                  'flex min-h-10 items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-ink-muted hover:bg-slate-100 hover:text-ink',
                ].join(' ')
              }
            >
              <LifeBuoy className="h-4 w-4 shrink-0" />
              <span>Help &amp; Support</span>
            </NavLink>
          </li>
          {user?.is_super_admin && !impersonation?.active ? (
            <li>
              <NavLink
                to="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  [
                    'flex min-h-10 items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-semibold transition-colors',
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-800 hover:bg-slate-100',
                  ].join(' ')
                }
              >
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-500" />
                <span>Super-Admin</span>
              </NavLink>
            </li>
          ) : null}
        </ul>
      </div>
      </nav>

      {/* Account Footer */}
      <div className="border-t border-line p-3">
        <div className="flex items-center justify-between gap-2 rounded-md bg-canvas px-3 py-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-ink">{user?.name}</div>
            <div className="truncate text-xs text-ink-muted">{user?.email}</div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                navigate('/profile');
                setMobileMenuOpen(false);
              }}
              className="rounded-md px-2 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50"
              title="My Profile"
            >
              My Profile
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-slate-200/70 hover:text-ink"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas">
      {/* Desktop Fixed Rail */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 lg:border-r lg:border-line print:hidden">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] border-r border-line shadow-xl">
            {renderSidebarContent()}
          </div>
        </div>
      ) : null}

      {/* Main Content Wrapper */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        <SupportImpersonationBanner/>
        {/* Sticky Utility Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur-xs sm:px-6 lg:px-8 print:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line text-ink hover:bg-slate-50 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">
                {activeOrganization?.name ?? 'Workspace'}
              </p>
              <p className="hidden text-xs text-ink-muted sm:block">
                Receivables &amp; Financial Operations Console
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeOrganization ? (
              <span className="inline-flex items-center rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-ink">
                {ROLE_LABELS[activeOrganization.role] ?? activeOrganization.role}
              </span>
            ) : null}
          </div>
        </header>

        <EmailVerificationBanner />

        <SampleDataBanner />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:p-0">
          {!isBootstrapping &&
          activeOrganization === null &&
          !['/profile', '/support', '/admin'].includes(location.pathname) ? (
          <NoWorkspaceRecovery />
        ) : (
          <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}