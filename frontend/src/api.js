// src/api.js
//
// One axios instance for the whole app.
// - The session is an HttpOnly cookie set by the server, so requests only need
//   `withCredentials`. No token is ever read or stored by page scripts.
// - Requests that change state carry the CSRF token kept in memory by utils/auth.
// - In development Vite proxies /api to localhost:8080; in production Netlify
//   proxies /api/* to the backend, so the cookie stays first-party.
import axios from 'axios';
import { clearAuthData, getCsrfToken, setAuthData } from './utils/auth';

const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
});

const UNSAFE_METHODS = new Set(['post', 'put', 'patch', 'delete']);
const GUEST_PATHS = ['/login', '/signup'];

API.interceptors.request.use((config) => {
  const method = (config.method || 'get').toLowerCase();
  const csrf = getCsrfToken();
  if (UNSAFE_METHODS.has(method) && csrf) {
    if (typeof config.headers?.set === 'function') config.headers.set('X-CSRF-Token', csrf);
    else config.headers = { ...config.headers, 'X-CSRF-Token': csrf };
  }
  return config;
});

// Concurrent CSRF failures share one /auth/me refresh.
let csrfRefresh = null;
const refreshCsrfToken = () => {
  if (!csrfRefresh) {
    csrfRefresh = API.get('/auth/me', { skipAuthRedirect: true })
      .then(({ data }) => {
        if (!data?.user || !data?.csrfToken) throw new Error('No session');
        setAuthData(data.user, data.csrfToken);
      })
      .finally(() => { csrfRefresh = null; });
  }
  return csrfRefresh;
};

const redirectToLogin = () => {
  const { pathname, search } = window.location;
  if (GUEST_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return;
  window.location.assign(`/login?next=${encodeURIComponent(pathname + search)}`);
};

API.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error;
    if (!config || !response) return Promise.reject(error);

    const { status, data } = response;

    // Stale CSRF token (e.g. the session was rotated): refresh it once and retry.
    if (status === 403 && data?.code === 'CSRF_INVALID' && !config._csrfRetried) {
      config._csrfRetried = true;
      try {
        await refreshCsrfToken();
      } catch (refreshError) {
        // The session itself is gone: treat it like any other 401.
        if (refreshError.response?.status === 401 && !config.skipAuthRedirect) {
          clearAuthData();
          redirectToLogin();
        }
        return Promise.reject(error);
      }
      return API(config);
    }

    if (status === 401 && !config.skipAuthRedirect) {
      clearAuthData();
      redirectToLogin();
    }

    return Promise.reject(error);
  }
);

export default API;
