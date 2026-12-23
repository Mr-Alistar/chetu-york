// src/world/ChunkManager.ts
import * as THREE from "three";
import { CHUNK_CONFIG } from "../core/config";
import { parseWorldData } from "../geo/OsmLoader";
import { unprojectToLatLon } from "../geo/projection";
import type { AABB, RoadFeature, WaterFeature, WorldData } from "../geo/types";
import { getApiBaseUrl } from "../network/apiBase";
import { buildRoads } from "./RoadBuilder";
import { buildWaterMeshes } from "./TerrainWater";

interface LoadedChunk {
  group: THREE.Group;
  aabbs: AABB[];
}

export type ChunkDataHandler = (roads: RoadFeature[], water: WaterFeature[]) => void;

function chunkKey(cx: number, cz: number): string {
  return `${cx}_${cz}`;
}

function parseChunkKey(key: string): [number, number] {
  const [cx, cz] = key.split("_");
  return [Number(cx), Number(cz)];
}

/**
 * Carga y descarga chunks dinámicos del mapa real (calles y agua de
 * OpenStreetMap) alrededor del jugador, pidiéndolos en vivo al servidor
 * (ver `server/index.mjs`, que a su vez los cachea en disco): el mundo se
 * "amplía" conforme camina, en cualquier parte, sin depender de datos
 * pre-generados de antemano.
 */
export class ChunkManager {
  readonly group: THREE.Group;

  private readonly loaded = new Map<string, LoadedChunk>();
  private readonly pending = new Set<string>();
  private readonly retryAfter = new Map<string, number>();
  private onChunkData: ChunkDataHandler | null = null;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "Chunks";
  }

  /** Se llama con las calles/agua de cada chunk recién cargado (lo usa el minimapa). */
  setOnChunkData(handler: ChunkDataHandler): void {
    this.onChunkData = handler;
  }

  /** Carga los chunks cercanos al jugador y descarga los que quedaron lejos. */
  update(playerX: number, playerZ: number): void {
    const centerCx = Math.floor(playerX / CHUNK_CONFIG.sizeMeters);
    const centerCz = Math.floor(playerZ / CHUNK_CONFIG.sizeMeters);
    const loadRadius = CHUNK_CONFIG.loadRadiusChunks;
    const keepRadius = loadRadius + CHUNK_CONFIG.unloadMarginChunks;
    const now = performance.now();

    for (let dz = -loadRadius; dz <= loadRadius; dz++) {
      for (let dx = -loadRadius; dx <= loadRadius; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const key = chunkKey(cx, cz);
        if (this.loaded.has(key) || this.pending.has(key)) {
          continue;
        }
        const retryAt = this.retryAfter.get(key);
        if (retryAt !== undefined && now < retryAt) {
          continue;
        }
        this.loadChunk(cx, cz, key);
      }
    }

    for (const [key, chunk] of this.loaded) {
      const [cx, cz] = parseChunkKey(key);
      const distance = Math.max(Math.abs(cx - centerCx), Math.abs(cz - centerCz));
      if (distance > keepRadius) {
        this.unloadChunk(key, chunk);
      }
    }
  }

  private async loadChunk(cx: number, cz: number, key: string): Promise<void> {
    this.pending.add(key);
    try {
      const data = await fetchChunkData(cx, cz);

      const group = new THREE.Group();
      group.name = `Chunk_${key}`;
      group.add(buildWaterMeshes(data.water));
      group.add(buildRoads(data.roads));

      this.group.add(group);
      this.loaded.set(key, { group, aabbs: [] });
      this.retryAfter.delete(key);
      this.onChunkData?.(data.roads, data.water);
    } catch (error) {
      console.error(`No se pudo cargar el chunk ${key}:`, error);
      this.retryAfter.set(key, performance.now() + CHUNK_CONFIG.retryDelayMs);
    } finally {
      this.pending.delete(key);
    }
  }

  private unloadChunk(key: string, chunk: LoadedChunk): void {
    this.group.remove(chunk.group);
    chunk.group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) {
        return;
      }
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    });
    this.loaded.delete(key);
  }

  /** Por ahora siempre vacío (los edificios ya no se renderizan, ver historial). */
  getLoadedBuildingAABBs(): AABB[] {
    const all: AABB[] = [];
    for (const chunk of this.loaded.values()) {
      all.push(...chunk.aabbs);
    }
    return all;
  }
}

/** Pide al servidor las calles y el agua reales (OpenStreetMap) del área de un chunk. */
async function fetchChunkData(cx: number, cz: number): Promise<WorldData> {
  const size = CHUNK_CONFIG.sizeMeters;
  const north = unprojectToLatLon(0, cz * size).lat;
  const south = unprojectToLatLon(0, (cz + 1) * size).lat;
  const west = unprojectToLatLon(cx * size, 0).lon;
  const east = unprojectToLatLon((cx + 1) * size, 0).lon;

  const url = new URL(CHUNK_CONFIG.areaPath, getApiBaseUrl());
  url.searchParams.set("south", String(south));
  url.searchParams.set("north", String(north));
  url.searchParams.set("west", String(west));
  url.searchParams.set("east", String(east));

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`No se pudo cargar el área del mapa (${response.status})`);
  }
  const collection = await response.json();
  return parseWorldData(collection);
}
