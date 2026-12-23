// src/world/ChunkManager.ts
import * as THREE from "three";
import { CHUNK_CONFIG } from "../core/config";
import type { AABB, LocalPoint } from "../geo/types";
import { fetchAreaData } from "../network/fetchArea";
import { buildRoads } from "./RoadBuilder";
import { buildWaterMeshes } from "./TerrainWater";

interface LoadedChunk {
  group: THREE.Group;
  aabbs: AABB[];
}

interface ChunkRef {
  cx: number;
  cz: number;
  key: string;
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

    // Agrupados por "anillo" (distancia al jugador) en vez de un pedido
    // HTTP por chunk: el navegador solo deja unas pocas conexiones a la vez
    // al mismo servidor, así que 25 pedidos de golpe (p. ej. recién
    // teletransportado a una zona nueva) se atascaban esperando turno. Un
    // solo pedido combinado por anillo baja eso a unos pocos (ver
    // `loadChunkBatch`), y el anillo 0 (el chunk donde está parado el
    // jugador) sigue llegando primero.
    const ringsByDistance = new Map<number, ChunkRef[]>();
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
        const ring = Math.max(Math.abs(dx), Math.abs(dz));
        const refs = ringsByDistance.get(ring) ?? [];
        refs.push({ cx, cz, key });
        ringsByDistance.set(ring, refs);
      }
    }

    Array.from(ringsByDistance.keys())
      .sort((a, b) => a - b)
      .forEach((ring) => {
        const refs = ringsByDistance.get(ring);
        if (refs) {
          chunkArray(refs, CHUNK_CONFIG.maxBatchSize).forEach((batch) => this.loadChunkBatch(batch));
        }
      });

    for (const [key, chunk] of this.loaded) {
      const [cx, cz] = parseChunkKey(key);
      const distance = Math.max(Math.abs(cx - centerCx), Math.abs(cz - centerCz));
      if (distance > keepRadius) {
        this.unloadChunk(key, chunk);
      }
    }
  }

  /** Pide de una sola vez el área que cubren todos estos chunks, y reparte el resultado entre ellos. */
  private async loadChunkBatch(refs: ChunkRef[]): Promise<void> {
    refs.forEach((ref) => this.pending.add(ref.key));
    const size = CHUNK_CONFIG.sizeMeters;
    const minCx = Math.min(...refs.map((ref) => ref.cx));
    const maxCx = Math.max(...refs.map((ref) => ref.cx));
    const minCz = Math.min(...refs.map((ref) => ref.cz));
    const maxCz = Math.max(...refs.map((ref) => ref.cz));

    try {
      const data = await fetchAreaData({
        minX: minCx * size,
        maxX: (maxCx + 1) * size,
        minZ: minCz * size,
        maxZ: (maxCz + 1) * size,
      });

      refs.forEach((ref) => {
        const bounds = {
          minX: ref.cx * size,
          maxX: (ref.cx + 1) * size,
          minZ: ref.cz * size,
          maxZ: (ref.cz + 1) * size,
        };
        const roads = data.roads.filter((road) => road.points.some((point) => within(point, bounds)));
        const water = data.water.filter((area) => area.footprint.some((point) => within(point, bounds)));

        const group = new THREE.Group();
        group.name = `Chunk_${ref.key}`;
        group.add(buildWaterMeshes(water));
        group.add(buildRoads(roads));

        this.group.add(group);
        this.loaded.set(ref.key, { group, aabbs: [] });
        this.retryAfter.delete(ref.key);
      });
    } catch (error) {
      console.error(`No se pudo cargar un lote de ${refs.length} chunk(s):`, error);
      refs.forEach((ref) => this.retryAfter.set(ref.key, performance.now() + CHUNK_CONFIG.retryDelayMs));
    } finally {
      refs.forEach((ref) => this.pending.delete(ref.key));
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

interface MeterBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function within(point: LocalPoint, bounds: MeterBounds): boolean {
  return point.x >= bounds.minX && point.x <= bounds.maxX && point.z >= bounds.minZ && point.z <= bounds.maxZ;
}

/** Parte un arreglo en trozos de a lo sumo `size` elementos, en orden. */
function chunkArray<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size));
  }
  return result;
}
