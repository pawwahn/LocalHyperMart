/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_KOYAKART_TIER?: string;
  readonly VITE_KOYAKART_SHELL?: 'hub' | 'agent';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
