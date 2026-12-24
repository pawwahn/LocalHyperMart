import { routerBasename } from '../../../shared/routerBasename';
import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PlatformBrandProvider } from '@hlm-brand';
import { ThemeProvider } from '@hlm-theme';
import { AuthProvider, useAuth } from '@/shared/auth/AuthContext';
import { RequireAuth } from '@/shared/routing/RequireAuth';
import { VendorChromeLayout } from '@/shared/layout/VendorChromeLayout';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { SessionHandoffPage } from '@/features/auth/pages/SessionHandoffPage';
import { CookieNotice, LegalDocumentPage, OpenSourceNoticesPage } from '@hlm-legal';
import { PayoutsPage } from '@/features/payouts/pages/PayoutsPage';
import { SellersPage } from '@/features/sellers/pages/SellersPage';
import { SettingsPage } from '@/features/settings/pages/SettingsPage';
import { DeliveryAgentsPage } from '@/features/delivery/pages/DeliveryAgentsPage';
import { VendorCodHandoverPage } from '@/features/cod/pages/VendorCodHandoverPage';
import { LaundryDeskPage } from '@/features/laundry/pages/LaundryDeskPage';
import { GlamDeskPage } from '@/features/beauty/pages/GlamDeskPage';
import { DiagnosticsDeskPage } from '@/features/diagnostics/pages/DiagnosticsDeskPage';
import { FoodDeskPage } from '@/features/food/pages/FoodDeskPage';
import { HotelImagesPage } from '@/features/food/pages/HotelImagesPage';
import { NativeAppBridge } from '@hlm-native';
import { VendorPushBridge } from '@/shared/native/VendorPushBridge';

const VENDOR_TAB_ROOTS = [
  '/dashboard',
  '/listings',
  '/delivery-agents',
  '/cod-handover',
  '/reports',
  '/payouts',
  '/hotel-images',
  '/sellers',
  '/settings',
] as const;

function AuthBoundTheme({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  return (
    <ThemeProvider
      storageKey="hlm.koyakart.vendor.theme"
      defaultAccent="forest"
      personalized={isAuthenticated}
    >
      {children}
    </ThemeProvider>
  );
}

/** Placeholder route so keep-alive screens stay matched in the router. */
function KeepAliveRoute() {
  return null;
}

export function AppRouter() {
  return (
    <AuthProvider>
      <PlatformBrandProvider>
      <AuthBoundTheme>
        <BrowserRouter basename={routerBasename()}>
          <VendorPushBridge />
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/handoff" element={<SessionHandoffPage />} />
            <Route path="/legal/oss" element={<OpenSourceNoticesPage homeTo="/login" />} />
            <Route path="/legal/:doc" element={<LegalDocumentPage homeTo="/login" />} />
            <Route element={<RequireAuth />}>
              <Route element={<VendorChromeLayout />}>
                <Route path="/dashboard" element={<KeepAliveRoute />} />
                <Route path="/listings" element={<KeepAliveRoute />} />
                <Route path="/reports" element={<KeepAliveRoute />} />
                <Route path="/payouts" element={<PayoutsPage />} />
                <Route path="/hotel-images" element={<HotelImagesPage />} />
                <Route path="/sellers" element={<SellersPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/laundry" element={<LaundryDeskPage />} />
                <Route path="/glam" element={<GlamDeskPage />} />
                <Route path="/diagnostics" element={<DiagnosticsDeskPage />} />
                <Route path="/food" element={<FoodDeskPage />} />
                <Route path="/delivery-agents" element={<DeliveryAgentsPage />} />
                <Route path="/shop-rider-pay" element={<Navigate to="/delivery-agents?tab=pay" replace />} />
                <Route path="/cod-handover" element={<VendorCodHandoverPage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
          <NativeAppBridge tabRoots={VENDOR_TAB_ROOTS} />
          <CookieNotice privacyTo="/legal/privacy" />
        </BrowserRouter>
      </AuthBoundTheme>
      </PlatformBrandProvider>
    </AuthProvider>
  );
}
