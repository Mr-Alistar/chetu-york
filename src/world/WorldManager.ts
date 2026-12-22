// src/world/WorldManager.ts
import * as THREE from "three";
import { MAP_HALF_EXTENT_M } from "../core/config";
import type { WorldData } from "../geo/types";
import { ChunkManager } from "./ChunkManager";
import { buildProps } from "./PropsBuilder";
import { buildGroundPlane } from "./TerrainWater";

export interface MovementResult {
  x: number;
  z: number;
}

/**
 * Terreno base (fijo) + chunks dinámicos del mapa real de Chetumal que se
 * cargan y descargan según la posición del jugador. Resuelve colisiones
 * simples AABB contra los edificios actualmente cargados.
 */
export class WorldManager {
  readonly group: THREE.Group;
  private readonly chunks: ChunkManager;
  private readonly halfExtent = MAP_HALF_EXTENT_M;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "World";
    this.group.add(buildGroundPlane());
    this.group.add(buildProps());

    this.chunks = new ChunkManager();
    this.group.add(this.chunks.group);
  }

  /** Carga el manifest de chunks disponibles; debe esperarse antes de `update`. */
  async init(): Promise<void> {
    await this.chunks.init();
  }

  /** Carga/descarga chunks alrededor del jugador. Llamar una vez por frame. */
  update(playerX: number, playerZ: number): void {
    this.chunks.update(playerX, playerZ);
  }

  /** Features de los chunks actualmente cargados, para el minimapa. */
  getLoadedWorldData(): WorldData {
    return this.chunks.getLoadedWorldData();
  }

  resolveMovement(
    currentX: number,
    currentZ: number,
    deltaX: number,
    deltaZ: number,
    radius: number,
  ): MovementResult {
    const aabbs = this.chunks.getLoadedBuildingAABBs();
    const collidesAt = (x: number, z: number): boolean =>
      aabbs.some(
        (aabb) =>
          x >= aabb.minX - radius &&
          x <= aabb.maxX + radius &&
          z >= aabb.minZ - radius &&
          z <= aabb.maxZ + radius,
      );

    let x = currentX;
    let z = currentZ;

    const candidateX = x + deltaX;
    if (!collidesAt(candidateX, z)) {
      x = candidateX;
    }

    const candidateZ = z + deltaZ;
    if (!collidesAt(x, candidateZ)) {
      z = candidateZ;
    }

    const limit = this.halfExtent - radius;
    x = THREE.MathUtils.clamp(x, -limit, limit);
    z = THREE.MathUtils.clamp(z, -limit, limit);

    return { x, z };
  }
}
