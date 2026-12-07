import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'remitward_token';
export const ORG_STORAGE_KEY = 'remitward_org_id';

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