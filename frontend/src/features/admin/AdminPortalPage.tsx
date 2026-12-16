import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate } from 'react-router-dom';
import { Activity, Building2, LifeBuoy, ShieldAlert, Users } from 'lucide-react';
import { apiClient } from '../../api/client';
import type { AdminOverviewResponse } from '../../types/api';
import { useAuth } from '../auth/authContext';
import { AdminOrganizationsTab } from './AdminOrganizationsTab';
import { AdminOverviewTab } from './AdminOverviewTab';
import { AdminTicketsTab } from './AdminTicketsTab';
import { AdminUsersTab } from './AdminUsersTab';

type AdminTab = 'overview' | 'tickets' | 'organizations' | 'users';

export function AdminPortalPage() {
  const { user, impersonation } = useAuth();
  const isAllowed = Boolean(user?.is_super_admin) && !impersonation?.active;

  const [tab, setTab] = useState<AdminTab>('overview');
  const [selectedOrgId, setSelectedOrgId] = useState<number | null>(null);
  const [userSearch, setUserSearch] = useState('');

  const { data: overview } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: async () => {
      const res = await apiClient.get<AdminOverviewResponse>('/admin/overview');
      return res.data;
    },
    enabled: isAllowed,
  });

  if (!isAllowed) {
    return <Navigate to="/dashboard" replace />;
  }

  const openTickets = overview?.metrics.open_tickets ?? 0;

  const handleOpenOrganization = (orgId: number) => {
    setSelectedOrgId(orgId);
    setTab('organizations');
  };

  const handleOpenUserEmail = (email: string) => {
    setUserSearch(email);
    setTab('users');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold text-white">
            <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
            Platform Super-Admin Cockpit
          </div>
          <h1 className="mt-2 text-xl font-bold tracking-tight text-ink sm:text-2xl">
            RemitWard Operations &amp; Support Desk
          </h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Monitor platform health, resolve support tickets, override plans/quotas, recover accounts, and inspect workspaces safely.
          </p>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        {(
          [
            { id: 'overview', label: 'Overview & Logs', icon: Activity },
            { id: 'tickets', label: 'Support Tickets', icon: LifeBuoy, count: openTickets },
            { id: 'organizations', label: 'Workspaces & Billing', icon: Building2 },
            { id: 'users', label: 'User Accounts', icon: Users },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-line bg-surface text-ink-muted hover:bg-slate-50 hover:text-ink'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
              {'count' in item && item.count > 0 ? (
                <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {tab === 'overview' ? (
        <AdminOverviewTab onJumpToTickets={() => setTab('tickets')} />
      ) : tab === 'tickets' ? (
        <AdminTicketsTab
          onOpenOrganization={handleOpenOrganization}
          onOpenUserEmail={handleOpenUserEmail}
        />
      ) : tab === 'organizations' ? (
        <AdminOrganizationsTab
          selectedOrgId={selectedOrgId}
          onSelectOrgId={setSelectedOrgId}
          availablePlans={overview?.available_plans ?? []}
        />
      ) : (
        <AdminUsersTab
          search={userSearch}
          onSearchChange={setUserSearch}
          onOpenOrganization={handleOpenOrganization}
        />
      )}
    </div>
  );
}