import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { ArrowRight, Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../features/auth/authContext';

const NAV_LINKS = [
  { label: 'How It Works', to: '/#workflow' },
  { label: 'Pricing', to: '/pricing' },
  { label: 'Security & Governance', to: '/security' },
  { label: 'Contact', to: '/contact' },
];

export function PublicLayout() {
  const { user } = useAuth();
  const isSignedIn = Boolean(user);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      {/* Top Public Navbar */}
      <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold tracking-tight text-white shadow-2xs">
              RW
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-ink">RemitWard</span>
              <span className="ml-2 hidden rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-700 sm:inline-block">
                B2B AR
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-7 md:flex">
            {NAV_LINKS.map((item) =>
              item.to.startsWith('/#') ? (
                <a
                  key={item.label}
                  href={item.to}
                  className="text-sm font-medium text-ink-muted transition-colors hover:text-ink"
                >
                  {item.label}
                </a>
              ) : (
                <NavLink
                  key={item.label}
                  to={item.to}
                  className={({ isActive }) =>
                    `text-sm font-medium transition-colors ${
                      isActive ? 'text-brand-700' : 'text-ink-muted hover:text-ink'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              )
            )}
          </nav>

          {/* Desktop CTAs */}
          <div className="hidden items-center gap-3 md:flex">
            {isSignedIn ? (
              <Link
                to="/dashboard"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
              >
                Open Command Center
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex min-h-10 items-center rounded-md px-3 py-2 text-xs font-semibold text-ink-muted hover:text-ink"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  Start Free Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </div>

          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-line text-ink md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Dropdown */}
        {mobileMenuOpen ? (
          <div className="space-y-3 border-t border-line bg-surface px-4 py-4 md:hidden">
            <div className="flex flex-col space-y-2">
              <a
                href="/#workflow"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-2 py-1.5 text-sm font-medium text-ink hover:bg-canvas"
              >
                How It Works
              </a>
              <Link
                to="/pricing"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-2 py-1.5 text-sm font-medium text-ink hover:bg-canvas"
              >
                Pricing
              </Link>
              <Link
                to="/security"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-2 py-1.5 text-sm font-medium text-ink hover:bg-canvas"
              >
                Security &amp; Governance
              </Link>
              <Link
                to="/contact"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md px-2 py-1.5 text-sm font-medium text-ink hover:bg-canvas"
              >
                Contact
              </Link>
            </div>
            <div className="flex flex-col gap-2 border-t border-line pt-3">
              {isSignedIn ? (
                <Link
                  to="/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Open Command Center
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-10 items-center justify-center rounded-md bg-brand-600 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Start Free Workspace
                  </Link>
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-10 items-center justify-center rounded-md border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink"
                  >
                    Sign In
                  </Link>
                </>
              )}
            </div>
          </div>
        ) : null}
      </header>

      {/* Page Body */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Public Footer */}
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
            <div className="space-y-3 md:col-span-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">
                  RW
                </div>
                <span className="text-base font-bold text-ink">RemitWard</span>
              </div>
              <p className="max-w-sm text-xs leading-relaxed text-ink-muted">
                Accounts receivable automation with deterministic decimal accounting, hard suppression guardrails, and human-approved AI follow-ups for B2B teams.
              </p>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <ShieldCheck className="h-4 w-4" />
                Zero unapproved emails · Append-only ledger
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">Platform</h3>
              <ul className="mt-3 space-y-2 text-xs text-ink-muted">
                <li>
                  <a href="/#workflow" className="hover:text-ink">
                    How It Works
                  </a>
                </li>
                <li>
                  <Link to="/pricing" className="hover:text-ink">
                    Plans &amp; Pricing
                  </Link>
                </li>
                <li>
                  <Link to="/security" className="hover:text-ink">
                    Security &amp; Auditability
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">Account &amp; Legal</h3>
              <ul className="mt-3 space-y-2 text-xs text-ink-muted">
                <li>
                  <Link to="/refund-policy" className="hover:text-ink">
                    Refund Policy
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-ink">
                    Create Workspace
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-ink">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-ink">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link to="/privacy" className="hover:text-ink">
                    Privacy Policy
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 flex flex-col justify-between gap-2 border-t border-line pt-6 text-xs text-ink-muted sm:flex-row">
            <span>© {new Date().getFullYear()} RemitWard. All rights reserved.</span>
            <span>Built for disciplined B2B cash collection.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}