import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { pushDeepLinkPath, registerNativePush } from '@hlm-native';
import { useAuth } from '@/shared/auth/AuthContext';

export function VendorPushBridge() {
  const { session, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const token = session?.accessToken;
    if (!isAuthenticated || !token) {
      return;
    }
    void registerNativePush({
      accessToken: token,
      appType: 'VENDOR',
      onNotificationOpen: (data) => {
        const path = pushDeepLinkPath('VENDOR', data.eventCode, data.orderId);
        navigate(path);
      },
    });
  }, [isAuthenticated, navigate, session?.accessToken]);

  return null;
}