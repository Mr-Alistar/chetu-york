// src/geo/projection.ts
import { MAP_ORIGIN } from "../core/config";
import type { LocalPoint } from "./types";

const METERS_PER_DEGREE_LAT = 111_320;
const METERS_PER_DEGREE_LON =
  METERS_PER_DEGREE_LAT * Math.cos((MAP_ORIGIN.lat * Math.PI) / 180);

/**
 * Proyecta coordenadas lat/lon (grados) a metros locales sobre un plano
 * equirectangular centrado en `MAP_ORIGIN`. X crece hacia el este, Z hacia
 * el sur, de forma que 1 unidad de Three.js equivale a 1 metro.
 */
export function projectLatLon(lat: number, lon: number): LocalPoint {
  const x = (lon - MAP_ORIGIN.lon) * METERS_PER_DEGREE_LON;
  const z = (MAP_ORIGIN.lat - lat) * METERS_PER_DEGREE_LAT;
  return { x, z };
}

/** Inversa de `projectLatLon`: de metros locales de vuelta a lat/lon (grados). */
export function unprojectToLatLon(x: number, z: number): { lat: number; lon: number } {
  const lon = x / METERS_PER_DEGREE_LON + MAP_ORIGIN.lon;
  const lat = MAP_ORIGIN.lat - z / METERS_PER_DEGREE_LAT;
  return { lat, lon };
}
