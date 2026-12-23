// src/world/ChunkManager.ts
import * as THREE from "three";
import { CHUNK_CONFIG } from "../core/config";
import type { AABB } from "../geo/types";
import { buildChunkCanvas } from "./ChunkTexture";

interface LoadedChunk {
  mesh: THREE.Mesh;
}

function chunkKey(cx: number, cz: number): string {
  return `${cx}_${cz}`;
}

function parseChunkKey(key: string): [number, number] {
  const [cx, cz] = key.split("_");
  return [Number(cx), Number(cz)];
}

/**
 * Carga y descarga chunks dinámicos del mundo alrededor del jugador: cada
 * uno es un plano texturizado con el mapa real (ver `ChunkTexture.ts`), que
 * se pide y se arma en vivo según hacia dónde camine (en cualquier parte
 * del mundo), sin depender de datos pre-generados de antemano.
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

    // Del chunk donde está parado el jugador hacia afuera (no en orden de
    // fila/columna): así, si hace falta cargar varios a la vez (p. ej.
    // recién teletransportado a una zona nueva), lo que rodea de inmediato
    // al jugador aparece primero.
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
      const canvas = await buildChunkCanvas(cx, cz);
      const size = CHUNK_CONFIG.sizeMeters;

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      // Sin esto, el suelo se ve borroso/estirado en cuanto se lo mira "de
      // frente" (en ángulo rasante, como mirar una calle hacia el
      // horizonte) en vez de desde arriba: el filtrado normal no alcanza
      // ahí, hace falta filtrado anisotrópico. three.js lo topa solo al
      // máximo que soporte la GPU, así que pedir 16 es seguro en cualquier
      // equipo.
      texture.anisotropy = 16;
      const geometry = new THREE.PlaneGeometry(size, size);
      geometry.rotateX(-Math.PI / 2);
      const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 1 });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `Chunk_${key}`;
      mesh.position.set((cx + 0.5) * size, 0, (cz + 0.5) * size);
      mesh.receiveShadow = true;

      this.group.add(mesh);
      this.loaded.set(key, { mesh });
      this.retryAfter.delete(key);
    } catch (error) {
      console.error(`No se pudo texturizar el chunk ${key}:`, error);
      this.retryAfter.set(key, performance.now() + CHUNK_CONFIG.retryDelayMs);
    } finally {
      this.pending.delete(key);
    }
  }

  private unloadChunk(key: string, chunk: LoadedChunk): void {
    this.group.remove(chunk.mesh);
    chunk.mesh.geometry.dispose();
    const materials = Array.isArray(chunk.mesh.material) ? chunk.mesh.material : [chunk.mesh.material];
    materials.forEach((material) => {
      if (material instanceof THREE.MeshStandardMaterial) {
        material.map?.dispose();
      }
      material.dispose();
    });
    this.loaded.delete(key);
  }

  /** Siempre vacío: el suelo de un chunk es una textura, no geometría sólida (ver historial). */
  getLoadedBuildingAABBs(): AABB[] {
    return [];
  }
}
