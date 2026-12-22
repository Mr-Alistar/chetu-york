// src/world/BuildingBuilder.ts
import * as THREE from "three";
import { BUILDING_CONFIG } from "../core/config";
import type { AABB, BuildingFeature } from "../geo/types";

export interface BuiltBuildings {
  group: THREE.Group;
  aabbs: AABB[];
}

/** Extruye los polígonos de edificios y calcula sus AABB para colisiones. */
export function buildBuildings(features: BuildingFeature[]): BuiltBuildings {
  const group = new THREE.Group();
  group.name = "Buildings";
  const aabbs: AABB[] = [];

  features.forEach((feature) => {
    if (feature.footprint.length < 3) {
      return;
    }

    const mesh = buildBuildingMesh(feature);
    group.add(mesh);
    aabbs.push(computeFootprintAABB(feature.footprint));
  });

  return { group, aabbs };
}

function buildBuildingMesh(feature: BuildingFeature): THREE.Mesh {
  const height = resolveBuildingHeight(feature);

  const shape = new THREE.Shape(
    feature.footprint.map((point) => new THREE.Vector2(point.x, -point.z)),
  );
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();

  const color = pickDeterministicColor(feature.id);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = `Building_${feature.id}`;
  return mesh;
}

function resolveBuildingHeight(feature: BuildingFeature): number {
  if (feature.heightMeters !== null) {
    return feature.heightMeters;
  }
  if (feature.levels !== null) {
    return feature.levels * BUILDING_CONFIG.floorHeightM;
  }

  const floors = hashIdToFloorCount(feature.id);
  return floors * BUILDING_CONFIG.floorHeightM;
}

/** Hash simple y determinístico del id para elegir 1-3 pisos de respaldo. */
function hashIdToFloorCount(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  const range = BUILDING_CONFIG.maxFloors - BUILDING_CONFIG.minFloors + 1;
  return BUILDING_CONFIG.minFloors + (hash % range);
}

function pickDeterministicColor(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 17 + id.charCodeAt(i)) >>> 0;
  }
  const colors = BUILDING_CONFIG.colors;
  return colors[hash % colors.length] ?? colors[0] ?? 0xcccccc;
}

function computeFootprintAABB(footprint: { x: number; z: number }[]): AABB {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  footprint.forEach((point) => {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
  });

  return { minX, maxX, minZ, maxZ };
}
