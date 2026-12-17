// Route guards. The server enforces every rule again (RBAC on each request);
// these only keep the UI from showing pages a visitor can't use.
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import ForbiddenPage from '../../pages/errors/ForbiddenPage';
import { roleHome, safeNext } from './redirects';

/** Signed-out visitors go to /login?next=<this page>. */
export function RequireAuth({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return children;
}

/** <RequireRole roles={['admin']}>: signed-in users without the role see a 403 page. */
export function RequireRole({ roles, children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  if (!roles.includes(user.role)) return <ForbiddenPage />;
  return children;
}

/** Login and signup: a signed-in user is sent on (to ?next= if safe, else their home). */
export function GuestOnly({ children }) {
  const { user } = useAuth();
  const [params] = useSearchParams();
  if (user) return <Navigate to={safeNext(params.get('next')) || roleHome(user)} replace />;
  return children;
}
