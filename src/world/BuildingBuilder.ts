// src/world/BuildingBuilder.ts
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BUILDING_CONFIG } from "../core/config";
import type { AABB, BuildingFeature } from "../geo/types";

export interface BuiltBuildings {
  group: THREE.Group;
  aabbs: AABB[];
}

/**
 * Extruye los polígonos de edificios y calcula sus AABB para colisiones.
 * Todos los edificios de un chunk se funden en una sola malla (con color
 * por vértice) para que el GPU los dibuje en una sola llamada en vez de
 * una por edificio: con miles de edificios reales, esto es la diferencia
 * entre un juego fluido y uno que se arrastra.
 */
export function buildBuildings(features: BuildingFeature[]): BuiltBuildings {
  const group = new THREE.Group();
  group.name = "Buildings";
  const aabbs: AABB[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  features.forEach((feature) => {
    if (feature.footprint.length < 3) {
      return;
    }

    geometries.push(buildBuildingGeometry(feature));
    aabbs.push(computeFootprintAABB(feature.footprint));
  });

  if (geometries.length > 0) {
    const merged = mergeGeometries(geometries, false);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = "Buildings_merged";
    group.add(mesh);
  }

  return { group, aabbs };
}

function buildBuildingGeometry(feature: BuildingFeature): THREE.BufferGeometry {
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
  geometry.deleteAttribute("uv");

  applyVertexColor(geometry, pickDeterministicColor(feature.id));
  return geometry;
}

/** Pinta toda la geometría con un color sólido, vértice por vértice. */
function applyVertexColor(geometry: THREE.BufferGeometry, colorHex: number): void {
  const color = new THREE.Color(colorHex);
  const vertexCount = geometry.attributes["position"]?.count ?? 0;
  const colors = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount; i++) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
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
