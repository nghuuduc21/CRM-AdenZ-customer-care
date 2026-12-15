import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { App as AntApp, Spin } from 'antd';
import 'dayjs/locale/vi';
import './global.css';
import { ThemeProvider } from './layout/theme';
import { SessionProvider, useSession } from './auth/session';
import { AppLayout } from './layout/AppLayout';
import { LoginPage } from './pages/auth/Login';
import { LeadsPage } from './pages/lead-scoring/Leads';
import { PipelinePage } from './pages/lead-scoring/Pipeline';
import { ModelPage } from './pages/lead-scoring/Model';

function Routed() {
  const { user, loading } = useSession();
  if (loading) return <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}><Spin size="large" /></div>;
  if (!user) return <LoginPage />;
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to="/cham-diem" replace />} />
        <Route path="cham-diem" element={<LeadsPage />} />
        <Route path="pipeline-lead" element={<PipelinePage />} />
        <Route path="mo-hinh" element={<ModelPage />} />
        <Route path="*" element={<Navigate to="/cham-diem" replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <AntApp>
        <SessionProvider>
          <BrowserRouter>
            <Routed />
          </BrowserRouter>
        </SessionProvider>
      </AntApp>
    </ThemeProvider>
  </StrictMode>,
);
