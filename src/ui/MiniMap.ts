// src/ui/MiniMap.ts
import { MINIMAP_CONFIG } from "../core/config";
import type { BuildingFeature, LocalPoint, RoadFeature, WaterFeature } from "../geo/types";
import type { MinimapBlock } from "../world/BuildManager";

interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface IndexedRoad {
  feature: RoadFeature;
  bounds: Bounds;
}
interface IndexedArea {
  feature: BuildingFeature | WaterFeature;
  bounds: Bounds;
}

/** Metros por celda de la grilla espacial (ver `SpatialGrid`). */
const GRID_CELL_METERS = 300;

/**
 * El minimapa no necesita redibujarse a 60 cuadros por segundo (nada se ve
 * tan fino); limitar a esto de verdad baja el costo, sobre todo con mucho
 * zoom (más detalle, más formas que rellenar). Se ignora (redibuja al
 * instante) mientras se arrastra, hace zoom o se expande/cierra, para que
 * esas interacciones se sigan viendo fluidas.
 */
const REDRAW_INTERVAL_MS = 60;

/**
 * Índice espacial simple (grilla uniforme): en vez de recorrer los miles de
 * calles/edificios/polígonos de agua del mapa completo en cada cuadro para
 * ver cuáles entran en la vista, `query` solo mira las celdas que la vista
 * realmente toca. Un elemento puede caer en varias celdas si las cruza; se
 * deduplica al consultar.
 */
class SpatialGrid<T extends { bounds: Bounds }> {
  private readonly cells = new Map<string, T[]>();

  constructor(
    private readonly cellSize: number,
    items: T[],
  ) {
    items.forEach((item) => {
      this.forEachCell(item.bounds, (key) => {
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(item);
      });
    });
  }

  /** Elementos cuya celda toca `view` (puede incluir algún falso positivo cerca del borde; `intersects` filtra eso después). */
  query(view: Bounds): T[] {
    const seen = new Set<T>();
    const result: T[] = [];
    this.forEachCell(view, (key) => {
      this.cells.get(key)?.forEach((item) => {
        if (!seen.has(item)) {
          seen.add(item);
          result.push(item);
        }
      });
    });
    return result;
  }

  private forEachCell(bounds: Bounds, visit: (key: string) => void): void {
    const minCx = Math.floor(bounds.minX / this.cellSize);
    const maxCx = Math.floor(bounds.maxX / this.cellSize);
    const minCz = Math.floor(bounds.minZ / this.cellSize);
    const maxCz = Math.floor(bounds.maxZ / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        visit(`${cx}_${cz}`);
      }
    }
  }
}

export type TeleportHandler = (x: number, z: number) => void;

/**
 * Minimapa 2D con el mapa real COMPLETO de Chetumal (independiente de qué
 * tan lejos esté cargado el mundo 3D): normalmente en la esquina superior
 * derecha, siguiendo al jugador (que queda fijo al centro). Un clic lo
 * expande a una vista grande centrada en pantalla, que se puede arrastrar
 * con el mouse para explorar cualquier parte del mapa; un clic (sin
 * arrastrar) ahí teletransporta al jugador a ese punto, y un clic afuera lo
 * cierra.
 */
export class MiniMap {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly backdrop: HTMLDivElement;
  private readonly onTeleport: TeleportHandler;

  private roadsGrid = new SpatialGrid<IndexedRoad>(GRID_CELL_METERS, []);
  private buildingsGrid = new SpatialGrid<IndexedArea>(GRID_CELL_METERS, []);
  private waterGrid = new SpatialGrid<IndexedArea>(GRID_CELL_METERS, []);

  private expanded = false;
  private dragging = false;
  private lastClientX = 0;
  private lastClientY = 0;
  private dragStartX = 0;
  private dragStartY = 0;
  /** Desplazamiento manual (metros) respecto al jugador, solo en modo expandido. */
  private panX = 0;
  private panZ = 0;
  /** Rango visible actual (metros), ajustable con la rueda del mouse. */
  private zoomRangeMeters = MINIMAP_CONFIG.rangeMeters;

  private playerX = 0;
  private playerZ = 0;

  /** Para limitar la frecuencia de redibujado (ver `REDRAW_INTERVAL_MS`). */
  private lastDrawTime = 0;
  private needsRedraw = true;

