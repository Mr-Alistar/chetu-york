// src/world/BuildManager.ts
import * as THREE from "three";
import { BUILD_CONFIG } from "../core/config";
import type { NetworkBlock, NetworkClient } from "../network/NetworkClient";

export type ShapeName = (typeof BUILD_CONFIG.shapes)[number];

interface PlacedBlock {
  mesh: THREE.Mesh;
  shape: ShapeName;
  color: number;
}

export interface MinimapBlock {
  x: number;
  z: number;
  color: string;
}

/**
 * Modo construcción (tecla B), como en Minecraft: coloca formas geométricas
 * de un color elegible apuntando con la cámara. Los bloques se comparten
 * con el resto de jugadores conectados vía `NetworkClient` (si hay uno).
 */
export class BuildManager {
  readonly group: THREE.Group;

  private enabled = false;
  private shapeIndex = 0;
  private colorIndex = 0;

  private readonly blocks = new Map<string, PlacedBlock>();
  private readonly raycaster = new THREE.Raycaster();
  private raycastTargets: THREE.Object3D[] = [];
  /** Posición del mouse en coordenadas normalizadas (-1 a 1), para apuntar con él. */
  private readonly pointerNDC = new THREE.Vector2(0, 0);

  private ghost: THREE.Mesh | null = null;
  private ghostShape: ShapeName | null = null;
  private ghostColor: number | null = null;

  private readonly panel: HTMLDivElement;
  private readonly shapeButtons: HTMLButtonElement[] = [];
  private readonly colorButtons: HTMLButtonElement[] = [];

  constructor(
    container: HTMLElement,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly canvasElement: HTMLElement,
    private network: NetworkClient | null,
  ) {
    this.group = new THREE.Group();
    this.group.name = "PlacedBlocks";

    this.panel = this.buildPanel();
    container.appendChild(this.panel);

    window.addEventListener("keydown", this.handleKeyDown);
    canvasElement.addEventListener("mousedown", this.handleMouseDown);
    canvasElement.addEventListener("mousemove", this.handleMouseMove);
  }

  /** Objetos contra los que se puede construir/apuntar (mundo + bloques ya puestos). */
  setRaycastTargets(targets: THREE.Object3D[]): void {
    this.raycastTargets = targets;
  }

  /** Conecta (o desconecta) el cliente de red usado para compartir los bloques. */
  setNetwork(network: NetworkClient | null): void {
    this.network = network;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.panel.style.display = enabled ? "flex" : "none";
    if (!enabled && this.ghost) {
      this.ghost.visible = false;
    }
  }

  /** Llamar una vez por cuadro: solo hace algo si el modo está activo. */
  update(): void {
    if (!this.enabled) {
      return;
    }
    this.ensureGhost();
    if (!this.ghost) {
      return;
    }
    this.ghost.visible = true;
    this.ghost.position.copy(this.raycastPlacementPoint());
  }

  /** Bloques puestos, para dibujarlos también en el minimapa. */
  getBlocksForMinimap(): MinimapBlock[] {
    return Array.from(this.blocks.values()).map((entry) => ({
      x: entry.mesh.position.x,
      z: entry.mesh.position.z,
      color: toCssColor(entry.color),
    }));
  }

  /** Agrega un bloque que otro jugador construyó (no reenvía por red). */
  placeBlockFromNetwork(block: NetworkBlock): void {
    this.spawnBlock(block.id, (block.shape as ShapeName) ?? "cube", block.color, block.x, block.y, block.z);
  }

  /** Quita un bloque que otro jugador borró (no reenvía por red). */
  removeBlockFromNetwork(id: string): void {
    this.despawnBlock(id);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) {
      return;
    }
    if (event.code === "KeyB") {
      this.setEnabled(!this.enabled);
      return;
    }
    if (!this.enabled) {
      return;
    }

