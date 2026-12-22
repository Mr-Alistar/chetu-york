// src/world/ChunkManager.ts
import * as THREE from "three";
import { CHUNK_CONFIG } from "../core/config";
import { loadWorldData } from "../geo/OsmLoader";
import type { AABB, WorldData } from "../geo/types";
import { buildBuildings } from "./BuildingBuilder";
import { buildRoads } from "./RoadBuilder";
import { buildWaterMeshes } from "./TerrainWater";

interface LoadedChunk {
  group: THREE.Group;
  aabbs: AABB[];
  data: WorldData;
}

interface ChunkManifest {
  chunks: [number, number][];
}

function chunkKey(cx: number, cz: number): string {
  return `${cx}_${cz}`;
}

function parseChunkKey(key: string): [number, number] {
  const [cx, cz] = key.split("_");
  return [Number(cx), Number(cz)];
}

/**
 * Carga y descarga chunks estáticos del mapa real de Chetumal alrededor del
 * jugador, para poder recorrer una ciudad grande sin tener todo el mapa en
 * memoria ni en la escena a la vez: el mundo se "amplía" conforme camina.
 */
export class ChunkManager {
  readonly group: THREE.Group;

  private readonly availableChunks = new Set<string>();
  private readonly loaded = new Map<string, LoadedChunk>();
  private readonly pending = new Set<string>();
  private manifestReady = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "Chunks";
  }

  async init(): Promise<void> {
    const response = await fetch(CHUNK_CONFIG.manifestUrl);
    if (!response.ok) {
      throw new Error(`No se pudo cargar el manifest de chunks: ${response.status}`);
    }
    const manifest = (await response.json()) as ChunkManifest;
    manifest.chunks.forEach(([cx, cz]) => this.availableChunks.add(chunkKey(cx, cz)));
    this.manifestReady = true;
  }

  /** Carga los chunks cercanos al jugador y descarga los que quedaron lejos. */
  update(playerX: number, playerZ: number): void {
    if (!this.manifestReady) {
      return;
    }

    const centerCx = Math.floor(playerX / CHUNK_CONFIG.sizeMeters);
    const centerCz = Math.floor(playerZ / CHUNK_CONFIG.sizeMeters);
    const loadRadius = CHUNK_CONFIG.loadRadiusChunks;
    const keepRadius = loadRadius + CHUNK_CONFIG.unloadMarginChunks;

    for (let dz = -loadRadius; dz <= loadRadius; dz++) {
      for (let dx = -loadRadius; dx <= loadRadius; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const key = chunkKey(cx, cz);
        if (!this.availableChunks.has(key) || this.loaded.has(key) || this.pending.has(key)) {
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
      const data = await loadWorldData(CHUNK_CONFIG.chunkUrl(cx, cz));

      const group = new THREE.Group();
      group.name = `Chunk_${key}`;
      group.add(buildWaterMeshes(data.water));
      group.add(buildRoads(data.roads));
      const { group: buildingsGroup, aabbs } = buildBuildings(data.buildings);
      group.add(buildingsGroup);

      this.group.add(group);
      this.loaded.set(key, { group, aabbs, data });
    } catch (error) {
      console.error(`No se pudo cargar el chunk ${key}:`, error);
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

  /** AABB de los edificios de los chunks cargados, para resolver colisiones. */
  getLoadedBuildingAABBs(): AABB[] {
    const all: AABB[] = [];
    this.loaded.forEach((chunk) => all.push(...chunk.aabbs));
    return all;
  }

  /** Features crudas de los chunks cargados, usadas por el minimapa. */
  getLoadedWorldData(): WorldData {
    const roads: WorldData["roads"] = [];
    const buildings: WorldData["buildings"] = [];
    const water: WorldData["water"] = [];
    this.loaded.forEach((chunk) => {
      roads.push(...chunk.data.roads);
      buildings.push(...chunk.data.buildings);
      water.push(...chunk.data.water);
    });
    return { roads, buildings, water };
  }
}
