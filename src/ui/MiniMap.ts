// src/ui/MiniMap.ts
import { MINIMAP_CONFIG } from "../core/config";
import type { LocalPoint, RoadFeature, WorldData } from "../geo/types";

/**
 * Minimapa 2D: normalmente en la esquina superior derecha, siguiendo al
 * jugador (que queda fijo al centro). Un clic lo expande a una vista grande
 * centrada en pantalla, que se puede arrastrar con el mouse para mirar
 * alrededor de lo que ya está cargado; otro clic (o el botón de cerrar) lo
 * vuelve a su tamaño normal.
 */
export class MiniMap {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly backdrop: HTMLDivElement;

  private expanded = false;
  private dragging = false;
  private lastClientX = 0;
  private lastClientY = 0;
  /** Desplazamiento manual (metros) respecto al jugador, solo en modo expandido. */
  private panX = 0;
  private panZ = 0;

  private playerX = 0;
  private playerZ = 0;

  constructor(container: HTMLElement) {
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
    window.addEventListener("mousemove", this.handleMouseMove);
    window.addEventListener("mouseup", this.handleMouseUp);
  }

  update(playerX: number, playerZ: number, playerFacing: number, worldData: WorldData): void {
    this.playerX = playerX;
    this.playerZ = playerZ;

    const ctx = this.context;
    const size = this.canvas.width;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = MINIMAP_CONFIG.backgroundColor;
    ctx.fillRect(0, 0, size, size);

    worldData.water.forEach((feature) => {
      this.drawPolygon(feature.footprint, MINIMAP_CONFIG.waterColor);
    });

    worldData.roads.forEach((feature) => {
      const color =
        feature.roadKind === "avenue"
          ? MINIMAP_CONFIG.avenueColor
          : MINIMAP_CONFIG.roadColor;
      this.drawLine(feature.points, color, feature.roadKind === "avenue" ? 3 : 1.6);
    });

    worldData.buildings.forEach((feature) => {
      this.drawPolygon(feature.footprint, MINIMAP_CONFIG.buildingColor, MINIMAP_CONFIG.buildingStrokeColor);
    });

    if (this.expanded) {
      this.drawRoadLabels(worldData.roads);
    }

    this.drawPlayer(playerFacing);

    ctx.strokeStyle = MINIMAP_CONFIG.borderColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
  }

  private get rangeMeters(): number {
    return this.expanded ? MINIMAP_CONFIG.expandedRangeMeters : MINIMAP_CONFIG.rangeMeters;
  }

  private get centerX(): number {
    return this.playerX + this.panX;
  }

  private get centerZ(): number {
    return this.playerZ + this.panZ;
  }

  /** Convierte un punto del mundo a coordenadas de canvas (el centro de vista queda al medio). */
  private toCanvasPoint(point: LocalPoint): [number, number] {
    const size = this.canvas.width;
    const scale = size / (this.rangeMeters * 2);
    const x = size / 2 + (point.x - this.centerX) * scale;
    const y = size / 2 + (point.z - this.centerZ) * scale;
    return [x, y];
  }

  private drawPolygon(points: LocalPoint[], color: string, strokeColor?: string): void {
    if (points.length < 3) {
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
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (strokeColor) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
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

  /** Dibuja el nombre de cada calle (si lo tiene) en el punto medio de su trazo. */
  private drawRoadLabels(roads: RoadFeature[]): void {
    const ctx = this.context;
    const size = this.canvas.width;
    ctx.font = MINIMAP_CONFIG.labelFont;
    ctx.fillStyle = MINIMAP_CONFIG.labelColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    roads.forEach((road) => {
      if (!road.name || road.points.length < 2) {
        return;
      }
      const mid = road.points[Math.floor(road.points.length / 2)];
      if (!mid) {
        return;
      }
      const [x, y] = this.toCanvasPoint(mid);
      if (x < 0 || x > size || y < 0 || y > size) {
        return;
      }
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = 3;
      ctx.strokeText(road.name, x, y);
      ctx.fillText(road.name, x, y);
    });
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

  private readonly handleClick = (): void => {
    if (this.dragging) {
      return;
    }
    if (this.expanded) {
      return; // en expandido, el clic se usa para arrastrar, no para cerrar.
    }
    this.expand();
  };

  private expand(): void {
    this.expanded = true;
    this.panX = 0;
    this.panZ = 0;
    this.canvas.classList.add("minimap--expanded");
    this.backdrop.classList.add("minimap-backdrop--visible");
    this.resizeCanvas();
  }

  private collapse(): void {
    this.expanded = false;
    this.panX = 0;
    this.panZ = 0;
    this.canvas.classList.remove("minimap--expanded");
    this.backdrop.classList.remove("minimap-backdrop--visible");
    this.resizeCanvas();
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

  private dragStartX = 0;
  private dragStartY = 0;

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
  };

  private readonly handleMouseUp = (): void => {
    // Deja un cuadro para que `click` (que dispara justo después) vea el
    // valor correcto de `dragging` y no cierre/abra por accidente.
    setTimeout(() => {
      this.dragging = false;
    }, 0);
  };
}
