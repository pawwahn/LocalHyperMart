import { lazy, Suspense } from 'react';
import { LoadingBlock } from '@/shared/ui';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { routerBasename } from '../../../shared/routerBasename';
import { PlatformBrandProvider } from '@hlm-brand';
import { ThemeProvider } from '@hlm-theme';
import { AuthProvider } from '@/shared/auth/AuthContext';
import { RequireAuth } from '@/shared/routing/RequireAuth';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { SessionHandoffPage } from '@/features/auth/pages/SessionHandoffPage';
import { CookieNotice, LegalDocumentPage, OpenSourceNoticesPage } from '@hlm-legal';
import { DiagnosticsAdminPage } from '@/features/diagnostics/pages/DiagnosticsAdminPage';

const DashboardPage = lazy(() =>
  import('@/features/dashboard/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const ReportsPage = lazy(() =>
  import('@/features/reports/pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const MembershipsPage = lazy(() =>
  import('@/features/memberships/pages/MembershipsPage').then((m) => ({ default: m.MembershipsPage })),
);
const TownsPage = lazy(() =>
  import('@/features/towns/pages/TownsPage').then((m) => ({ default: m.TownsPage })),
);
const TownSettingsPage = lazy(() =>
  import('@/features/towns/pages/TownSettingsPage').then((m) => ({ default: m.TownSettingsPage })),
);
const ScratchGiftReportPage = lazy(() =>
  import('@/features/scratch/pages/ScratchGiftReportPage').then((m) => ({ default: m.ScratchGiftReportPage })),
);
const AdsPage = lazy(() => import('@/features/ads/pages/AdsPage').then((m) => ({ default: m.AdsPage })));
const OrdersPage = lazy(() =>
  import('@/features/orders/pages/OrdersPage').then((m) => ({ default: m.OrdersPage })),
);
const OrderDetailPage = lazy(() =>
  import('@/features/orders/pages/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage })),
);
const ClaimsPage = lazy(() =>
  import('@/features/claims/pages/ClaimsPage').then((m) => ({ default: m.ClaimsPage })),
);
const CancellationsPage = lazy(() =>
  import('@/features/cancellations/pages/CancellationsPage').then((m) => ({ default: m.CancellationsPage })),
);
const CustomersPage = lazy(() =>
  import('@/features/customers/pages/CustomersPage').then((m) => ({ default: m.CustomersPage })),
);
const VendorsPage = lazy(() =>
  import('@/features/vendors/pages/VendorsPage').then((m) => ({ default: m.VendorsPage })),
);
const GroceryAdminPage = lazy(() =>
  import('@/features/grocery/pages/GroceryAdminPage').then((m) => ({ default: m.GroceryAdminPage })),
);
const LaundryAdminPage = lazy(() =>
  import('@/features/laundry/pages/LaundryAdminPage').then((m) => ({ default: m.LaundryAdminPage })),
);
const BeautyAdminPage = lazy(() =>
  import('@/features/beauty/pages/BeautyAdminPage').then((m) => ({ default: m.BeautyAdminPage })),
);
const HireDriversAdminPage = lazy(() =>
  import('@/features/driver-hire/pages/HireDriversAdminPage').then((m) => ({ default: m.HireDriversAdminPage })),
);
const HomeServicesAdminPage = lazy(() =>
  import('@/features/home-services/pages/HomeServicesAdminPage').then((m) => ({
    default: m.HomeServicesAdminPage,
  })),
);
const TechnicianRegisterPage = lazy(() =>
  import('@/features/home-services/pages/TechnicianRegisterPage').then((m) => ({
    default: m.TechnicianRegisterPage,
  })),
);
const ServicesPage = lazy(() =>
  import('@/features/services/pages/ServicesPage').then((m) => ({ default: m.ServicesPage })),
);
const VendorBillingPage = lazy(() =>
  import('@/features/vendors/pages/VendorBillingPage').then((m) => ({ default: m.VendorBillingPage })),
);
const CatalogPage = lazy(() =>
  import('@/features/catalog/pages/CatalogPage').then((m) => ({ default: m.CatalogPage })),
);
const RecipesPage = lazy(() =>
  import('@/features/recipes/pages/RecipesPage').then((m) => ({ default: m.RecipesPage })),
);
const StoreListingsPage = lazy(() =>
  import('@/features/store-listings/pages/StoreListingsPage').then((m) => ({ default: m.StoreListingsPage })),
);
const SettlementsPage = lazy(() =>
  import('@/features/settlements/pages/SettlementsPage').then((m) => ({ default: m.SettlementsPage })),
);
const FinanceLedgerPage = lazy(() =>
  import('@/features/finance/pages/FinanceLedgerPage').then((m) => ({ default: m.FinanceLedgerPage })),
);
const PartyAuditReportPage = lazy(() =>
  import('@/features/finance/pages/PartyAuditReportPage').then((m) => ({ default: m.PartyAuditReportPage })),
);
const TownDuesPage = lazy(() =>
  import('@/features/dues/pages/TownDuesPage').then((m) => ({ default: m.TownDuesPage })),
);
const CashPage = lazy(() =>
  import('@/features/cash/pages/CashPage').then((m) => ({ default: m.CashPage })),
);
const HubsPage = lazy(() => import('@/features/hubs/pages/HubsPage').then((m) => ({ default: m.HubsPage })));
const AgentsPage = lazy(() =>
  import('@/features/agents/pages/AgentsPage').then((m) => ({ default: m.AgentsPage })),
);
const SettingsPage = lazy(() =>
  import('@/features/settings/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const CompliancePage = lazy(() =>
  import('@/features/compliance/pages/CompliancePage').then((m) => ({ default: m.CompliancePage })),
);
const PaymentGatewaysPage = lazy(() =>
  import('@/features/payments/pages/PaymentGatewaysPage').then((m) => ({ default: m.PaymentGatewaysPage })),
);
const PaymentLookupPage = lazy(() =>
  import('@/features/payments/pages/PaymentLookupPage').then((m) => ({ default: m.PaymentLookupPage })),
);

function RouteFallback() {
  return <LoadingBlock variant="route" label="Loading page…" />;
}

export function AppRouter() {
  return (
    <ThemeProvider storageKey="hlm.koyakart.superadmin.theme" defaultAccent="forest">
      <PlatformBrandProvider>
      <AuthProvider>
        <BrowserRouter basename={routerBasename()}>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/handoff" element={<SessionHandoffPage />} />
              <Route path="/legal/oss" element={<OpenSourceNoticesPage homeTo="/login" />} />
              <Route path="/legal/:doc" element={<LegalDocumentPage homeTo="/login" />} />
              <Route element={<RequireAuth />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/memberships" element={<MembershipsPage />} />
                <Route path="/towns" element={<TownsPage />} />
                <Route path="/towns/:townId/settings" element={<TownSettingsPage />} />
                <Route path="/scratch-cards" element={<ScratchGiftReportPage />} />
                <Route path="/ads" element={<AdsPage />} />
                <Route path="/orders" element={<OrdersPage />} />
                <Route path="/orders/:orderId" element={<OrderDetailPage />} />
                <Route path="/claims" element={<ClaimsPage />} />
                <Route path="/cancellations" element={<CancellationsPage />} />
                <Route path="/customers" element={<CustomersPage />} />
                <Route path="/vendors" element={<VendorsPage />} />
                <Route path="/services" element={<ServicesPage />} />
                <Route path="/grocery" element={<GroceryAdminPage />} />
                <Route path="/laundry" element={<LaundryAdminPage />} />
                <Route path="/beauty" element={<BeautyAdminPage />} />
                <Route path="/diagnostics" element={<DiagnosticsAdminPage />} />
                <Route path="/diagnostics/*" element={<DiagnosticsAdminPage />} />
                <Route path="/driver-hire" element={<HireDriversAdminPage />} />
                <Route path="/driver-hire/fees" element={<Navigate to="/driver-hire?tab=platform" replace />} />
                <Route path="/home-services" element={<HomeServicesAdminPage />} />
                <Route path="/home-services/technicians/register" element={<TechnicianRegisterPage />} />
                <Route path="/vendor-billing" element={<VendorBillingPage />} />
                <Route path="/catalog" element={<CatalogPage />} />
                <Route path="/recipes" element={<RecipesPage />} />
                <Route path="/store-listings" element={<StoreListingsPage />} />
                <Route path="/settlements" element={<SettlementsPage />} />
                <Route path="/finance-ledger" element={<FinanceLedgerPage />} />
                <Route path="/audit-report" element={<PartyAuditReportPage />} />
                <Route path="/dues" element={<TownDuesPage />} />
                <Route path="/cash" element={<CashPage />} />
                <Route path="/hubs" element={<HubsPage />} />
                <Route path="/agents" element={<AgentsPage />} />
                <Route path="/payments" element={<Navigate to="/payments/lookup" replace />} />
                <Route path="/payments/lookup" element={<PaymentLookupPage />} />
                <Route path="/payments/gateways" element={<PaymentGatewaysPage />} />
                <Route path="/compliance" element={<CompliancePage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
          <CookieNotice privacyTo="/legal/privacy" />
        </BrowserRouter>
      </AuthProvider>
      </PlatformBrandProvider>
    </ThemeProvider>
  );
}
