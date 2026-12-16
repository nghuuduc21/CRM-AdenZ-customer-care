import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { App as AntApp, Spin } from 'antd';
import 'dayjs/locale/vi';
import './global.css';
import { ThemeProvider } from './layout/theme';
import { HOME, SessionProvider, useSession } from './auth/session';
import { AppLayout } from './layout/AppLayout';
import { LoginPage } from './pages/auth/Login';
import { LeadsPage } from './pages/lead-scoring/Leads';
import { PipelinePage } from './pages/lead-scoring/Pipeline';
import { ModelPage } from './pages/lead-scoring/Model';
import { TodayPage } from './pages/workflow/Today';
import { OverviewPage } from './pages/workflow/Overview';
import { MarketingPage } from './pages/workflow/Marketing';
import { SegmentsPage } from './pages/segments/Segments';
import { KpiPage } from './pages/kpi/Kpi';
import { DataPage } from './pages/data/DataPage';
import { AutomationsPage } from './pages/automations/AutomationsPage';
import { CampaignsPage } from './pages/campaigns/CampaignsPage';
import { CampaignEditor } from './pages/campaigns/CampaignEditor';
import { AutomationBuilder } from './pages/automations/AutomationBuilder';

function Routed() {
  const { user, loading, role } = useSession();
  if (loading) return <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}><Spin size="large" /></div>;
  if (!user) return <LoginPage />;
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to={HOME[role ?? 'sale']} replace />} />
        <Route path="hom-nay" element={<TodayPage />} />
        <Route path="tong-quan" element={<OverviewPage />} />
        <Route path="marketing" element={<MarketingPage />} />
        <Route path="khach-tiem-nang" element={<LeadsPage />} />
        <Route path="pipeline-lead" element={<PipelinePage />} />
        <Route path="hieu-qua" element={<ModelPage />} />
        <Route path="phan-khuc" element={<SegmentsPage />} />
        <Route path="chi-so" element={<KpiPage />} />
        <Route path="du-lieu" element={<DataPage />} />
        <Route path="chien-dich" element={<CampaignsPage />} />
        <Route path="chien-dich/:id" element={<CampaignEditor />} />
        <Route path="tu-dong" element={<AutomationsPage />} />
        <Route path="tu-dong/:id" element={<AutomationBuilder />} />
        {/* Earlier addresses */}
        <Route path="cham-diem" element={<Navigate to="/khach-tiem-nang" replace />} />
        <Route path="mo-hinh" element={<Navigate to="/hieu-qua" replace />} />
        <Route path="*" element={<Navigate to={HOME[role ?? 'sale']} replace />} />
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