  constructor(container: HTMLElement, onTeleport: TeleportHandler) {
    this.onTeleport = onTeleport;

    this.backdrop = document.createElement("div");
    this.backdrop.className = "minimap-backdrop";
    this.backdrop.addEventListener("click", () => this.collapse());
    container.appendChild(this.backdrop);

    this.canvas = document.createElement("canvas");
    this.canvas.className = "minimap";
    container.appendChild(this.canvas);

    const context = this.canvas.getContext("2d");
    if (!context) {
      throw new Error("No se pudo obtener el contexto 2D del minimapa.");
    }
    this.context = context;

    this.resizeCanvas();
    this.canvas.addEventListener("click", this.handleClick);
    this.canvas.addEventListener("mousedown", this.handleMouseDown);
    this.canvas.addEventListener("wheel", this.handleWheel, { passive: false });
    window.addEventListener("mousemove", this.handleMouseMove);
    window.addEventListener("mouseup", this.handleMouseUp);
  }

  /** Carga (una sola vez) el mapa completo que usará el minimapa. */
  setFullMapData(roads: RoadFeature[], buildings: BuildingFeature[], water: WaterFeature[]): void {
    this.roadsGrid = new SpatialGrid(
      GRID_CELL_METERS,
      roads.map((feature) => ({ feature, bounds: boundsOf(feature.points) })),
    );
    this.buildingsGrid = new SpatialGrid(
      GRID_CELL_METERS,
      buildings.map((feature) => ({ feature, bounds: boundsOf(feature.footprint) })),
    );
    this.waterGrid = new SpatialGrid(
      GRID_CELL_METERS,
      water.map((feature) => ({ feature, bounds: boundsOf(feature.footprint) })),
    );
  }

  update(
    playerX: number,
    playerZ: number,
    playerFacing: number,
    builtBlocks: readonly MinimapBlock[] = [],
  ): void {
    this.playerX = playerX;
    this.playerZ = playerZ;

    const now = performance.now();
    if (!this.needsRedraw && now - this.lastDrawTime < REDRAW_INTERVAL_MS) {
      return;
    }
    this.lastDrawTime = now;
    this.needsRedraw = false;

    const ctx = this.context;
    const size = this.canvas.width;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = MINIMAP_CONFIG.backgroundColor;
    ctx.fillRect(0, 0, size, size);

    const view = this.viewBounds();
    const visibleRoads = this.roadsGrid.query(view).filter((entry) => intersects(entry.bounds, view));
    const visibleBuildings = this.buildingsGrid.query(view).filter((entry) => intersects(entry.bounds, view));
    const visibleWater = this.waterGrid.query(view).filter((entry) => intersects(entry.bounds, view));

    // Todo el agua en un solo relleno: el agua real viene de celdas de una
    // grilla fina pegadas unas a otras (ver README), y rellenar cada una por
    // separado deja costuras/rayas visibles entre celdas vecinas al hacer
    // zoom; un solo trazo con todas fusiona esas celdas sin costuras.
    if (visibleWater.length > 0) {
      ctx.beginPath();
      visibleWater.forEach(({ feature }) => this.addPolygonToPath(feature.footprint));
      ctx.fillStyle = MINIMAP_CONFIG.waterColor;
      ctx.fill();
    }

    visibleRoads.forEach(({ feature }) => {
      const color =
        feature.roadKind === "avenue" ? MINIMAP_CONFIG.avenueColor : MINIMAP_CONFIG.roadColor;
      this.drawLine(feature.points, color, feature.roadKind === "avenue" ? 3 : 1.6);
    });

    visibleBuildings.forEach(({ feature }) => {
      this.drawPolygon(feature.footprint, MINIMAP_CONFIG.buildingColor, MINIMAP_CONFIG.buildingStrokeColor);
    });

    if (this.expanded && this.zoomRangeMeters <= MINIMAP_CONFIG.labelMaxRangeMeters) {
      const labeledNames = new Set<string>();
      visibleRoads.forEach(({ feature }) => {
        if (feature.name && !labeledNames.has(feature.name)) {
          this.drawRoadLabel(feature);
          labeledNames.add(feature.name);
        }
      });
    }

    builtBlocks.forEach((block) => {
      if (
        block.x >= view.minX &&
        block.x <= view.maxX &&
        block.z >= view.minZ &&
        block.z <= view.maxZ
      ) {
        this.drawBlockDot(block);
      }
    });

    this.drawPlayer(playerFacing);

    ctx.strokeStyle = MINIMAP_CONFIG.borderColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
  }

