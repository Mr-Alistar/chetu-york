// src/world/WorldManager.ts
import * as THREE from "three";
import type { BlockCollider, RoadFeature, WaterFeature } from "../geo/types";
import { ChunkManager } from "./ChunkManager";
import { buildProps } from "./PropsBuilder";
import { buildGroundPlane } from "./TerrainWater";

export interface MovementResult {
  x: number;
  z: number;
}

/** Margen (metros) para decidir que ya se está "parado encima" de un bloque y no chocando contra su costado. */
const STEP_CLEARANCE = 0.05;

/**
 * Terreno base (fijo) + chunks dinámicos del mapa real de Chetumal que se
 * cargan y descargan según la posición del jugador. Resuelve colisiones
 * simples AABB contra los edificios actualmente cargados (siempre
 * sólidos, a cualquier altura) y, si se conecta una fuente extra (ver
 * `setExtraColliders`, usado por `BuildManager`), también contra los
 * bloques construidos: a diferencia de un edificio, un bloque se puede
 * saltar por encima y pararse ahí (ver `getGroundHeightAt`).
 */
export class WorldManager {
  readonly group: THREE.Group;
  private readonly chunks: ChunkManager;
  private readonly groundMesh: THREE.Mesh;
  private extraCollidersProvider: (() => BlockCollider[]) | null = null;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "World";
    this.groundMesh = buildGroundPlane();
    this.group.add(this.groundMesh);
    this.group.add(buildProps());

    this.chunks = new ChunkManager();
    this.group.add(this.chunks.group);
  }

  /** Avisa con las calles/agua de cada chunk recién cargado (lo usa el minimapa para ir completando lo explorado). */
  setOnChunkData(handler: (roads: RoadFeature[], water: WaterFeature[]) => void): void {
    this.chunks.setOnChunkData(handler);
  }

  /** Carga/descarga chunks alrededor del jugador. Llamar una vez por frame. */
  update(playerX: number, playerZ: number): void {
    this.chunks.update(playerX, playerZ);
    // El mundo ya no tiene límite fijo, así que el plano de suelo de
    // respaldo sigue al jugador en vez de quedarse fijo en un punto.
    this.groundMesh.position.x = playerX;
    this.groundMesh.position.z = playerZ;
  }

  /** Agrega otra fuente de colisionables (p. ej. los bloques construidos). */
  setExtraColliders(provider: () => BlockCollider[]): void {
    this.extraCollidersProvider = provider;
  }

  /** Altura del "suelo" en (x, z): 0 normalmente, o la parte de arriba de un bloque si hay uno ahí debajo. */
  getGroundHeightAt(x: number, z: number, radius: number): number {
    const blocks = this.extraCollidersProvider?.() ?? [];
    let ground = 0;
    for (const block of blocks) {
      const within =
        x >= block.minX - radius && x <= block.maxX + radius && z >= block.minZ - radius && z <= block.maxZ + radius;
      if (within && block.maxY > ground) {
        ground = block.maxY;
      }
    }
    return ground;
  }

  resolveMovement(
    currentX: number,
    currentY: number,
    currentZ: number,
    deltaX: number,
    deltaZ: number,
    radius: number,
  ): MovementResult {
    const buildingAabbs = this.chunks.getLoadedBuildingAABBs();
    const blocks = this.extraCollidersProvider?.() ?? [];

    const collidesAt = (x: number, z: number): boolean => {
      const hitsBuilding = buildingAabbs.some(
        (aabb) =>
          x >= aabb.minX - radius &&
          x <= aabb.maxX + radius &&
          z >= aabb.minZ - radius &&
          z <= aabb.maxZ + radius,
      );
      if (hitsBuilding) {
        return true;
      }
      // Un bloque solo bloquea el paso de lado; si ya se está parado
      // encima (o saltando por encima), se puede caminar sobre él.
      return blocks.some(
        (block) =>
          x >= block.minX - radius &&
          x <= block.maxX + radius &&
          z >= block.minZ - radius &&
          z <= block.maxZ + radius &&
          currentY < block.maxY - STEP_CLEARANCE,
      );
    };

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

    return { x, z };
  }
}
