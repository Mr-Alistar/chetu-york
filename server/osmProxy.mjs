// server/osmProxy.mjs
//
// Sirve el mapa real (calles y agua de OpenStreetMap) para cualquier parte
// del mundo, en vivo, para que el cliente (ver `ChunkManager.ts`) pueda
// cargar chunks de cualquier lugar y no solo de Chetumal. Para no golpear
// a Overpass en cada pedido (y para que el juego siga sirviendo mapa aunque
// Overpass esté caído o lento), el área se parte en una rejilla fija de
// grados y cada celda se cachea en disco la primera vez que se pide.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(__dirname, "osm-cache");
fs.mkdirSync(CACHE_DIR, { recursive: true });
/** Dataset estático ya generado antes para Chetumal (ver README): sirve para no tener que volver a pedirle ESA área a Overpass. */
const STATIC_OVERVIEW_PATH = path.join(__dirname, "..", "public", "data", "chetumal", "overview.geojson");

/** Tamaño (grados) de cada celda de la rejilla de caché. ~300m en latitud. */
const GRID_DEG = 0.0027;
/**
 * Varios espejos públicos de Overpass (operados por distintos equipos, no
 * solo balanceo del mismo detrás de un DNS): el principal se satura seguido
 * fuera de Chetumal (ver README), así que cada intento rota al siguiente
 * espejo en vez de insistir en el mismo que ya está lleno.
 */
const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const USER_AGENT = "Chetumal3D/1.0 (mapa en vivo, uso dentro del propio juego)";
/** Una vuelta por todos los espejos; no se repite (ver por qué en `fetchCell`). */
const MAX_ATTEMPTS = OVERPASS_URLS.length;

/** En memoria: evita leer/escribir disco de más y deduplica pedidos simultáneos de la misma celda. */
const memoryCache = new Map();
const pendingFetches = new Map();

// Las llamadas a Overpass van en cola, con una pequeña espera entre ellas,
// para no parecer un abuso y evitar el 429 (rate limit) -- pero UNA cola
// POR ESPEJO, no una sola global: si no, un pedido de golpe de muchas
// celdas (p. ej. al teletransportarse a una zona nueva) formaba una fila
// larguísima donde cada celda podía tardar varios minutos en llegarle su
// turno, aunque los espejos mismos respondieran rápido. Con una cola por
// espejo, hasta `OVERPASS_URLS.length` celdas se atienden a la vez (cada
// una en un espejo distinto), sin pedirle más de una cosa a la vez a
// NINGÚN espejo en particular.
const mirrorQueues = new Map(OVERPASS_URLS.map((url) => [url, Promise.resolve()]));
function runQueuedOnMirror(mirrorUrl, task) {
  const queue = mirrorQueues.get(mirrorUrl) ?? Promise.resolve();
  const result = queue.then(task);
  mirrorQueues.set(
    mirrorUrl,
    result.then(
      () => new Promise((resolve) => setTimeout(resolve, 400)),
      () => new Promise((resolve) => setTimeout(resolve, 400)),
    ),
  );
  return result;
}

function cellKey(gx, gz) {
  return `${gx}_${gz}`;
}

function cellBounds(gx, gz) {
  return {
    west: gx * GRID_DEG,
    east: (gx + 1) * GRID_DEG,
    south: gz * GRID_DEG,
    north: (gz + 1) * GRID_DEG,
  };
}

async function queryOverpass(bounds, mirrorUrl) {
  const query = `[out:json][timeout:25];(way["highway"](${bounds.south},${bounds.west},${bounds.north},${bounds.east});way["natural"="water"](${bounds.south},${bounds.west},${bounds.north},${bounds.east});way["landuse"="reservoir"](${bounds.south},${bounds.west},${bounds.north},${bounds.east}););out geom;`;
  const response = await fetch(mirrorUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": USER_AGENT,
    },
    body: "data=" + encodeURIComponent(query),
    // Overpass a veces "acepta" la conexión pero nunca responde cuando está
    // saturado (en vez de dar 502 de una vez); sin este límite, una celda
    // colgada bloquearía la cola entera (ver `overpassQueue`) por mucho rato.
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error(`Overpass HTTP ${response.status}`);
  }
  const json = await response.json();
  return Array.isArray(json.elements) ? json.elements : [];
}

function elementToFeature(element) {
  const properties = element.tags ?? {};
  const geometry = (element.geometry ?? []).filter((point) => point);
  if (geometry.length < 2) {
    return null;
  }
  const coordinates = geometry.map((point) => [point.lon, point.lat]);
  if ("highway" in properties) {
    return {
      type: "Feature",
      id: `way_${element.id}`,
      properties,
      geometry: { type: "LineString", coordinates },
    };
  }
  if (properties.natural === "water" || properties.landuse === "reservoir") {
    return {
      type: "Feature",
      id: `way_${element.id}`,
      properties,
      geometry: { type: "Polygon", coordinates: [coordinates] },
    };
  }
  return null;
}

