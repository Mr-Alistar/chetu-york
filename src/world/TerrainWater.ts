// src/world/TerrainWater.ts
import * as THREE from "three";
import { WATER_CONFIG } from "../core/config";

/**
 * Plano de "suelo" de respaldo bajo los chunks (se crea una sola vez,
 * apenas se nota por debajo de sus texturas; sirve de resguardo mientras
 * un chunk nuevo todavía se está cargando). El mundo ya no tiene límite
 * fijo, así que este plano sigue al jugador (ver `WorldManager.update`) en
 * vez de quedarse fijo en un punto.
 */
export function buildGroundPlane(): THREE.Mesh {
  const size = WATER_CONFIG.groundPlaneSizeM;
  const geometry = new THREE.PlaneGeometry(size, size);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.MeshStandardMaterial({
    color: WATER_CONFIG.groundColor,
    roughness: 0.95,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = -0.02;
  mesh.receiveShadow = true;
  mesh.name = "Ground";
  return mesh;
}
