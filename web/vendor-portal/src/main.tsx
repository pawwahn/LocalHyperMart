import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyTheme } from '@hlm-theme';
import { injectGlobalStyles } from '@/shared/theme/globalStyles';
import { injectAppPolishStyles } from '../../shared/polish/injectAppPolish';
import './shared/vendorCommerceExperience.css';
import { AppRouter } from '@/app/AppRouter';
import { bootstrapNativeApp } from '@hlm-native';

injectGlobalStyles();
injectAppPolishStyles();
applyTheme({ mode: 'light', accent: 'forest' });
void bootstrapNativeApp({ statusBarColor: '#1B8B4C' });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppRouter />
  </StrictMode>,
);
