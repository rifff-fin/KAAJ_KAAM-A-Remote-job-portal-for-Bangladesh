import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { GuestOnly, RequireAuth, RequireRole } from './components/auth/guards';
import { LoadingState } from './components/ui';
import Navbar from './components/Navbar';
import SessionTimeout from './components/auth/SessionTimeout';
import Login from './components/Login';
import Signup from './components/Signup';
import Home from './components/Home';
import SellerDashboard from './components/SellerDashboard';
import CreateGig from './components/CreateGig';
import PostJob from './components/PostJob';
import Jobs from './components/Jobs';
import Gigs from './components/Gigs';
import GigDetails from './components/GigDetails';
import OrdersPage from './components/OrdersPage';
import ReviewPage from './components/ReviewPage';
import ChatWindow from './components/ChatWindow';
import MessagesList from './components/MessagesList';
import Profile from './components/Profile';
import ClientDashboard from './components/ClientDashboard';
import MessageManager from './components/MessageManager';
import Feed from './components/Feed';
import SearchResults from './components/SearchResults';
import Settings from './components/Settings';
import Footer from './components/Footer';
import NotFoundPage from './pages/errors/NotFoundPage';

import './App.css';
import './index.css';

// Loaded on demand to keep the main bundle small.
const SecuritySettings = lazy(() => import('./pages/security/SecuritySettings'));
const HowWeProtect = lazy(() => import('./pages/security/HowWeProtect'));
const AdminConsole = lazy(() => import('./pages/admin/AdminConsole'));

const authed = (element) => <RequireAuth>{element}</RequireAuth>;

// Re-renders on sign-in/sign-out, so components that read getUser() at render
// time see the new user. MessageManager is keyed by user so its socket effects
// restart for the account that just signed in.
function AppShell() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen w-full overflow-x-hidden">
      <SessionTimeout />
      <Navbar />
      <MessageManager key={user?.id || 'guest'} />
      <Suspense fallback={<LoadingState label="Loading page…" className="min-h-[60vh]" />}>
        <Routes>
          {/* Public */}
          <Route path="/" element={<Home />} />
          <Route path="/jobs" element={<Jobs />} />
          <Route path="/gigs" element={<Gigs />} />
          <Route path="/gig/:id" element={<GigDetails />} />
          <Route path="/feed" element={<Feed />} />
          <Route path="/search" element={<SearchResults />} />
          <Route path="/profile/:userId" element={<Profile />} />
          <Route path="/security" element={<HowWeProtect />} />

          {/* Signed-out visitors only */}
          <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />

          {/* Signed-in users */}
          <Route path="/seller-dashboard" element={authed(<SellerDashboard />)} />
          <Route path="/create-gig" element={authed(<CreateGig />)} />
          <Route path="/post-job" element={authed(<PostJob />)} />
          <Route path="/orders" element={authed(<OrdersPage />)} />
          <Route path="/review/:orderId" element={authed(<ReviewPage />)} />
          <Route path="/messages" element={authed(<MessagesList />)} />
          <Route path="/chat/:conversationId" element={authed(<ChatWindow />)} />
          <Route path="/client-dashboard" element={authed(<ClientDashboard />)} />
          <Route path="/profile" element={authed(<Profile />)} />
          <Route path="/settings" element={authed(<Settings />)} />
          <Route path="/settings/security" element={authed(<SecuritySettings />)} />

          {/* Administrators */}
          <Route path="/admin" element={<RequireRole roles={['admin']}><AdminConsole /></RequireRole>} />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      <Footer />
    </div>
  );
}

function App() {
  return (
    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </Router>
  );
}

export default App;
