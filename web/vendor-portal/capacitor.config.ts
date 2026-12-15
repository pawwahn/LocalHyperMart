import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Vendor portal in APK (webDir: dist). Web dev unchanged via Vite proxy.
 * Store builds stay HTTPS. Flip cleartext only for a local HTTP APK you will not upload.
 */
const config: CapacitorConfig = {
  appId: 'com.koyakart.vendor',
  appName: 'KoyaKart Vendor',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#1B8B4C',
  },
  plugins: {
    App: {
      disableBackButtonHandler: true,
    },
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#1B8B4C',
      showSpinner: false,
      launchFadeOutDuration: 220,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#1B8B4C',
    },
    Keyboard: {
      resize: 'native',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
