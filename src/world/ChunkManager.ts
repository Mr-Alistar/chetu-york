// src/world/ChunkManager.ts
import * as THREE from "three";
import { CHUNK_CONFIG } from "../core/config";
import type { AABB } from "../geo/types";
import { fetchAreaData } from "../network/fetchArea";
import { buildRoads } from "./RoadBuilder";
import { buildWaterMeshes } from "./TerrainWater";

interface LoadedChunk {
  group: THREE.Group;
  aabbs: AABB[];
}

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

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "Chunks";
  }

  /** Carga los chunks cercanos al jugador y descarga los que quedaron lejos. */
  update(playerX: number, playerZ: number): void {
    const centerCx = Math.floor(playerX / CHUNK_CONFIG.sizeMeters);
    const centerCz = Math.floor(playerZ / CHUNK_CONFIG.sizeMeters);
    const loadRadius = CHUNK_CONFIG.loadRadiusChunks;
    const keepRadius = loadRadius + CHUNK_CONFIG.unloadMarginChunks;
    const now = performance.now();

    // Pedidos del chunk donde está parado el jugador hacia afuera (no en
    // orden de fila/columna): así, si hay varios por cargar a la vez (p.
    // ej. recién teletransportado a una zona nueva), lo que rodea de
    // inmediato al jugador llega primero en vez de esperar su turno detrás
    // de chunks más lejanos que da la casualidad que se piden antes.
    const offsets: Array<[number, number]> = [];
    for (let dz = -loadRadius; dz <= loadRadius; dz++) {
      for (let dx = -loadRadius; dx <= loadRadius; dx++) {
        offsets.push([dx, dz]);
      }
    }
    offsets.sort(([ax, az], [bx, bz]) => Math.hypot(ax, az) - Math.hypot(bx, bz));

    for (const [dx, dz] of offsets) {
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
function fetchChunkData(cx: number, cz: number) {
  const size = CHUNK_CONFIG.sizeMeters;
  return fetchAreaData({
    minX: cx * size,
    maxX: (cx + 1) * size,
    minZ: cz * size,
    maxZ: (cz + 1) * size,
  });
}
