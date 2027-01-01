// src/components/auth/SessionTimeout.jsx
//
// Signs an inactive user out on time. The server decides when a session ends;
// this only asks it at the right moment. When the session is over the server
// answers 401 and api.js sends the user to the login page.
import { useEffect } from 'react';
import API from '../../api';
import { useAuth } from '../../context/AuthContext';
import { isUserActive, onActivity } from '../../utils/activity';
import { getSessionTimeout } from '../../utils/auth';

const RETRY_MS = 15000; // after a network error

export default function SessionTimeout() {
  const { user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    const initial = getSessionTimeout();
    if (!userId || !initial) return undefined;

    let stopped = false;
    let busy = false;
    let timer = null;
    let lastCheck = Date.now();
    const keepAliveMs = Math.min(60000, initial.idleMs / 12);

    const schedule = (ms) => {
      clearTimeout(timer);
      timer = setTimeout(check, ms);
    };

    async function check() {
      if (busy || stopped) return;
      busy = true;
      lastCheck = Date.now();
      try {
        const { data } = await API.get('/auth/session');
        if (!stopped) schedule((data?.sessionTimeout?.remainingMs ?? initial.idleMs) + 500);
      } catch {
        if (!stopped) schedule(RETRY_MS);
      } finally {
        busy = false;
      }
    }

    // Typing or reading without loading anything still counts as being active.
    const stopListening = onActivity(() => {
      if (Date.now() - lastCheck >= keepAliveMs) check();
    });
    // A laptop waking up or a tab coming back may be long past the limit.
    const onVisible = () => { if (document.visibilityState === 'visible' && !isUserActive()) check(); };
    document.addEventListener('visibilitychange', onVisible);

    schedule(initial.remainingMs + 500);
    return () => {
      stopped = true;
      clearTimeout(timer);
      stopListening();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId]);

  return null;
}
