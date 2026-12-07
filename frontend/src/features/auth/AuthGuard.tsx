import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './authContext';

function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-5 py-3.5 shadow-xs">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
        <span className="text-sm font-medium text-ink-muted">Loading workspace…</span>
      </div>
    </div>
  );
}

export function RequireAuth() {
  const { isAuthenticated, isBootstrapping } = useAuth();
  const location = useLocation();

  if (isBootstrapping) {
    return <FullPageLoader />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}

export function GuestOnly() {
  const { isAuthenticated, isBootstrapping, activeOrganization } = useAuth();

  if (isBootstrapping) {
    return <FullPageLoader />;
  }

  if (isAuthenticated) {
    const needsOnboarding =
      activeOrganization?.onboarding_step &&
      activeOrganization.onboarding_step !== 'completed' &&
      activeOrganization.permissions.includes('org.settings.write');

    return <Navigate to={needsOnboarding ? '/onboarding' : '/dashboard'} replace />;
  }

  return <Outlet />;
}