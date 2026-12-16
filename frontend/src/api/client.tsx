import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'remitward_token';
export const ORG_STORAGE_KEY = 'remitward_org_id';
export const ADMIN_BACKUP_TOKEN_KEY = 'remitward_admin_backup_token';
export const ADMIN_BACKUP_ORG_KEY = 'remitward_admin_backup_org_id';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1',
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  const orgId = localStorage.getItem(ORG_STORAGE_KEY);

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  if (orgId) {
    config.headers['X-Organization-Id'] = orgId;
  }

  return config;
});

const PUBLIC_AUTH_ENDPOINTS = [
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/invitations/preview',
  '/invitations/accept-new',
];

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const requestUrl = error.config?.url ?? '';
      const isPublicAuthCall = PUBLIC_AUTH_ENDPOINTS.some((path) => requestUrl.includes(path));

      if (!isPublicAuthCall && localStorage.getItem(TOKEN_STORAGE_KEY)) {
        const backupToken = sessionStorage.getItem(ADMIN_BACKUP_TOKEN_KEY);
        const backupOrg = sessionStorage.getItem(ADMIN_BACKUP_ORG_KEY);

        if (backupToken) {
          localStorage.setItem(TOKEN_STORAGE_KEY, backupToken);
          if (backupOrg) {
            localStorage.setItem(ORG_STORAGE_KEY, backupOrg);
          } else {
            localStorage.removeItem(ORG_STORAGE_KEY);
          }
          sessionStorage.removeItem(ADMIN_BACKUP_TOKEN_KEY);
          sessionStorage.removeItem(ADMIN_BACKUP_ORG_KEY);
          window.location.assign('/admin');
          return Promise.reject(error);
        }

        localStorage.removeItem(TOKEN_STORAGE_KEY);
        localStorage.removeItem(ORG_STORAGE_KEY);

        if (window.location.pathname !== '/login') {
          window.location.assign('/login?expired=1');
        }
      }
    }

    return Promise.reject(error);
  }
);