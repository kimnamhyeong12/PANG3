import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import { useGroup } from './context/GroupContext.jsx';
import AppLayout from './components/layout/AppLayout.jsx';
import NoTeamNotice from './components/NoTeamNotice.jsx';
import { LoadingScreen } from './components/Loading.jsx';
import GroupLoadError from './components/GroupLoadError.jsx';
import LoginPage from './pages/LoginPage.jsx';
import LandingPage from './pages/LandingPage.jsx';
import HelpPage from './pages/HelpPage.jsx';
import SupportPage from './pages/SupportPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import SocialSignupPage from './pages/SocialSignupPage.jsx';
import GroupSelectPage from './pages/GroupSelectPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import TransferPage from './pages/TransferPage.jsx';
import MapPage from './pages/MapPage.jsx';
import VisitReportPage from './pages/VisitReportPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import SettingsPage from './pages/AccountSettingsPage.jsx';
import GroupsPage from './pages/GroupsPage.jsx';
import GroupStatusPage from './pages/GroupStatusPage.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import ProjectsDetailPage from './pages/ProjectsDetailPage.jsx';
import ReportEditorPage from './pages/ReportEditorPage.jsx';
import ProjectsProgressEditPage from './pages/ProjectsProgressEditPage.jsx';
import AccountRecoveryPage from './pages/AccountRecoveryPage.jsx';
import SupportAdminPage from './pages/SupportAdminPage.jsx';
import FacilityReviewPage from './pages/FacilityReviewPage.jsx';
import GroupJoinPage from './pages/GroupJoinPage.jsx';
import PrivacyPage from './pages/PrivacyPage.jsx';
import SubscriptionAccess from './components/SubscriptionAccess.jsx';

function RequireAuth() {
  const { user, loading, error, restore } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingScreen label="로그인을 확인하고 있습니다…" />;
  if (error) return <div style={{ padding: 32 }}><p>{error}</p><button onClick={restore}>다시 연결하기</button></div>;
  if (user?.socialProfilePending && location.pathname !== '/complete-profile') return <Navigate to="/complete-profile" replace state={{from:location.pathname}}/>;
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}

function RequireGroup() {
  const { groups, groupId, loading, loaded, error } = useGroup();
  if (error) return <GroupLoadError message={error} />;
  if (!loaded || loading) return <LoadingScreen label="그룹 정보를 불러오는 중…" />;
  if (groups.length === 0) return <NoTeamNotice />;
  if (groupId == null || !groups.some((g) => g.groupId === groupId)) {
    return <Navigate to="/groups/select" replace />;
  }
  return <Outlet />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/help" element={<HelpPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/account-deletion" element={<PrivacyPage deletion />} />
      <Route path="/join/:token" element={<GroupJoinPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<AccountRecoveryPage mode="forgot" />} />
      <Route path="/reset-password" element={<AccountRecoveryPage mode="reset" />} />
      <Route path="/verify-email" element={<AccountRecoveryPage mode="verify" />} />
      <Route element={<RequireAuth />}>
        <Route path="/subscription" element={<SubscriptionAccess pageOnly />} />
        <Route path="/support" element={<SupportPage />} />
        <Route element={<AppLayout />}><Route path="/settings" element={<SettingsPage />} /></Route>
        <Route path="/complete-profile" element={<SocialSignupPage />} />
        <Route path="/admin" element={<Navigate to="/admin/support" replace />} />
        <Route element={<AppLayout />}>
          <Route path="/admin/support" element={<SupportAdminPage />} />
          <Route path="/admin/facilities" element={<FacilityReviewPage />} />
        </Route>
        <Route path="/groups/select" element={<GroupSelectPage />} />
        <Route element={<SubscriptionAccess />}>
        <Route element={<RequireGroup />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/groups" element={<GroupsPage />} />
            <Route path="/groups/status" element={<GroupStatusPage />} />
            <Route path="/transfers" element={<TransferPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/visits/:taskId/report" element={<VisitReportPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/public-data" element={<Navigate to="/map?add=public" replace />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:projectId" element={<ProjectsDetailPage />} />
            <Route path="/projects/:projectId/reports/:reportId" element={<ReportEditorPage />} />
            <Route path="/reports/:progressId/edit" element={<ProjectsProgressEditPage />} />
          </Route>
        </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
