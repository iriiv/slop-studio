import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import HomeScreen, { PageHeader } from './screens/HomeScreen';
import NewStudioScreen from './screens/NewStudioScreen';
import { SettingsPanel } from './screens/SettingsPanel';
import ProjectShell from './shell/ProjectShell';
import { ServerWindow } from './windows/ServerWindow';
import { Loading, Toasts } from './ui/kit';
import { startSync, useApp } from './lib/store';

function SettingsPage() {
  return (
    <div className="newpage">
      <PageHeader />
      <main className="panel newform settings-page">
        <h1>Settings</h1>
        <SettingsPanel />
      </main>
    </div>
  );
}

function Hub() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <>
      <HomeScreen />
      {pathname === '/tools' && <ServerWindow onClose={() => navigate('/')} />}
    </>
  );
}

function StudioRoutes() {
  const ready = useApp((s) => Boolean(s.state));
  const unavailable = useApp((s) => !s.connected && s.connectionFailed);
  useEffect(() => { startSync(); }, [startSync]);
  if (!ready) {
    return (
      <main className="splash">
        {unavailable ? (
          <div role="alert" className="stack">
            <h1>Waiting for the local server</h1>
            <p>Start Slop Studio with <code>npm run dev</code>. This page will reconnect automatically.</p>
            <button type="button" className="btn px px--raised" onClick={() => location.reload()}>Retry now</button>
          </div>
        ) : <Loading text="Connecting to Slop Studio…" />}
      </main>
    );
  }
  return (
    <>
      <Routes>
        <Route path="/" element={<Hub />} />
        <Route path="/tools" element={<Hub />} />
        <Route path="/new" element={<NewStudioScreen />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/p/:projectId" element={<ProjectShell />}>
          <Route index element={null} />
          <Route path="team/:dept" element={null} />
          <Route path=":win" element={null} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {unavailable && <div className="disconnect" role="alert">Connection lost. Reconnecting…</div>}
      <Toasts />
    </>
  );
}

export default function App() {
  return <HashRouter><StudioRoutes /></HashRouter>;
}
