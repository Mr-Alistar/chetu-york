// src/network/apiBase.ts
import { NETWORK_CONFIG } from "../core/config";

/**
 * URL base (sin slash final) del servidor backend (el mismo de
 * `NetworkClient`, ver ese archivo) para pedirle datos en vivo, como el
 * mapa real de OpenStreetMap por chunk. Si el cliente y el servidor están
 * en dominios distintos, se reusa `VITE_WS_URL` (cambiando `ws(s)://` por
 * `http(s)://`); si no, se asume que el servidor corre en el mismo host en
 * el puerto de `NETWORK_CONFIG`.
 */
export function getApiBaseUrl(): string {
  const configuredWsUrl = import.meta.env.VITE_WS_URL as string | undefined;
  if (configuredWsUrl) {
    return configuredWsUrl.replace(/^ws/, "http");
  }
  return `http://${window.location.hostname}:${NETWORK_CONFIG.port}`;
}