  private get rangeMeters(): number {
    return this.zoomRangeMeters;
  }

  private get centerX(): number {
    return this.playerX + this.panX;
  }

  private get centerZ(): number {
    return this.playerZ + this.panZ;
  }

  /** Rectángulo del mundo (metros) actualmente visible, para recortar el dibujo. */
  private viewBounds(): Bounds {
    const range = this.rangeMeters;
    return {
      minX: this.centerX - range,
      maxX: this.centerX + range,
      minZ: this.centerZ - range,
      maxZ: this.centerZ + range,
    };
  }

  /** Convierte un punto del mundo a coordenadas de canvas (el centro de vista queda al medio). */
  private toCanvasPoint(point: LocalPoint): [number, number] {
    const size = this.canvas.width;
    const scale = size / (this.rangeMeters * 2);
    const x = size / 2 + (point.x - this.centerX) * scale;
    const y = size / 2 + (point.z - this.centerZ) * scale;
    return [x, y];
  }

  /** Inversa de `toCanvasPoint`: de un pixel del canvas a coordenadas del mundo. */
  private toWorldPoint(canvasX: number, canvasY: number): LocalPoint {
    const size = this.canvas.width;
    const scale = size / (this.rangeMeters * 2);
    const x = this.centerX + (canvasX - size / 2) / scale;
    const z = this.centerZ + (canvasY - size / 2) / scale;
    return { x, z };
  }

