import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiClient, ORG_STORAGE_KEY, TOKEN_STORAGE_KEY } from '../../api/client';
import type { OrganizationMembershipSummary, User } from '../../types/api';
import { AuthContext, type RegisterPayload } from './authContext';

interface AuthMeResponse {
  user: User;
  organizations: OrganizationMembershipSummary[];
}

interface LoginResponse {
  token: string;
  user: User;
  organizations: OrganizationMembershipSummary[];
}

interface RegisterResponse {
  token: string;
  user: User;
  organization: OrganizationMembershipSummary;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [organizations, setOrganizations] = useState<OrganizationMembershipSummary[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<number | null>(() => {
    const raw = localStorage.getItem(ORG_STORAGE_KEY);
    return raw && /^\d+$/.test(raw) ? Number(raw) : null;
  });
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(() =>
    Boolean(localStorage.getItem(TOKEN_STORAGE_KEY))
  );

  const syncOrganizations = useCallback((orgs: OrganizationMembershipSummary[], preferredId?: number | null) => {
    setOrganizations(orgs);

    const savedId = preferredId ?? (Number(localStorage.getItem(ORG_STORAGE_KEY)) || null);
    const matched = orgs.find((o) => o.id === savedId) ?? orgs[0] ?? null;

    if (matched) {
      localStorage.setItem(ORG_STORAGE_KEY, String(matched.id));
      setActiveOrgId(matched.id);
    } else {
      localStorage.removeItem(ORG_STORAGE_KEY);
      setActiveOrgId(null);
    }
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(ORG_STORAGE_KEY);
    setUser(null);
    setOrganizations([]);
    setActiveOrgId(null);
    queryClient.clear();
  }, [queryClient]);

  const refreshSession = useCallback(async () => {
    const { data } = await apiClient.get<AuthMeResponse>('/auth/me');
    setUser(data.user);
    syncOrganizations(data.organizations);
  }, [syncOrganizations]);

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) {
      return;
    }

    let cancelled = false;

    apiClient
      .get<AuthMeResponse>('/auth/me')
      .then(({ data }) => {
        if (!cancelled) {
          setUser(data.user);
          syncOrganizations(data.organizations);
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearSession();
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsBootstrapping(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [clearSession, syncOrganizations]);

  const login = useCallback(
    async (email: string, password: string) => {
      const { data } = await apiClient.post<LoginResponse>('/auth/login', { email, password });
      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setUser(data.user);
      syncOrganizations(data.organizations);
      queryClient.clear();
    },
    [queryClient, syncOrganizations]
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const { data } = await apiClient.post<RegisterResponse>('/auth/register', payload);
      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setUser(data.user);
      const orgWithStep: OrganizationMembershipSummary = {
        ...data.organization,
        onboarding_step: 'company_profile',
      };
      syncOrganizations([orgWithStep], data.organization.id);
      queryClient.clear();
    },
    [queryClient, syncOrganizations]
  );

  const logout = useCallback(async () => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const switchOrganization = useCallback(
    (organizationId: number) => {
      if (!organizations.some((o) => o.id === organizationId)) {
        return;
      }
      localStorage.setItem(ORG_STORAGE_KEY, String(organizationId));
      setActiveOrgId(organizationId);
      queryClient.invalidateQueries();
    },
    [organizations, queryClient]
  );

  const activeOrganization = useMemo(
    () => organizations.find((o) => o.id === activeOrgId) ?? organizations[0] ?? null,
    [organizations, activeOrgId]
  );

  const value = useMemo(
    () => ({
      user,
      organizations,
      activeOrganization,
      isAuthenticated: user !== null,
      isBootstrapping,
      login,
      register,
      logout,
      switchOrganization,
      refreshSession,
    }),
    [
      user,
      organizations,
      activeOrganization,
      isBootstrapping,
      login,
      register,
      logout,
      switchOrganization,
      refreshSession,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}