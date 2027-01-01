/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_KOYAKART_TIER?: string;
  readonly VITE_OPS_PORTAL_URL?: string;
  readonly VITE_OPS_PORTAL_APK_URL?: string;
  readonly VITE_OPS_PORTAL_STORE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
