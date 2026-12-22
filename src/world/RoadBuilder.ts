// src/world/RoadBuilder.ts
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ROAD_CONFIG } from "../core/config";
import type { LocalPoint, RoadFeature } from "../geo/types";

/**
 * Construye las mallas de todas las calles y avenidas del mapa, fundiendo
 * cada grupo (avenidas / calles) en una sola malla por chunk: dibujar una
 * calle por llamada se nota mucho con miles de vías reales cargadas.
 */
export function buildRoads(roadFeatures: RoadFeature[]): THREE.Group {
  const group = new THREE.Group();
  group.name = "Roads";

  const avenueGeometries: THREE.BufferGeometry[] = [];
  const streetGeometries: THREE.BufferGeometry[] = [];

  roadFeatures.forEach((feature) => {
    const geometry = buildRoadGeometry(feature);
    if (!geometry) {
      return;
    }
    (feature.roadKind === "avenue" ? avenueGeometries : streetGeometries).push(geometry);
  });

  if (avenueGeometries.length > 0) {
    group.add(buildMergedRoadMesh(avenueGeometries, ROAD_CONFIG.avenueColor, "Avenues_merged"));
  }
  if (streetGeometries.length > 0) {
    group.add(buildMergedRoadMesh(streetGeometries, ROAD_CONFIG.streetColor, "Streets_merged"));
  }

  return group;
}

function buildMergedRoadMesh(geometries: THREE.BufferGeometry[], color: number, name: string): THREE.Mesh {
  const merged = mergeGeometries(geometries, false);
  // El sentido de digitalización de cada vía en OSM varía, así que el
  // devanado de triángulos no siempre mira hacia arriba: doble cara evita
  // que la calle desaparezca por culling visto desde la cámara.
  const material = new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(merged, material);
  mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

function buildRoadGeometry(feature: RoadFeature): THREE.BufferGeometry | null {
  if (feature.points.length < 2) {
    return null;
  }

  const width =
    feature.roadKind === "avenue" ? ROAD_CONFIG.avenueWidthM : ROAD_CONFIG.streetWidthM;
  const geometry = buildRibbonGeometry(feature.points, width);

  // Dos calles que se cruzan (p. ej. en una intersección real) quedarían
  // exactamente a la misma altura y el GPU parpadearía entre cuál dibujar
  // encima (z-fighting); un offset mínimo y determinístico por id lo evita.
  const baseY = feature.roadKind === "avenue" ? 0.015 : 0.01;
  geometry.translate(0, baseY + hashIdToOffset(feature.id), 0);
  return geometry;
}

/** Offset vertical pequeño y determinístico (0 a ~4mm) a partir del hash del id. */
function hashIdToOffset(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return (hash % 40) * 0.0001;
}

/** Genera una franja (ribbon) plana a lo largo de una polilínea en XZ. */
function buildRibbonGeometry(points: LocalPoint[], width: number): THREE.BufferGeometry {
  const halfWidth = width / 2;
  const positions: number[] = [];
  const indices: number[] = [];

  const leftEdge: LocalPoint[] = [];
  const rightEdge: LocalPoint[] = [];

  for (let i = 0; i < points.length; i++) {
    const previous = points[i - 1] ?? points[i];
    const next = points[i + 1] ?? points[i];
    const point = points[i];
    if (!point || !previous || !next) {
      continue;
    }

    const directionX = next.x - previous.x;
    const directionZ = next.z - previous.z;
    const length = Math.hypot(directionX, directionZ) || 1;
    const perpX = -directionZ / length;
    const perpZ = directionX / length;

    leftEdge.push({ x: point.x + perpX * halfWidth, z: point.z + perpZ * halfWidth });
    rightEdge.push({ x: point.x - perpX * halfWidth, z: point.z - perpZ * halfWidth });
  }

  leftEdge.forEach((point) => positions.push(point.x, 0, point.z));
  rightEdge.forEach((point) => positions.push(point.x, 0, point.z));

  const segmentCount = points.length;
  for (let i = 0; i < segmentCount - 1; i++) {
    const leftA = i;
    const leftB = i + 1;
    const rightA = segmentCount + i;
    const rightB = segmentCount + i + 1;

    indices.push(leftA, rightA, leftB);
    indices.push(leftB, rightA, rightB);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