async function fetchCell(gx, gz) {
  const bounds = cellBounds(gx, gz);
  let lastError = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const mirrorUrl = OVERPASS_URLS[attempt - 1] ?? OVERPASS_URLS[0];
    try {
      const elements = await runQueuedOnMirror(mirrorUrl, () => queryOverpass(bounds, mirrorUrl));
      return elements.map(elementToFeature).filter((feature) => feature !== null);
    } catch (error) {
      lastError = error;
      console.error(`Overpass (${mirrorUrl}) falló en intento ${attempt}/${MAX_ATTEMPTS}:`, error.message);
    }
  }
  throw lastError ?? new Error("Overpass falló sin motivo claro");
}

/** Celda cacheada (disco, luego memoria), o la pide a Overpass si nunca se vio antes. */
async function getCell(gx, gz) {
  const key = cellKey(gx, gz);
  const cached = memoryCache.get(key);
  if (cached) {
    return cached;
  }

  const filePath = path.join(CACHE_DIR, `${key}.json`);
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const features = JSON.parse(raw);
    memoryCache.set(key, features);
    return features;
  } catch {
    // No hay caché en disco todavía: sigue abajo a pedirlo.
  }

  const pending = pendingFetches.get(key);
  if (pending) {
    return pending;
  }

  const fetchPromise = fetchCell(gx, gz)
    .then((features) => {
      memoryCache.set(key, features);
      fs.writeFile(filePath, JSON.stringify(features), (err) => {
        if (err) {
          console.error(`No se pudo guardar la celda de mapa ${key}:`, err);
        }
      });
      return features;
    })
    .finally(() => {
      pendingFetches.delete(key);
    });
  pendingFetches.set(key, fetchPromise);
  return fetchPromise;
}

/** Atiende `GET /osm/area?south=&north=&west=&east=` (grados): junta todas las celdas que ese área toca. */
export function handleOsmAreaRequest(url, res) {
  const south = Number(url.searchParams.get("south"));
  const north = Number(url.searchParams.get("north"));
  const west = Number(url.searchParams.get("west"));
  const east = Number(url.searchParams.get("east"));

  if (![south, north, west, east].every(Number.isFinite) || south >= north || west >= east) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Parámetros south/north/west/east inválidos" }));
    return;
  }

  const gx0 = Math.floor(west / GRID_DEG);
  const gx1 = Math.floor(east / GRID_DEG);
  const gz0 = Math.floor(south / GRID_DEG);
  const gz1 = Math.floor(north / GRID_DEG);

  const cellPromises = [];
  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      cellPromises.push(getCell(gx, gz));
    }
  }

  Promise.all(cellPromises)
    .then((cells) => {
      const seenIds = new Set();
      const features = [];
      cells.forEach((cellFeatures) => {
        cellFeatures.forEach((feature) => {
          if (seenIds.has(feature.id)) {
            return;
          }
          seenIds.add(feature.id);
          features.push(feature);
        });
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ type: "FeatureCollection", features }));
    })
    .catch((error) => {
      console.error("Error pidiendo el mapa a Overpass:", error);
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "No se pudo obtener el mapa de OpenStreetMap" }));
    });
}

function featureBounds(feature) {
  const coordinates =
    feature.geometry.type === "Polygon" ? feature.geometry.coordinates[0] : feature.geometry.coordinates;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  (coordinates ?? []).forEach(([lon, lat]) => {
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  });
  return { minLon, maxLon, minLat, maxLat };
}

/**
 * Si la caché está vacía (primera vez que se corre el servidor, o un
 * clon/deploy nuevo), precarga las celdas de Chetumal con el dataset
 * estático que ya se generó antes (ver README y el historial del
 * proyecto), para no depender de Overpass para el área que de verdad se
 * juega hoy; el resto del mundo sigue pidiéndose en vivo bajo demanda.
 */
function seedCacheFromStaticDataIfEmpty() {
  if (fs.readdirSync(CACHE_DIR).length > 0) {
    return;
  }
  let raw;
  try {
    raw = fs.readFileSync(STATIC_OVERVIEW_PATH, "utf8");
  } catch {
    return;
  }

  const collection = JSON.parse(raw);
  const buckets = new Map();
  let count = 0;
  collection.features.forEach((feature) => {
    const properties = feature.properties ?? {};
    const isRoad = feature.geometry.type === "LineString" && "highway" in properties;
    const isWater =
      feature.geometry.type === "Polygon" &&
      (properties.natural === "water" || properties.landuse === "reservoir");
    if (!isRoad && !isWater) {
      return;
    }
    const bounds = featureBounds(feature);
    const gx0 = Math.floor(bounds.minLon / GRID_DEG);
    const gx1 = Math.floor(bounds.maxLon / GRID_DEG);
    const gz0 = Math.floor(bounds.minLat / GRID_DEG);
    const gz1 = Math.floor(bounds.maxLat / GRID_DEG);
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const key = cellKey(gx, gz);
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = [];
          buckets.set(key, bucket);
        }
        bucket.push(feature);
      }
    }
    count++;
  });

  buckets.forEach((features, key) => {
    fs.writeFileSync(path.join(CACHE_DIR, `${key}.json`), JSON.stringify(features));
  });
  console.log(
    `Mapa de Chetumal precargado en caché: ${count} elemento(s) en ${buckets.size} celda(s) (sin pedirle nada a Overpass).`,
  );
}

seedCacheFromStaticDataIfEmpty();