    if (event.code.startsWith("Digit")) {
      const shapeNumber = Number(event.code.replace("Digit", ""));
      if (shapeNumber >= 1 && shapeNumber <= BUILD_CONFIG.shapes.length) {
        this.selectShape(shapeNumber - 1);
      }
      return;
    }
    if (event.code === "KeyQ") {
      this.selectColor((this.colorIndex - 1 + BUILD_CONFIG.colors.length) % BUILD_CONFIG.colors.length);
    } else if (event.code === "KeyE") {
      this.selectColor((this.colorIndex + 1) % BUILD_CONFIG.colors.length);
    } else if (event.code === "Delete" || event.code === "Backspace") {
      this.removeAtCursor();
    }
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    if (!this.enabled || event.button !== 0) {
      return;
    }
    this.placeAtCursor();
  };

  /** Sigue la posición del mouse para apuntar con él a dónde construir. */
  private readonly handleMouseMove = (event: MouseEvent): void => {
    const rect = this.canvasElement.getBoundingClientRect();
    this.pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  };

  private selectShape(index: number): void {
    this.shapeIndex = index;
    this.updateSelectionStyles();
  }

  private selectColor(index: number): void {
    this.colorIndex = index;
    this.updateSelectionStyles();
  }

  private currentShape(): ShapeName {
    return BUILD_CONFIG.shapes[this.shapeIndex] ?? "cube";
  }

  private currentColor(): number {
    return BUILD_CONFIG.colors[this.colorIndex] ?? 0xffffff;
  }

  private placeAtCursor(): void {
    const point = this.raycastPlacementPoint();
    const shape = this.currentShape();
    const color = this.currentColor();
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    this.spawnBlock(id, shape, color, point.x, point.y, point.z);
    this.network?.sendPlaceBlock({ id, shape, color, x: point.x, y: point.y, z: point.z });
  }

  private removeAtCursor(): void {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.group.children, true);
    const id = hits[0]?.object.userData["blockId"] as string | undefined;
    if (!id) {
      return;
    }
    this.despawnBlock(id);
    this.network?.sendRemoveBlock(id);
  }

  private spawnBlock(id: string, shape: ShapeName, color: number, x: number, y: number, z: number): void {
    if (this.blocks.has(id)) {
      return;
    }
    const mesh = new THREE.Mesh(createShapeGeometry(shape), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData["blockId"] = id;

    this.group.add(mesh);
    this.blocks.set(id, { mesh, shape, color });
  }

  private despawnBlock(id: string): void {
    const entry = this.blocks.get(id);
    if (!entry) {
      return;
    }
    this.group.remove(entry.mesh);
    entry.mesh.geometry.dispose();
    (entry.mesh.material as THREE.Material).dispose();
    this.blocks.delete(id);
  }

  /** Punto donde caería un bloque apuntando con el mouse (`pointerNDC`). */
  private raycastPlacementPoint(): THREE.Vector3 {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.raycastTargets, true);
    const hit = hits[0];

    if (hit) {
      const localNormal = hit.face?.normal ?? new THREE.Vector3(0, 1, 0);
      const normal = localNormal.clone().transformDirection(hit.object.matrixWorld);
      // Algunas vías reales quedan con el devanado invertido (ver
      // RoadBuilder.ts) y su normal geométrica apunta hacia abajo; forzar
      // que la normal de colocación siempre mire "hacia arriba" evita que
      // el bloque se hunda bajo el suelo al construir sobre una de ellas.
      if (normal.y < 0) {
        normal.negate();
      }
      const point = hit.point.clone().addScaledVector(normal, 0.5);
      point.y = Math.max(point.y, 0.5);
      return point;
    }

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const point = this.camera.position.clone().addScaledVector(forward, BUILD_CONFIG.maxPlaceDistance);
    point.y = Math.max(point.y, 0.5);
    return point;
  }

  private ensureGhost(): void {
    const shape = this.currentShape();
    const color = this.currentColor();
    if (this.ghost && this.ghostShape === shape && this.ghostColor === color) {
      return;
    }

    if (this.ghost) {
      this.scene.remove(this.ghost);
      this.ghost.geometry.dispose();
      (this.ghost.material as THREE.Material).dispose();
    }

    const material = new THREE.MeshStandardMaterial({
      color,
      transparent: true,
      opacity: BUILD_CONFIG.ghostOpacity,
      depthWrite: false,
    });
    this.ghost = new THREE.Mesh(createShapeGeometry(shape), material);
    this.scene.add(this.ghost);
    this.ghostShape = shape;
    this.ghostColor = color;
  }

  private buildPanel(): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "build-panel";

    const shapesRow = document.createElement("div");
    shapesRow.className = "build-panel__row";
    BUILD_CONFIG.shapes.forEach((shape, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "build-panel__shape";
      button.textContent = BUILD_CONFIG.shapeLabels[shape] ?? shape;
      button.addEventListener("click", () => this.selectShape(index));
      shapesRow.appendChild(button);
      this.shapeButtons.push(button);
    });

    const colorsRow = document.createElement("div");
    colorsRow.className = "build-panel__row";
    BUILD_CONFIG.colors.forEach((color, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "build-panel__color";
      button.style.backgroundColor = toCssColor(color);
      button.addEventListener("click", () => this.selectColor(index));
      colorsRow.appendChild(button);
      this.colorButtons.push(button);
    });

    const hint = document.createElement("div");
    hint.className = "build-panel__hint";
    hint.textContent = "Clic: construir · Supr: borrar · 1-5: forma · Q/E: color · B: salir";

    panel.append(shapesRow, colorsRow, hint);
    panel.style.display = "none";
    this.updateSelectionStyles();
    return panel;
  }

  private updateSelectionStyles(): void {
    this.shapeButtons.forEach((button, index) => {
      button.classList.toggle("is-selected", index === this.shapeIndex);
    });
    this.colorButtons.forEach((button, index) => {
      button.classList.toggle("is-selected", index === this.colorIndex);
    });
  }
}

function createShapeGeometry(shape: ShapeName): THREE.BufferGeometry {
  switch (shape) {
    case "sphere":
      return new THREE.SphereGeometry(0.5, 16, 12);
    case "cylinder":
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
    case "cone":
      return new THREE.ConeGeometry(0.5, 1, 16);
    case "pyramid": {
      const geometry = new THREE.ConeGeometry(0.7, 1, 4);
      geometry.rotateY(Math.PI / 4);
      return geometry;
    }
    case "cube":
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

function toCssColor(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}
