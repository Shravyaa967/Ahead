/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FLAGSMITH_ENVIRONMENT_KEY?: string;
  readonly VITE_FLAGSMITH_API_URL?: string;
  readonly VITE_FLAGSMITH_EVENTS_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
