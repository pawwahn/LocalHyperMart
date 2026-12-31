import { routerBasename } from '../../../shared/routerBasename';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PlatformBrandProvider } from '@hlm-brand';
import { ThemeProvider } from '@hlm-theme';
import { readDeliveryShell } from '@hlm-native';
import { AuthProvider, useAuth } from '@/shared/auth/AuthContext';
import { resolvePortalRole } from '@/shared/auth/session';
import { RequireAuth } from '@/shared/routing/RequireAuth';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { SessionHandoffPage } from '@/features/auth/pages/SessionHandoffPage';
import { WrongAppShellPage } from '@/features/auth/pages/WrongAppShellPage';
import { LegalDocumentPage, OpenSourceNoticesPage } from '@hlm-legal';
import { HubDashboardPage } from '@/features/hub/pages/HubDashboardPage';
import { HubAgentsPage } from '@/features/hub/pages/HubAgentsPage';
import { HubCodPage } from '@/features/hub/pages/HubCodPage';
import { HubMembershipPage } from '@/features/hub/pages/HubMembershipPage';
import { HubClaimsPage } from '@/features/hub/pages/HubClaimsPage';
import { HubReportsPage } from '@/features/hub/pages/HubReportsPage';
import { HubIncentivesPage } from '@/features/hub/pages/HubIncentivesPage';
import { HubAccountPage } from '@/features/hub/pages/HubAccountPage';
import { AgentHomePage } from '@/features/agent/pages/AgentHomePage';
import { DriverRegisterPage } from '@/features/driver-hire/pages/DriverRegisterPage';
import { TechnicianRegisterPage } from '@/features/home-services/pages/TechnicianRegisterPage';
import { TechnicianHomePage } from '@/features/home-services/pages/TechnicianHomePage';
import { TechnicianPerformanceActivityPage } from '@/features/home-services/pages/TechnicianPerformanceActivityPage';
import { HubHomeServicesPage } from '@/features/hub/pages/HubHomeServicesPage';
import { TechnicianInviteAlertProvider } from '@/features/home-services/context/TechnicianInviteAlertContext';
import { DriverHomePage } from '@/features/driver-hire/pages/DriverHomePage';
import { DriverConfigPage } from '@/features/driver-hire/pages/DriverConfigPage';
import { DriverAvailabilityPage } from '@/features/driver-hire/pages/DriverAvailabilityPage';
import { DriverHistoryPage } from '@/features/driver-hire/pages/DriverHistoryPage';
import { DriverTripPage } from '@/features/driver-hire/pages/DriverTripPage';
import { AgentVendorPickupsPage } from '@/features/agent/pages/AgentVendorPickupsPage';
import { AgentBuyerDeliveriesPage } from '@/features/agent/pages/AgentBuyerDeliveriesPage';
import { AgentHistoryPage } from '@/features/agent/pages/AgentHistoryPage';
import { AgentPayPage } from '@/features/agent/pages/AgentPayPage';
import { AgentCodHandoverPage } from '@/features/agent/pages/AgentCodHandoverPage';
import { AgentAssignmentAlertProvider } from '@/features/agent/context/AgentAssignmentAlertContext';
import { HireDriverInviteAlertProvider } from '@/features/driver-hire/context/HireDriverInviteAlertContext';
import { AccountPrivacyPage } from '@/features/account/pages/AccountPrivacyPage';
import { DeliveryNativeBridge } from '@/shared/native/DeliveryNativeBridge';
import { DeliveryPushBridge } from '@/shared/native/DeliveryPushBridge';

function HomeRedirect() {
  const { session, isAuthenticated } = useAuth();
  const shell = readDeliveryShell();
  if (!isAuthenticated || !session) return <Navigate to="/login" replace />;
  const portalRole = resolvePortalRole(session);
  if (!portalRole) return <Navigate to="/login" replace />;

  if (shell === 'hub') {
    if (portalRole !== 'HUB_ADMIN') return <Navigate to="/wrong-app" replace />;
    return <Navigate to="/hub" replace />;
  }
  if (shell === 'agent') {
    if (
      portalRole !== 'DELIVERY_AGENT' &&
      portalRole !== 'HIRE_DRIVER' &&
      portalRole !== 'SERVICE_TECHNICIAN'
    ) {
      return <Navigate to="/wrong-app" replace />;
    }
    if (portalRole === 'HIRE_DRIVER') return <Navigate to="/hire-driver" replace />;
    if (portalRole === 'SERVICE_TECHNICIAN') return <Navigate to="/tech" replace />;
    return <Navigate to="/agent" replace />;
  }

  if (portalRole === 'HUB_ADMIN') return <Navigate to="/hub" replace />;
  if (portalRole === 'HIRE_DRIVER') return <Navigate to="/hire-driver" replace />;
  if (portalRole === 'SERVICE_TECHNICIAN') return <Navigate to="/tech" replace />;
  return <Navigate to="/agent" replace />;
}

