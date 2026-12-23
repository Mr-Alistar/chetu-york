// src/ui/MiniMap.ts
import { MINIMAP_CONFIG, TILE_CONFIG } from "../core/config";
import { projectLatLon, unprojectToLatLon } from "../geo/projection";
import type { LocalPoint } from "../geo/types";
import {
  idealZoomForMetersPerPixel,
  latLonToWorldPixel,
  TILE_SIZE,
  worldPixelToLatLon,
} from "../geo/webMercator";
import type { MinimapBlock } from "../world/BuildManager";

/**
 * El minimapa no necesita redibujarse a 60 cuadros por segundo (nada se ve
 * tan fino); limitar a esto de verdad baja el costo. Se ignora (redibuja al
 * instante) mientras se arrastra, hace zoom o se expande/cierra, para que
 * esas interacciones se sigan viendo fluidas.
 */
const REDRAW_INTERVAL_MS = 60;

export type TeleportHandler = (x: number, z: number) => void;

export interface GroupMemberMarker {
  id: number;
  name: string;
  x: number;
  z: number;
}

/**
 * Minimapa 2D sobre teselas de mapa real (estilo Google Maps/OSM, ver
 * `TILE_CONFIG.urlTemplate`): normalmente en la esquina superior
 * derecha, siguiendo al jugador (que queda fijo al centro). Un clic lo
 * expande a una vista grande centrada en pantalla, que se puede arrastrar
 * con el mouse y alejar (zoom) hasta ver el mapa a escala de país; un clic
 * (sin arrastrar) ahí teletransporta al jugador a ese punto exacto del mapa
 * real, cargando el mundo 3D ahí (ver `ChunkManager`).
 */
export class MiniMap {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly backdrop: HTMLDivElement;
  private readonly onTeleport: TeleportHandler;

  private readonly tiles = new Map<string, HTMLImageElement>();

  private expanded = false;
  private dragging = false;
  private lastClientX = 0;
  private lastClientY = 0;
  private dragStartX = 0;
  private dragStartY = 0;
  /** Desplazamiento manual (metros) respecto al jugador, solo en modo expandido. */
  private panX = 0;
  private panZ = 0;
  /** Rango visible actual (metros, mitad de lado), ajustable con la rueda del mouse. */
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

  update(
    playerX: number,
    playerZ: number,
    playerFacing: number,
    builtBlocks: readonly MinimapBlock[] = [],
    groupMembers: readonly GroupMemberMarker[] = [],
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
    const geometry = this.tileGeometry();

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = MINIMAP_CONFIG.backgroundColor;
    ctx.fillRect(0, 0, size, size);
    this.drawTiles(geometry);

    builtBlocks.forEach((block) => {
      const [x, y] = this.worldToCanvasPoint(geometry, { x: block.x, z: block.z });
      if (x < -20 || x > size + 20 || y < -20 || y > size + 20) {
        return;
      }
      this.drawBlockDot(x, y, block.color);
    });

    groupMembers.forEach((member) => {
      const [x, y] = this.worldToCanvasPoint(geometry, { x: member.x, z: member.z });
      if (x < -20 || x > size + 20 || y < -20 || y > size + 20) {
        return;
      }
      this.drawGroupMember(x, y, member.name);
    });

    this.drawPlayer(geometry, playerFacing);

    ctx.strokeStyle = MINIMAP_CONFIG.borderColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
  }

  private get centerX(): number {
    return this.playerX + this.panX;
  }

  private get centerZ(): number {
    return this.playerZ + this.panZ;
  }

  /**
   * Geometría de dibujo del cuadro actual: zoom entero de teselas a usar,
   * el "pixel del mundo" (Mercator) del centro de la vista a ese zoom, y el
   * factor extra de escala para que el rango visible en metros sea exacto
   * aunque el zoom de teselas (entero) no lo sea.
   */
  private tileGeometry(): {
    zoom: number;
    centerWorldPx: { x: number; y: number };
    centerLat: number;
    drawScale: number;
  } {
    const size = this.canvas.width;
    const centerLatLon = this.worldPointToLatLon({ x: this.centerX, z: this.centerZ });
    const desiredMetersPerPixel = (this.zoomRangeMeters * 2) / size;
    const idealZoom = idealZoomForMetersPerPixel(centerLatLon.lat, desiredMetersPerPixel);
    const zoom = Math.round(clamp(idealZoom, TILE_CONFIG.minZoom, TILE_CONFIG.maxZoom));
    const drawScale = 2 ** (idealZoom - zoom);
    const centerWorldPx = latLonToWorldPixel(centerLatLon.lat, centerLatLon.lon, zoom);
    return { zoom, centerWorldPx, centerLat: centerLatLon.lat, drawScale };
  }

  /**
   * Un punto del mundo (metros locales) a lat/lon real: la misma
   * proyección (plano tangente centrado en Chetumal, ver
   * `src/geo/projection.ts`) que ya usa todo el juego, para que un punto se
   * vea en el mismo sitio en el minimapa, en el mundo 3D y al
   * teletransportar.
   */
  private worldPointToLatLon(point: LocalPoint): { lat: number; lon: number } {
    return unprojectToLatLon(point.x, point.z);
  }

  private worldToCanvasPoint(
    geometry: ReturnType<MiniMap["tileGeometry"]>,
    point: LocalPoint,
  ): [number, number] {
    const latLon = this.worldPointToLatLon(point);
    const worldPx = latLonToWorldPixel(latLon.lat, latLon.lon, geometry.zoom);
    const size = this.canvas.width;
    const x = size / 2 + (worldPx.x - geometry.centerWorldPx.x) * geometry.drawScale;
    const y = size / 2 + (worldPx.y - geometry.centerWorldPx.y) * geometry.drawScale;
    return [x, y];
  }

