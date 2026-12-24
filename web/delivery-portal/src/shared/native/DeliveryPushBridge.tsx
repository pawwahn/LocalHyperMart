import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { pushDeepLinkPath, registerNativePush } from '@hlm-native';
import { useAuth } from '@/shared/auth/AuthContext';

/** Registers FCM for hub admin, delivery agents, and hire-driver apps on native Android. */
export function DeliveryPushBridge() {
  const { session, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const token = session?.accessToken;
    const role = session?.portalRole;
    if (!isAuthenticated || !token) {
      return;
    }
    const portalRole = role;
    if (role === 'HUB_ADMIN') {
      void registerNativePush({
        accessToken: token,
        appType: 'HUB',
        onNotificationOpen: (data) => {
          navigate(pushDeepLinkPath('HUB', data.eventCode, data.orderId));
        },
      });
      return;
    }
    if (role !== 'DELIVERY_AGENT' && role !== 'HIRE_DRIVER' && role !== 'SERVICE_TECHNICIAN') {
      return;
    }
    void registerNativePush({
      accessToken: token,
      appType: 'DELIVERY',
      onNotificationOpen: (data) => {
        navigate(pushDeepLinkPath('DELIVERY', data.eventCode, data.orderId, portalRole));
      },
    });
  }, [isAuthenticated, navigate, session?.accessToken, session?.portalRole]);

  return null;
}