export function AppRouter() {
  const shell = readDeliveryShell();
  const showHub = shell === 'all' || shell === 'hub';
  const showAgent = shell === 'all' || shell === 'agent';

  return (
    <ThemeProvider storageKey="hlm.koyakart.delivery.theme" defaultAccent="forest">
      <PlatformBrandProvider>
        <AuthProvider>
          <BrowserRouter basename={routerBasename()}>
            <AgentAssignmentAlertProvider>
              <HireDriverInviteAlertProvider>
              <TechnicianInviteAlertProvider>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/handoff" element={<SessionHandoffPage />} />
                <Route path="/driver-register" element={<DriverRegisterPage />} />
                <Route path="/tech-register" element={<TechnicianRegisterPage />} />
                <Route path="/wrong-app" element={<WrongAppShellPage />} />
                <Route path="/legal/oss" element={<OpenSourceNoticesPage homeTo="/login" />} />
                <Route path="/legal/:doc" element={<LegalDocumentPage homeTo="/login" />} />
                {showHub ? (
                  <Route element={<RequireAuth role="HUB_ADMIN" />}>
                    <Route path="/hub" element={<HubDashboardPage />} />
                    <Route path="/hub/boys" element={<HubAgentsPage />} />
                    <Route path="/hub/cod" element={<HubCodPage />} />
                    <Route path="/hub/memberships" element={<HubMembershipPage />} />
                    <Route path="/hub/claims" element={<HubClaimsPage />} />
                    <Route path="/hub/reports" element={<HubReportsPage />} />
                    <Route path="/hub/accounts" element={<HubAccountPage />} />
                    <Route path="/hub/incentives" element={<HubIncentivesPage />} />
                    <Route path="/hub/home-services" element={<HubHomeServicesPage />} />
                  </Route>
                ) : null}
                <Route element={<RequireAuth role="SERVICE_TECHNICIAN" />}>
                  <Route path="/tech" element={<TechnicianHomePage />} />
                  <Route path="/tech/activity" element={<TechnicianPerformanceActivityPage />} />
                </Route>
                <Route element={<RequireAuth role="HIRE_DRIVER" />}>
                  <Route path="/hire-driver" element={<DriverHomePage />} />
                  <Route path="/hire-driver/config" element={<DriverConfigPage />} />
                  <Route path="/hire-driver/history" element={<DriverHistoryPage />} />
                  <Route path="/hire-driver/calendar" element={<DriverAvailabilityPage />} />
                  <Route path="/hire-driver/trip/:orderId" element={<DriverTripPage />} />
                </Route>
                {showAgent ? (
                  <Route element={<RequireAuth role="DELIVERY_AGENT" />}>
                    <Route path="/agent" element={<AgentHomePage />} />
                    <Route path="/agent/pickups" element={<AgentVendorPickupsPage />} />
                    <Route path="/agent/deliveries" element={<AgentBuyerDeliveriesPage />} />
                    <Route path="/agent/history" element={<AgentHistoryPage />} />
                    <Route path="/agent/pay" element={<AgentPayPage />} />
                    <Route path="/agent/cod-handover" element={<AgentCodHandoverPage />} />
                  </Route>
                ) : null}
                <Route element={<RequireAuth />}>
                  <Route path="/account" element={<AccountPrivacyPage />} />
                </Route>
                <Route path="*" element={<HomeRedirect />} />
              </Routes>
              <DeliveryNativeBridge />
              <DeliveryPushBridge />
              </TechnicianInviteAlertProvider>
              </HireDriverInviteAlertProvider>
            </AgentAssignmentAlertProvider>
          </BrowserRouter>
        </AuthProvider>
      </PlatformBrandProvider>
    </ThemeProvider>
  );
}
