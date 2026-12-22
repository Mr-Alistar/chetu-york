// src/geo/OsmLoader.ts
import { projectLatLon } from "./projection";
import type {
  BuildingFeature,
  LocalPoint,
  RoadFeature,
  RoadKind,
  WaterFeature,
  WorldData,
} from "./types";

interface GeoJsonGeometry {
  type: string;
  coordinates: unknown;
}

interface GeoJsonFeature {
  type: "Feature";
  id?: string | number;
  properties: Record<string, unknown> | null;
  geometry: GeoJsonGeometry;
}

interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: GeoJsonFeature[];
}

const AVENUE_HIGHWAY_VALUES = new Set(["primary", "secondary", "tertiary"]);

/** Descarga un GeoJSON en `url` y lo clasifica en calles, edificios y agua. */
export async function loadWorldData(url: string): Promise<WorldData> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`No se pudo cargar el mapa (${url}): ${response.status}`);
  }

  const collection = (await response.json()) as GeoJsonFeatureCollection;
  return parseWorldData(collection);
}

/** Clasifica un FeatureCollection GeoJSON ya cargado en calles, edificios y agua. */
export function parseWorldData(collection: GeoJsonFeatureCollection): WorldData {
  const roads: RoadFeature[] = [];
  const buildings: BuildingFeature[] = [];
  const water: WaterFeature[] = [];

  collection.features.forEach((feature, index) => {
    const id = String(feature.id ?? index);
    const properties = feature.properties ?? {};

    if (feature.geometry.type === "LineString" && "highway" in properties) {
      roads.push(buildRoadFeature(id, feature.geometry, properties));
      return;
    }

    if (feature.geometry.type === "Polygon" && "building" in properties) {
      buildings.push(buildBuildingFeature(id, feature.geometry, properties));
      return;
    }

    if (
      feature.geometry.type === "Polygon" &&
      (properties["natural"] === "water" || properties["landuse"] === "reservoir")
    ) {
      water.push(buildWaterFeature(id, feature.geometry));
    }
  });

  return { roads, buildings, water };
}

function buildRoadFeature(
  id: string,
  geometry: GeoJsonGeometry,
  properties: Record<string, unknown>,
): RoadFeature {
  const coordinates = geometry.coordinates as [number, number][];
  const points = coordinates.map(([lon, lat]) => projectLatLon(lat, lon));
  const highwayValue = String(properties["highway"] ?? "");
  const roadKind: RoadKind = AVENUE_HIGHWAY_VALUES.has(highwayValue)
    ? "avenue"
    : "street";
  const name = typeof properties["name"] === "string" ? (properties["name"] as string) : null;

  return { kind: "road", id, roadKind, points, name };
}

function buildBuildingFeature(
  id: string,
  geometry: GeoJsonGeometry,
  properties: Record<string, unknown>,
): BuildingFeature {
  const footprint = readPolygonRing(geometry);
  const heightMeters = parseOptionalNumber(properties["height"]);
  const levels = parseOptionalNumber(properties["building:levels"]);

  return { kind: "building", id, footprint, heightMeters, levels };
}

function buildWaterFeature(id: string, geometry: GeoJsonGeometry): WaterFeature {
  return { kind: "water", id, footprint: readPolygonRing(geometry) };
}

function readPolygonRing(geometry: GeoJsonGeometry): LocalPoint[] {
  const rings = geometry.coordinates as [number, number][][];
  const outerRing = rings[0] ?? [];
  return outerRing.map(([lon, lat]) => projectLatLon(lat, lon));
}

function parseOptionalNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