  private drawPolygon(points: LocalPoint[], color: string, strokeColor?: string): void {
    if (points.length < 3) {
      return;
    }

    const ctx = this.context;
    ctx.beginPath();
    this.addPolygonToPath(points);
    ctx.fillStyle = color;
    ctx.fill();
    if (strokeColor) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  /** Agrega un polígono a la trayectoria actual (sin `beginPath`/`fill`), para fusionar varios en un solo relleno. */
  private addPolygonToPath(points: LocalPoint[]): void {
    if (points.length < 3) {
      return;
    }
    const ctx = this.context;
    points.forEach((point, index) => {
      const [x, y] = this.toCanvasPoint(point);
      if (index === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.closePath();
  }

  private drawLine(points: LocalPoint[], color: string, width: number): void {
    if (points.length < 2) {
      return;
    }

    const ctx = this.context;
    ctx.beginPath();
    points.forEach((point, index) => {
      const [x, y] = this.toCanvasPoint(point);
      if (index === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  /**
   * Dibuja el nombre de una calle (si lo tiene) en el punto medio de su
   * trazo, girado para seguir la dirección de la calle (horizontal o
   * vertical según hacia dónde corra), sin quedar nunca "de cabeza".
   */
  private drawRoadLabel(road: RoadFeature): void {
    const midIndex = Math.floor(road.points.length / 2);
    const mid = road.points[midIndex];
    if (!road.name || !mid) {
      return;
    }

    const [x, y] = this.toCanvasPoint(mid);
    const size = this.canvas.width;
    if (x < 0 || x > size || y < 0 || y > size) {
      return;
    }

    const prev = road.points[Math.max(0, midIndex - 1)];
    const next = road.points[Math.min(road.points.length - 1, midIndex + 1)];
    let angle = 0;
    if (prev && next) {
      const [prevX, prevY] = this.toCanvasPoint(prev);
      const [nextX, nextY] = this.toCanvasPoint(next);
      angle = Math.atan2(nextY - prevY, nextX - prevX);
      // Nunca de cabeza: si el ángulo mira "hacia la izquierda", lo invierte.
      if (angle > Math.PI / 2 || angle < -Math.PI / 2) {
        angle += Math.PI;
      }
    }

    const ctx = this.context;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.font = MINIMAP_CONFIG.labelFont;
    ctx.fillStyle = MINIMAP_CONFIG.labelColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 3;
    ctx.strokeText(road.name, 0, 0);
    ctx.fillText(road.name, 0, 0);
    ctx.restore();
  }

  /** Dibuja un punto por cada bloque construido (modo construcción). */
  private drawBlockDot(block: MinimapBlock): void {
    const ctx = this.context;
    const [x, y] = this.toCanvasPoint({ x: block.x, z: block.z });
    ctx.beginPath();
    ctx.arc(x, y, MINIMAP_CONFIG.blockDotRadiusPx, 0, Math.PI * 2);
    ctx.fillStyle = block.color;
    ctx.strokeStyle = "rgba(0,0,0,0.4)";
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
  }

  /** El jugador se dibuja siempre en el punto de la vista que le corresponde. */
  private drawPlayer(facing: number): void {
    const ctx = this.context;
    const [x, y] = this.toCanvasPoint({ x: this.playerX, z: this.playerZ });

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-facing);
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(5, -6);
    ctx.lineTo(-5, -6);
    ctx.closePath();
    ctx.fillStyle = MINIMAP_CONFIG.playerColor;
    ctx.strokeStyle = "white";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  private readonly handleClick = (event: MouseEvent): void => {
    if (this.dragging) {
      return;
    }
    if (!this.expanded) {
      this.expand();
      return;
    }

    const rect = this.canvas.getBoundingClientRect();
    const canvasX = ((event.clientX - rect.left) / rect.width) * this.canvas.width;
    const canvasY = ((event.clientY - rect.top) / rect.height) * this.canvas.height;
    const world = this.toWorldPoint(canvasX, canvasY);
    this.onTeleport(world.x, world.z);
    this.collapse();
  };

  private expand(): void {
    this.expanded = true;
    this.panX = 0;
    this.panZ = 0;
    this.zoomRangeMeters = MINIMAP_CONFIG.expandedRangeMeters;
    this.canvas.classList.add("minimap--expanded");
    this.backdrop.classList.add("minimap-backdrop--visible");
    this.resizeCanvas();
    this.needsRedraw = true;
  }

  private collapse(): void {
    this.expanded = false;
    this.panX = 0;
    this.panZ = 0;
    this.zoomRangeMeters = MINIMAP_CONFIG.rangeMeters;
    this.canvas.classList.remove("minimap--expanded");
    this.backdrop.classList.remove("minimap-backdrop--visible");
    this.resizeCanvas();
    this.needsRedraw = true;
  }

  private resizeCanvas(): void {
    const size = this.expanded ? MINIMAP_CONFIG.expandedSizePx : MINIMAP_CONFIG.sizePx;
    this.canvas.width = size;
    this.canvas.height = size;
  }

  private readonly handleMouseDown = (event: MouseEvent): void => {
    if (!this.expanded) {
      return;
    }
    this.dragging = false;
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;
    this.dragStartX = event.clientX;
    this.dragStartY = event.clientY;
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    if (!this.expanded || event.buttons === 0) {
      return;
    }
    const deltaX = event.clientX - this.lastClientX;
    const deltaY = event.clientY - this.lastClientY;
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;

    if (Math.hypot(event.clientX - this.dragStartX, event.clientY - this.dragStartY) > 4) {
      this.dragging = true;
    }

    const scale = this.canvas.width / (this.rangeMeters * 2);
    this.panX -= deltaX / scale;
    this.panZ -= deltaY / scale;
    this.needsRedraw = true;
  };

  /** Rueda del mouse: acerca/aleja. En modo expandido mantiene fijo el punto bajo el cursor. */
  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();

    const rect = this.canvas.getBoundingClientRect();
    const canvasX = ((event.clientX - rect.left) / rect.width) * this.canvas.width;
    const canvasY = ((event.clientY - rect.top) / rect.height) * this.canvas.height;
    const worldBefore = this.expanded ? this.toWorldPoint(canvasX, canvasY) : null;

    const factor = event.deltaY > 0 ? MINIMAP_CONFIG.zoomStep : 1 / MINIMAP_CONFIG.zoomStep;
    this.zoomRangeMeters = clamp(
      this.zoomRangeMeters * factor,
      MINIMAP_CONFIG.minRangeMeters,
      MINIMAP_CONFIG.maxRangeMeters,
    );

    if (worldBefore) {
      // Vuelve a centrar para que el punto bajo el cursor no "salte".
      const worldAfter = this.toWorldPoint(canvasX, canvasY);
      this.panX += worldBefore.x - worldAfter.x;
      this.panZ += worldBefore.z - worldAfter.z;
    }
    this.needsRedraw = true;
  };

  private readonly handleMouseUp = (): void => {
    // Deja un cuadro para que `click` (que dispara justo después) vea el
    // valor correcto de `dragging` y no teletransporte/cierre por accidente.
    setTimeout(() => {
      this.dragging = false;
    }, 0);
  };
}

function boundsOf(points: LocalPoint[]): Bounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  points.forEach((point) => {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
  });
  return { minX, maxX, minZ, maxZ };
}

function intersects(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