  /** Inversa de `worldToCanvasPoint`: de un pixel del canvas a coordenadas locales del mundo (metros). */
  private canvasPointToWorld(canvasX: number, canvasY: number): LocalPoint {
    const geometry = this.tileGeometry();
    const size = this.canvas.width;
    const worldPxX = geometry.centerWorldPx.x + (canvasX - size / 2) / geometry.drawScale;
    const worldPxY = geometry.centerWorldPx.y + (canvasY - size / 2) / geometry.drawScale;
    const latLon = worldPixelToLatLon(worldPxX, worldPxY, geometry.zoom);
    return projectLatLon(latLon.lat, latLon.lon);
  }

  private drawTiles(geometry: ReturnType<MiniMap["tileGeometry"]>): void {
    const ctx = this.context;
    const size = this.canvas.width;
    const tileSpan = TILE_SIZE * geometry.drawScale;
    const tilesAcross = 2 ** geometry.zoom;

    const originWorldPxX = geometry.centerWorldPx.x - size / 2 / geometry.drawScale;
    const originWorldPxY = geometry.centerWorldPx.y - size / 2 / geometry.drawScale;
    const minTileX = Math.floor(originWorldPxX / TILE_SIZE);
    const minTileY = Math.floor(originWorldPxY / TILE_SIZE);
    const maxTileX = Math.floor((originWorldPxX + size / geometry.drawScale) / TILE_SIZE);
    const maxTileY = Math.floor((originWorldPxY + size / geometry.drawScale) / TILE_SIZE);

    for (let ty = minTileY; ty <= maxTileY; ty++) {
      if (ty < 0 || ty >= tilesAcross) {
        continue;
      }
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        // Longitud "da la vuelta al mundo": una tesela al oeste del mapa (tx
        // negativo) es la misma que su equivalente del lado este.
        const wrappedTx = ((tx % tilesAcross) + tilesAcross) % tilesAcross;
        const screenX = size / 2 + (tx * TILE_SIZE - geometry.centerWorldPx.x) * geometry.drawScale;
        const screenY = size / 2 + (ty * TILE_SIZE - geometry.centerWorldPx.y) * geometry.drawScale;
        const image = this.getTileImage(geometry.zoom, wrappedTx, ty);
        if (image.complete && image.naturalWidth > 0) {
          ctx.drawImage(image, screenX, screenY, tileSpan, tileSpan);
        }
      }
    }
  }

  /**
   * Tesela cacheada (cargada, cargándose o fallida), o la empieza a cargar
   * si nunca se pidió. El `Image` se guarda en `this.tiles` de entrada,
   * ANTES de que termine de cargar: si no quedara referenciado desde
   * ningún lado mientras tanto, el recolector de basura lo puede recoger a
   * medio cargar (aborta el pedido sin avisar), algo que se nota sobre
   * todo bajo carga pesada — justo cuando más urge que el minimapa sí se
   * vea.
   */
  private getTileImage(zoom: number, x: number, y: number): HTMLImageElement {
    const key = `${zoom}/${x}/${y}`;
    const cached = this.tiles.get(key);
    if (cached) {
      return cached;
    }

    const url = TILE_CONFIG.urlTemplate
      .replace("{z}", String(zoom))
      .replace("{x}", String(x))
      .replace("{y}", String(y));

    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      this.needsRedraw = true;
    };
    image.src = url;
    this.tiles.set(key, image);
    return image;
  }

  /** Dibuja un punto por cada bloque construido (modo construcción). */
  private drawBlockDot(x: number, y: number, color: string): void {
    const ctx = this.context;
    ctx.beginPath();
    ctx.arc(x, y, MINIMAP_CONFIG.blockDotRadiusPx, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.strokeStyle = "rgba(0,0,0,0.4)";
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();
  }

  /** Marca a quien esté en el mismo grupo (ver `ChatPanel`), con su nombre al lado. */
  private drawGroupMember(x: number, y: number, name: string): void {
    const ctx = this.context;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = MINIMAP_CONFIG.groupMemberColor;
    ctx.strokeStyle = "white";
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();

    ctx.font = MINIMAP_CONFIG.labelFont;
    ctx.fillStyle = MINIMAP_CONFIG.labelColor;
    ctx.textAlign = "center";
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 3;
    ctx.strokeText(name, x, y - 9);
    ctx.fillText(name, x, y - 9);
  }

  /** El jugador se dibuja siempre en el punto de la vista que le corresponde. */
  private drawPlayer(geometry: ReturnType<MiniMap["tileGeometry"]>, facing: number): void {
    const ctx = this.context;
    const [x, y] = this.worldToCanvasPoint(geometry, { x: this.playerX, z: this.playerZ });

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
    const world = this.canvasPointToWorld(canvasX, canvasY);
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

    const scale = this.canvas.width / (this.zoomRangeMeters * 2);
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
    const worldBefore = this.expanded ? this.canvasPointToWorld(canvasX, canvasY) : null;

    const factor = event.deltaY > 0 ? MINIMAP_CONFIG.zoomStep : 1 / MINIMAP_CONFIG.zoomStep;
    this.zoomRangeMeters = clamp(
      this.zoomRangeMeters * factor,
      MINIMAP_CONFIG.minRangeMeters,
      MINIMAP_CONFIG.maxRangeMeters,
    );

    if (worldBefore) {
      // Vuelve a centrar para que el punto bajo el cursor no "salte".
      const worldAfter = this.canvasPointToWorld(canvasX, canvasY);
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
