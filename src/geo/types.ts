// src/geo/types.ts

/** Punto local en metros, con X hacia el este y Z hacia el sur. */
export interface LocalPoint {
  x: number;
  z: number;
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
