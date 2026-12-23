// src/world/ChunkTexture.ts
//
// Construye, para un chunk del mundo 3D, una textura compuesta a partir de
// teselas reales de OpenStreetMap (las mismas que usa el minimapa, ver
// `MiniMap.ts` y `src/geo/webMercator.ts`): el "suelo" de cada chunk es
// literalmente el mapa real visto desde arriba, en vez de calles/agua
// dibujadas a mano a partir de datos de Overpass. Esto saca a Overpass por
// completo de la ecuación para que el mundo se vea: las teselas ya existen,
// pre-renderizadas, para todo el planeta, así que cargar una zona nueva es
// tan rápido y confiable como ya lo era el minimapa.
import { CHUNK_CONFIG, TILE_CONFIG } from "../core/config";
import { unprojectToLatLon } from "../geo/projection";
import { idealZoomForMetersPerPixel, latLonToWorldPixel, TILE_SIZE } from "../geo/webMercator";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function tileUrl(zoom: number, x: number, y: number): string {
  return TILE_CONFIG.urlTemplate
    .replace("{z}", String(zoom))
    .replace("{x}", String(x))
    .replace("{y}", String(y));
}

function loadTileImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`No se pudo cargar la tesela ${url}`));
    image.src = url;
  });
}

/**
 * Compone en un canvas la(s) tesela(s) que cubren el área de un chunk
 * (`cx`, `cz`), a la resolución configurada (`CHUNK_CONFIG.texturePx`). Si
 * alguna tesela falla, esa zona del canvas queda en blanco (color de fondo)
 * en vez de hacer fallar el chunk entero.
 */
export async function buildChunkCanvas(cx: number, cz: number): Promise<HTMLCanvasElement> {
  const size = CHUNK_CONFIG.sizeMeters;
  const centerLatLon = unprojectToLatLon((cx + 0.5) * size, (cz + 0.5) * size);
  const texturePx = CHUNK_CONFIG.texturePx;
  const desiredMetersPerPixel = size / texturePx;
  const idealZoom = idealZoomForMetersPerPixel(centerLatLon.lat, desiredMetersPerPixel);
  // `ceil` (no `round`): así `drawScale` nunca es mayor a 1 — siempre se
  // achica una tesela de más detalle en vez de agrandar una de menos (eso
  // sí se nota borroso, sobre todo de cerca, mirando el suelo casi al ras).
  const zoom = Math.ceil(clamp(idealZoom, TILE_CONFIG.minZoom, TILE_CONFIG.maxZoom));
  const drawScale = 2 ** (idealZoom - zoom);
  const centerWorldPx = latLonToWorldPixel(centerLatLon.lat, centerLatLon.lon, zoom);
  const tilesAcross = 2 ** zoom;

  const originWorldPxX = centerWorldPx.x - texturePx / 2 / drawScale;
  const originWorldPxY = centerWorldPx.y - texturePx / 2 / drawScale;
  const minTileX = Math.floor(originWorldPxX / TILE_SIZE);
  const minTileY = Math.floor(originWorldPxY / TILE_SIZE);
  const maxTileX = Math.floor((originWorldPxX + texturePx / drawScale) / TILE_SIZE);
  const maxTileY = Math.floor((originWorldPxY + texturePx / drawScale) / TILE_SIZE);

  const requests: Array<{ screenX: number; screenY: number; promise: Promise<HTMLImageElement> }> = [];
  for (let ty = minTileY; ty <= maxTileY; ty++) {
    if (ty < 0 || ty >= tilesAcross) {
      continue;
    }
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      const wrappedTx = ((tx % tilesAcross) + tilesAcross) % tilesAcross;
      const screenX = texturePx / 2 + (tx * TILE_SIZE - centerWorldPx.x) * drawScale;
      const screenY = texturePx / 2 + (ty * TILE_SIZE - centerWorldPx.y) * drawScale;
      requests.push({ screenX, screenY, promise: loadTileImage(tileUrl(zoom, wrappedTx, ty)) });
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = texturePx;
  canvas.height = texturePx;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("No se pudo obtener el contexto 2D para la textura del chunk.");
  }
  ctx.fillStyle = "#e8e2d4";
  ctx.fillRect(0, 0, texturePx, texturePx);

  const tileSpan = TILE_SIZE * drawScale;
  const results = await Promise.allSettled(requests.map((request) => request.promise));
  let anyLoaded = false;
  results.forEach((result, index) => {
    if (result.status !== "fulfilled") {
      return;
    }
    anyLoaded = true;
    const request = requests[index];
    if (request) {
      ctx.drawImage(result.value, request.screenX, request.screenY, tileSpan, tileSpan);
    }
  });

  if (!anyLoaded && requests.length > 0) {
    throw new Error("Ninguna tesela del chunk pudo cargarse.");
  }

  return canvas;
}
