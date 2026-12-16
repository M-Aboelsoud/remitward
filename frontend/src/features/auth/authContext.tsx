import { createContext, useContext } from 'react';
import type {
  ImpersonationState,
  OrganizationMembershipSummary,
  Permission,
  User,
} from '../../types/api';

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  password_confirmation: string;
  organization_name: string;
  timezone: string;
  default_currency: string;
  accepted_terms: boolean;
}

export interface AuthContextValue {
  user: User | null;
  organizations: OrganizationMembershipSummary[];
  activeOrganization: OrganizationMembershipSummary | null;
  impersonation: ImpersonationState | null;
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  switchOrganization: (organizationId: number) => void;
  refreshSession: () => Promise<void>;
  startImpersonation: (token: string, organizationId: number) => Promise<void>;
  exitImpersonation: () => Promise<boolean>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}

export function useCan(permission: Permission): boolean {
  const { activeOrganization } = useAuth();
  return activeOrganization?.permissions.includes(permission) ?? false;
}