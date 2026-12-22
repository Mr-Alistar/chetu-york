/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * URL completa (con protocolo, `ws://` o `wss://`) del servidor
   * multijugador, para cuando el cliente se aloja en un dominio distinto
   * al del servidor. Si no se define, se usa el mismo host de la página
   * (modo LAN de siempre).
   */
  readonly VITE_WS_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
