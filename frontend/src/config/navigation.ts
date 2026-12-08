import {
  CreditCard,
  FileText,
  Inbox,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Users,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import type { Permission } from '../types/api';

export interface NavigationItem {
  label: string;
  to: string;
  icon: LucideIcon;
  permission: Permission;
  badge?: string;
}

export interface NavigationDivision {
  id: string;
  label: string;
  items: NavigationItem[];
}

/**
 * Division-grouped navigation registry.
 * Future divisions (Payables, Sales, Treasury) can be appended here cleanly
 * with permission and entitlement gates without altering the AppShell layout.
 */
export const NAVIGATION_DIVISIONS: NavigationDivision[] = [
  {
    id: 'receivables',
    label: 'Accounts Receivable',
    items: [
      { label: 'Command Center', to: '/dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
      { label: 'Approval Queue', to: '/queue', icon: Inbox, permission: 'collections.approve', badge: 'M3' },
      { label: 'Invoices & Ledger', to: '/invoices', icon: FileText, permission: 'invoices.view' },
      { label: 'Import CSV', to: '/imports', icon: Upload, permission: 'invoices.import' },
      { label: 'Customers', to: '/customers', icon: Users, permission: 'customers.view' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { label: 'Team & RBAC', to: '/team', icon: ShieldCheck, permission: 'team.manage' },
      { label: 'Billing & Plans', to: '/billing', icon: CreditCard, permission: 'dashboard.view' },
      { label: 'Workspace Setup', to: '/onboarding', icon: Settings, permission: 'org.settings.write' },
    ],
  },
];