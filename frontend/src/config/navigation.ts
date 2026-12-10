import {
  BarChart3,
  Building2,
  CalendarClock,
  CreditCard,
  FileText,
  History,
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

export const NAVIGATION_DIVISIONS: NavigationDivision[] = [
  {
    id: 'receivables',
    label: 'Accounts Receivable',
    items: [
      { label: 'Command Center', to: '/dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
      { label: 'Approval Inbox', to: '/queue', icon: Inbox, permission: 'invoices.view' },
      { label: 'Invoices & Ledger', to: '/invoices', icon: FileText, permission: 'invoices.view' },
      { label: 'Import CSV', to: '/imports', icon: Upload, permission: 'invoices.import' },
      { label: 'Promises & Disputes', to: '/collections/cases', icon: CalendarClock, permission: 'invoices.view' },
      { label: 'Customers', to: '/customers', icon: Users, permission: 'customers.view' },
      { label: 'Reports & Statements', to: '/reports', icon: BarChart3, permission: 'dashboard.view' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    items: [
      { label: 'Cadence Policy', to: '/collections/rules', icon: SlidersHorizontal, permission: 'invoices.view' },
      { label: 'Audit Log', to: '/audit-logs', icon: History, permission: 'audit.view' },
      { label: 'Team & RBAC', to: '/team', icon: ShieldCheck, permission: 'team.manage' },
      { label: 'Billing & Plans', to: '/billing', icon: CreditCard, permission: 'dashboard.view' },
      { label: 'Workspace Settings', to: '/settings', icon: Building2, permission: 'dashboard.view' },
      { label: 'Workspace Setup', to: '/onboarding', icon: Settings, permission: 'org.settings.write' },
    ],
  },
];