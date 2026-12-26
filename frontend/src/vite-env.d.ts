/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base path of the backend, default '/api' (proxied by Vite to 127.0.0.1:8000). */
  readonly VITE_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
