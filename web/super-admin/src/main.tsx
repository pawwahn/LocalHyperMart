import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyStoredTheme } from '@hlm-theme';
import { injectGlobalStyles } from '@/shared/theme/globalStyles';
import { injectAppPolishStyles } from '../../shared/polish/injectAppPolish';
import { AppRouter } from '@/app/AppRouter';

injectGlobalStyles();
injectAppPolishStyles();
applyStoredTheme('hlm.koyakart.superadmin.theme', 'forest');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppRouter />
  </StrictMode>,
);
