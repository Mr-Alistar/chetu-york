// src/geo/webMercator.ts
//
// Proyección de Mercator estándar (la que usan los proveedores de teselas
// tipo Google Maps/OpenStreetMap/CARTO, no la misma que `projection.ts`, que
// es un plano tangente simple centrado en Chetumal para el mundo 3D): la usa
// el minimapa (`MiniMap.ts`) para ubicar y dibujar las imágenes de mapa real
// ya renderizadas, en vez de dibujar calles a mano.

/** Lado (px) de una tesela estándar. */
export const TILE_SIZE = 256;

/** Metros por pixel de una tesela a un zoom entero dado, en cierta latitud. */
export function metersPerPixelAtZoom(lat: number, zoom: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

/** Zoom (fraccional, sin redondear) que haría falta para lograr ese tanto de metros por pixel en esa latitud. */
export function idealZoomForMetersPerPixel(lat: number, metersPerPixel: number): number {
  return Math.log2((156543.03392 * Math.cos((lat * Math.PI) / 180)) / metersPerPixel);
}

/** Lat/lon (grados) a "pixeles del mundo" en un zoom entero (0,0 = esquina noroeste del mapa). */
export function latLonToWorldPixel(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const x = ((lon + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

/** Inversa de `latLonToWorldPixel`. */
export function worldPixelToLatLon(x: number, y: number, zoom: number): { lat: number; lon: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const lon = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return { lat, lon };
}
