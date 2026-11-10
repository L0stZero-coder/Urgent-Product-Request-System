import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { RealtimeProvider } from './context/RealtimeContext.jsx';
import AirRequestsPage from './pages/AirRequestsPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import TeamPage from './pages/TeamPage.jsx';

function SignedInApp() {
  const { user, logout, hasPermission } = useAuth();
  const isAdmin = user.role === 'admin';

  return (
    <div className="air-shell">
      <header className="air-topbar">
        <Link to="/" className="air-brand">BY AIR DELIVERY REQUESTS</Link>
        <nav aria-label="Main navigation">
          {hasPermission('settings.manage') && <Link to="/settings">Role permissions</Link>}
          {isAdmin && <Link to="/staff-accounts">Staff Accounts</Link>}
          <span>{user.name}</span>
          <button type="button" className="secondary-button" onClick={logout}>Sign out</button>
        </nav>
      </header>
      <main className="air-main">
        <Routes>
          <Route path="/" element={hasPermission('air.view') ? <AirRequestsPage /> :
            <p role="alert">Your account does not have access to the request board.</p>} />
          <Route path="/settings" element={hasPermission('settings.manage') ? <SettingsPage /> : <Navigate to="/" replace />} />
          <Route path="/staff-accounts" element={isAdmin ? <TeamPage staffOnly /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function AppRoutes() {
  const { user, checking } = useAuth();
  if (checking) return <div className="app-loading">Opening BY AIR DELIVERY REQUESTS…</div>;
  if (!user) {
    return <Routes><Route path="/login" element={<LoginPage />} /><Route path="*" element={<Navigate to="/login" replace />} /></Routes>;
  }
  return <SignedInApp />;
}

export default function App() {
  return <BrowserRouter><AuthProvider><RealtimeProvider><AppRoutes /></RealtimeProvider></AuthProvider></BrowserRouter>;
}
