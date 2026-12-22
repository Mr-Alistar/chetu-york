// src/world/TerrainWater.ts
import * as THREE from "three";
import { MAP_HALF_EXTENT_M, WATER_CONFIG } from "../core/config";
import type { WaterFeature } from "../geo/types";

/** Plano de suelo único para todo el mundo jugable (se crea una sola vez). */
export function buildGroundPlane(): THREE.Mesh {
  const size = MAP_HALF_EXTENT_M * 2;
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

/** Construye las mallas de agua de un chunk (la bahía y cuerpos de agua menores). */
export function buildWaterMeshes(waterFeatures: WaterFeature[]): THREE.Group {
  const group = new THREE.Group();
  group.name = "Water";

  waterFeatures.forEach((feature) => {
    const mesh = buildWaterMesh(feature);
    if (mesh) {
      group.add(mesh);
    }
  });

  return group;
}

function buildWaterMesh(feature: WaterFeature): THREE.Mesh | null {
  if (feature.footprint.length < 3) {
    return null;
  }

  const shape = new THREE.Shape(
    feature.footprint.map((point) => new THREE.Vector2(point.x, -point.z)),
  );
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.MeshStandardMaterial({
    color: WATER_CONFIG.color,
    roughness: 0.3,
    metalness: 0.05,
    transparent: true,
    opacity: 0.9,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = 0.02;
  mesh.receiveShadow = true;
  mesh.name = `Water_${feature.id}`;
  return mesh;
}
