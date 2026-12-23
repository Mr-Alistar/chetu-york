// src/network/fetchArea.ts
import { CHUNK_CONFIG } from "../core/config";
import { parseWorldData } from "../geo/OsmLoader";
import { unprojectToLatLon } from "../geo/projection";
import type { WorldData } from "../geo/types";
import { getApiBaseUrl } from "./apiBase";

export interface WorldBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Pide al servidor las calles y el agua reales (OpenStreetMap) de un área
 * arbitraria del mundo, dada en metros locales (no solo por chunk): la usan
 * tanto `ChunkManager` (chunks alrededor del jugador) como el minimapa
 * (área visible en la vista expandida, que puede estar lejos de donde el
 * jugador ya caminó).
 */
export async function fetchAreaData(bounds: WorldBounds): Promise<WorldData> {
  const north = unprojectToLatLon(0, bounds.minZ).lat;
  const south = unprojectToLatLon(0, bounds.maxZ).lat;
  const west = unprojectToLatLon(bounds.minX, 0).lon;
  const east = unprojectToLatLon(bounds.maxX, 0).lon;

  const url = new URL(CHUNK_CONFIG.areaPath, getApiBaseUrl());
  url.searchParams.set("south", String(south));
  url.searchParams.set("north", String(north));
  url.searchParams.set("west", String(west));
  url.searchParams.set("east", String(east));

  const response = await fetch(url, { signal: AbortSignal.timeout(CHUNK_CONFIG.fetchTimeoutMs) });
  if (!response.ok) {
    throw new Error(`No se pudo cargar el área del mapa (${response.status})`);
  }
  const collection = await response.json();
  return parseWorldData(collection);
}
