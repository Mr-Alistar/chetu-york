// src/geo/types.ts

/** Punto local en metros, con X hacia el este y Z hacia el sur. */
export interface LocalPoint {
  x: number;
  z: number;
}

export type RoadKind = "avenue" | "street";

export interface RoadFeature {
  kind: "road";
  id: string;
  roadKind: RoadKind;
  points: LocalPoint[];
  /** Nombre de la calle/avenida, si el GeoJSON lo trae (`name`). */
  name: string | null;
}

export interface BuildingFeature {
  kind: "building";
  id: string;
  footprint: LocalPoint[];
  /** Altura en metros, si venía explícita en el GeoJSON (`height`). */
  heightMeters: number | null;
  /** Número de niveles, si venía explícito (`building:levels`). */
  levels: number | null;
}

export interface WaterFeature {
  kind: "water";
  id: string;
  footprint: LocalPoint[];
}

export type WorldFeature = RoadFeature | BuildingFeature | WaterFeature;

/** Resultado clasificado de cargar y proyectar el GeoJSON del mapa. */
export interface WorldData {
  roads: RoadFeature[];
  buildings: BuildingFeature[];
  water: WaterFeature[];
}

/** Caja alineada a los ejes en metros, usada para colisiones simples. */
export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Como `AABB`, pero con el rango vertical: a diferencia de los edificios
 * (siempre sólidos, cualquier altura), un bloque construido se puede
 * saltar por encima y pararse encima si se sube más alto que `maxY`.
 */
export interface BlockCollider extends AABB {
  minY: number;
  maxY: number;
}
