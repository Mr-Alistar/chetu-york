// src/world/TerrainWater.ts
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { WATER_CONFIG } from "../core/config";
import type { WaterFeature } from "../geo/types";

/**
 * Plano de "suelo" de respaldo bajo las calles (se crea una sola vez). El
 * mundo ya no tiene límite fijo, así que este plano sigue al jugador (ver
 * `WorldManager.update`) en vez de quedarse fijo en un punto.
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

/**
 * Construye el agua de un chunk (la bahía, partida en celdas, y cuerpos de
 * agua menores) como una sola malla fundida: una celda de agua por llamada
 * de dibujo sería demasiadas con miles de celdas reales cargadas.
 */
export function buildWaterMeshes(waterFeatures: WaterFeature[]): THREE.Group {
  const group = new THREE.Group();
  group.name = "Water";

  const geometries = waterFeatures
    .filter((feature) => feature.footprint.length >= 3)
    .map((feature) => buildWaterGeometry(feature));

  if (geometries.length > 0) {
    const merged = mergeGeometries(geometries, false);
    const material = new THREE.MeshStandardMaterial({
      color: WATER_CONFIG.color,
      roughness: 0.3,
      metalness: 0.05,
      transparent: true,
      opacity: 0.9,
    });
    const mesh = new THREE.Mesh(merged, material);
    mesh.position.y = 0.02;
    mesh.receiveShadow = true;
    mesh.name = "Water_merged";
    group.add(mesh);
  }

  return group;
}

function buildWaterGeometry(feature: WaterFeature): THREE.BufferGeometry {
  const shape = new THREE.Shape(
    feature.footprint.map((point) => new THREE.Vector2(point.x, -point.z)),
  );
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}
