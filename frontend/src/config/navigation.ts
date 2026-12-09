import {
  CalendarClock,
  CreditCard,
  FileText,
  Inbox,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  Users,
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
      { label: 'Approval Queue', to: '/queue', icon: Inbox, permission: 'invoices.view' },
      { label: 'Invoices & Ledger', to: '/invoices', icon: FileText, permission: 'invoices.view' },
      { label: 'Import CSV', to: '/imports', icon: Upload, permission: 'invoices.import' },
      { label: 'Promises & Disputes', to: '/collections/cases', icon: CalendarClock, permission: 'invoices.view' },
      { label: 'Customers', to: '/customers', icon: Users, permission: 'customers.view' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { label: 'Cadence Policy', to: '/collections/rules', icon: SlidersHorizontal, permission: 'invoices.view' },
      { label: 'Team & RBAC', to: '/team', icon: ShieldCheck, permission: 'team.manage' },
      { label: 'Billing & Plans', to: '/billing', icon: CreditCard, permission: 'dashboard.view' },
      { label: 'Workspace Setup', to: '/onboarding', icon: Settings, permission: 'org.settings.write' },
    ],
  },
];