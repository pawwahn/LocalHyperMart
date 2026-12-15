import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Bundles the built shop into the APK (webDir: dist).
 * Do not set server.url in production — that loads a website and feels slow.
 *
 * Store builds must stay HTTPS. For a local HTTP APK only, set cleartext and
 * allowMixedContent back to true and do not upload that build.
 */
const config: CapacitorConfig = {
  appId: 'com.koyakart.buyer',
  appName: 'KoyaKart',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#009111',
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    App: {
      disableBackButtonHandler: true,
    },
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#009111',
      showSpinner: false,
      launchFadeOutDuration: 220,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#009111',
    },
    Keyboard: {
      resize: 'native',
      resizeOnFullScreen: true,
    },
  },
};

export default config;
