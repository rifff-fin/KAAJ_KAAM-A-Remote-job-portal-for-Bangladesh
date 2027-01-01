// src/context/AuthContext.jsx
//
// Restores the session on page load (GET /auth/me) before any page renders, so
// getUser() is already correct on every component's first render. The session
// cookie is HttpOnly; only the user's display data and the CSRF token are kept,
// in memory (utils/auth.js).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import API from '../api';
import { AUTH_CHANGE_EVENT, clearAuthData, getUser, setAuthData } from '../utils/auth';
import { logout as endSession } from '../utils/session';
import { Spinner } from '../components/ui';
import logo from '../assets/kajkamlogo.jpg';

const AuthContext = createContext(null);

function Splash() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-brand-50 to-surface-muted px-6 text-center">
      <img src={logo} alt="" className="h-16 w-16 rounded-2xl object-cover shadow-raised" />
      <p className="mt-4 font-display text-xl font-bold tracking-tight text-ink">KAAJ KAAM</p>
      <Spinner size="md" className="mt-6 text-brand-600" label="Restoring your session" />
      <p className="mt-3 text-sm text-ink-muted" aria-live="polite">
        {slow ? 'Waking up the server. Free instances can take up to a minute.' : 'Securing your session…'}
      </p>
    </div>
  );
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getUser);
  const [ready, setReady] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    const sync = () => setUser(getUser());
    window.addEventListener(AUTH_CHANGE_EVENT, sync);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, sync);
  }, []);

  /** Re-reads the session from the server. Resolves to the user or null. */
  const refresh = useCallback(async () => {
    try {
      const { data } = await API.get('/auth/me', { skipAuthRedirect: true });
      if (data?.user) {
        setAuthData(data.user, data.csrfToken, data.sessionTimeout);
        return getUser();
      }
      clearAuthData();
      return null;
    } catch {
      // 401 = no session; network errors also leave the visitor signed out.
      clearAuthData();
      return null;
    }
  }, []);

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice in development
    started.current = true;
    refresh().finally(() => setReady(true));
  }, [refresh]);

  const completeLogin = useCallback((nextUser, csrfToken, sessionTimeout) => {
    setAuthData(nextUser, csrfToken, sessionTimeout);
  }, []);

  const logout = useCallback(() => endSession(), []);

  const value = useMemo(
    () => ({ user, ready, refresh, completeLogin, logout }),
    [user, ready, refresh, completeLogin, logout]
  );

  return (
    <AuthContext.Provider value={value}>
      {ready ? children : <Splash />}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
