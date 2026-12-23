// src/world/BuildManager.ts
import * as THREE from "three";
import { BUILD_CONFIG } from "../core/config";
import { isTypingInField } from "../core/inputGuard";
import type { BlockCollider } from "../geo/types";
import type { NetworkBlock, NetworkClient } from "../network/NetworkClient";

export type ShapeName = (typeof BUILD_CONFIG.shapes)[number];

/** Cuántos bloques de una misma forma caben a la vez (ver `ShapeInstances`); de sobra para una partida normal. */
const INSTANCES_PER_SHAPE = 4000;

interface PlacedBlock {
  shape: ShapeName;
  /** Posición dentro del `InstancedMesh` de esa forma (ver `ShapeInstances`). */
  slot: number;
  color: number;
  scale: number;
  rotationY: number;
  /** Siempre en coordenadas de mundo "de verdad" (no relativas a `renderOrigin`). */
  position: THREE.Vector3;
  aabb: BlockCollider;
}

/**
 * Más allá de esta distancia (metros) del origen de render actual, se
 * recentra (ver `recenterOrigin`): el `instanceMatrix` de un
 * `InstancedMesh` se guarda en un `Float32Array` en la GPU, que a
 * coordenadas de mundo grandes (lejos de Chetumal) ya no tiene precisión
 * de sobra para un bloque de 1 metro — se nota como un tembleque/vibración
 * de los bloques puestos. Guardar cada instancia relativa a un origen que
 * se recentra cerca del jugador mantiene esos números siempre chicos.
 */
const RECENTER_THRESHOLD_M = 1000;

/**
 * Todos los bloques de una misma forma viven en un solo `THREE.InstancedMesh`
 * (una sola llamada de dibujo para, por ejemplo, los 500 cubos que haya,
 * en vez de 500 mallas separadas): construir mucho deja de costar FPS.
 * Los huecos que deja borrar un bloque se tapan moviendo ahí el último
 * ocupado (`count` siempre queda compacto, sin huecos).
 */
interface ShapeInstances {
  mesh: THREE.InstancedMesh;
  /** A qué bloque (id) pertenece cada posición ocupada; `null` en las libres. */
  slotId: (string | null)[];
  /** Cuántas posiciones están ocupadas ahora mismo (siempre las primeras `count`, sin huecos). */
  count: number;
  /** Caja de la forma sin transformar (1 unidad), para calcular el AABB de cada instancia. */
  geometryBounds: THREE.Box3;
}

export interface MinimapBlock {
  x: number;
  z: number;
  color: string;
}

interface AxisSnap {
  name: "x" | "y" | "z";
  sign: number;
}

interface PlacementResult {
  point: THREE.Vector3;
  /** Si está dentro de `BUILD_CONFIG.maxPlaceDistance`: como en Minecraft, fuera de ese alcance no se puede construir ni borrar. */
  inRange: boolean;
}

/**
 * Modo construcción (tecla B), como en Minecraft: coloca formas geométricas
 * de un color, rotación y escala elegibles, apuntando con el mouse. Al
 * apuntar a un bloque ya puesto, el siguiente se "imanta" a su rejilla
 * (como las caras de un bloque de Minecraft) en vez de quedar a mitad de
 * camino. Los bloques se comparten con el resto de jugadores conectados
 * vía `NetworkClient` (si hay uno).
 */
export class BuildManager {
  readonly group: THREE.Group;

  private enabled = false;
  private shapeIndex = 0;
  private colorIndex = 0;
  private rotationY = 0;
  private scale = 1;

  private readonly blocks = new Map<string, PlacedBlock>();
  private readonly shapeInstances: Record<ShapeName, ShapeInstances>;
  /** Ver `RECENTER_THRESHOLD_M`. Arranca en el jugador (siempre cerca de 0 al inicio). */
  private readonly renderOrigin = new THREE.Vector3(0, 0, 0);
  private readonly raycaster = new THREE.Raycaster();
  private raycastTargets: THREE.Object3D[] = [];
  /** Posición del mouse en coordenadas normalizadas (-1 a 1); la cruz del HUD la sigue. */
  private readonly pointerNDC = new THREE.Vector2(0, 0);
  /** Con Shift sostenido se desactiva el imán, para colocar libremente sin pegarse a la rejilla de otro bloque. */
  private shiftHeld = false;
  private onEnableChange: ((enabled: boolean) => void) | null = null;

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

    this.shapeInstances = buildShapeInstances();
    BUILD_CONFIG.shapes.forEach((shape) => this.group.add(this.shapeInstances[shape].mesh));

    this.panel = this.buildPanel();
    container.appendChild(this.panel);

    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    // Si la ventana pierde el foco con Shift sostenido, nunca llega el
    // keyup que lo soltaría y el imán quedaría desactivado para siempre.
    window.addEventListener("blur", this.handleBlur);
    canvasElement.addEventListener("mousedown", this.handleMouseDown);
    window.addEventListener("mousemove", this.handleMouseMove);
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

  /** Se llama cuando este modo se activa, para que Game.ts pueda apagar el modo combate (y viceversa). */
  setOnEnableChange(callback: (enabled: boolean) => void): void {
    this.onEnableChange = callback;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.panel.style.display = enabled ? "flex" : "none";
    if (!enabled && this.ghost) {
      this.ghost.visible = false;
    }
    if (enabled) {
      this.onEnableChange?.(true);
    }
  }

  /** Llamar una vez por cuadro, con la posición actual del jugador. */
  update(playerX: number, playerZ: number): void {
    if (
      Math.abs(playerX - this.renderOrigin.x) > RECENTER_THRESHOLD_M ||
      Math.abs(playerZ - this.renderOrigin.z) > RECENTER_THRESHOLD_M
    ) {
      this.recenterOrigin(playerX, playerZ);
    }

    if (!this.enabled) {
      return;
    }
    this.ensureGhost();
    if (!this.ghost) {
      return;
    }
    const result = this.raycastPlacementPoint();
    this.ghost.visible = true;
    this.ghost.position.copy(result.point);
    const material = this.ghost.material as THREE.MeshStandardMaterial;
    material.color.set(result.inRange ? this.ghostColor ?? 0xffffff : BUILD_CONFIG.outOfRangeColor);
  }

  /** Gira la pieza actual (fantasma y las que se coloquen después). */
  rotate(): void {
    this.rotationY += THREE.MathUtils.degToRad(BUILD_CONFIG.rotationStepDeg);
    this.rotationY %= Math.PI * 2;
    if (this.ghost) {
      this.ghost.rotation.y = this.rotationY;
    }
  }

  scaleUp(): void {
    this.scale = Math.min(BUILD_CONFIG.maxScale, this.scale * BUILD_CONFIG.scaleStep);
    if (this.ghost) {
      this.ghost.scale.setScalar(this.scale);
    }
  }

  scaleDown(): void {
    this.scale = Math.max(BUILD_CONFIG.minScale, this.scale / BUILD_CONFIG.scaleStep);
    if (this.ghost) {
      this.ghost.scale.setScalar(this.scale);
    }
  }

  /** Construye donde apunta el mouse en este momento (para botones táctiles). */
  placeHere(): void {
    this.placeAtCursor();
  }

  /** Borra el bloque al que apunta el mouse en este momento (botones táctiles). */
  removeHere(): void {
    this.removeAtCursor();
  }

  /** Bloques puestos, para dibujarlos también en el minimapa. */
  getBlocksForMinimap(): MinimapBlock[] {
    return Array.from(this.blocks.values()).map((entry) => ({
      x: entry.position.x,
      z: entry.position.z,
      color: toCssColor(entry.color),
    }));
  }

  /** AABB de cada bloque puesto, para que el jugador (y otros) choquen con ellos. */
  getCollisionAABBs(): BlockCollider[] {
    return Array.from(this.blocks.values()).map((entry) => entry.aabb);
  }

  /** Agrega un bloque que otro jugador construyó (no reenvía por red). */
  placeBlockFromNetwork(block: NetworkBlock): void {
    this.spawnBlock(
      block.id,
      (block.shape as ShapeName) ?? "cube",
      block.color,
      block.x,
      block.y,
      block.z,
      block.rotationY ?? 0,
      block.scale ?? 1,
    );
  }

  /** Quita un bloque que otro jugador borró (no reenvía por red). */
  removeBlockFromNetwork(id: string): void {
    this.despawnBlock(id);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (isTypingInField()) {
      return;
    }
    if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
      this.shiftHeld = true;
    }
    if (event.code === "KeyB" && !event.repeat) {
      this.setEnabled(!this.enabled);
      return;
    }
    if (!this.enabled) {
      return;
    }

    if (!event.repeat && event.code.startsWith("Digit")) {
      const shapeNumber = Number(event.code.replace("Digit", ""));
      if (shapeNumber >= 1 && shapeNumber <= BUILD_CONFIG.shapes.length) {
        this.selectShape(shapeNumber - 1);
      }
      return;
    }

    switch (event.code) {
      case "KeyQ":
        if (!event.repeat) {
          this.selectColor((this.colorIndex - 1 + BUILD_CONFIG.colors.length) % BUILD_CONFIG.colors.length);
        }
        break;
      case "KeyE":
        if (!event.repeat) {
          this.selectColor((this.colorIndex + 1) % BUILD_CONFIG.colors.length);
        }
        break;
      case "KeyR":
        this.rotate();
        break;
      case "Equal":
      case "NumpadAdd":
        this.scaleUp();
        break;
      case "Minus":
      case "NumpadSubtract":
        this.scaleDown();
        break;
      case "Delete":
      case "Backspace":
        if (!event.repeat) {
          this.removeAtCursor();
        }
        break;
      default:
        break;
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
      this.shiftHeld = false;
    }
  };

  private readonly handleBlur = (): void => {
    this.shiftHeld = false;
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    if (!this.enabled || event.button !== 0) {
      return;
    }
    this.placeAtCursor();
  };

  /** Sigue la posición del mouse (igual que la cruz del HUD) para apuntar con él a dónde construir. */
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
    const result = this.raycastPlacementPoint();
    if (!result.inRange) {
      return;
    }
    const point = result.point;
    const shape = this.currentShape();
    const color = this.currentColor();
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    this.spawnBlock(id, shape, color, point.x, point.y, point.z, this.rotationY, this.scale);
    this.network?.sendPlaceBlock({
      id,
      shape,
      color,
      x: point.x,
      y: point.y,
      z: point.z,
      rotationY: this.rotationY,
      scale: this.scale,
    });
  }

  private removeAtCursor(): void {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects([this.group], true);
    const hit = hits[0];
    if (!hit || hit.distance > BUILD_CONFIG.maxPlaceDistance) {
      return;
    }
    const id = this.findBlockId(hit);
    if (!id) {
      return;
    }
    this.despawnBlock(id);
    this.network?.sendRemoveBlock(id);
  }

  /** De qué bloque viene un impacto de rayo contra alguno de los `InstancedMesh` por forma. */
  private findBlockId(hit: THREE.Intersection): string | null {
    if (hit.instanceId === undefined) {
      return null;
    }
    for (const shape of BUILD_CONFIG.shapes) {
      const instances = this.shapeInstances[shape];
      if (hit.object === instances.mesh) {
        return instances.slotId[hit.instanceId] ?? null;
      }
    }
    return null;
  }

  private spawnBlock(
    id: string,
    shape: ShapeName,
    color: number,
    x: number,
    y: number,
    z: number,
    rotationY: number,
    scale: number,
  ): void {
    if (this.blocks.has(id)) {
      return;
    }
    const instances = this.shapeInstances[shape];
    if (instances.count >= INSTANCES_PER_SHAPE) {
      console.warn(`Límite de bloques de "${shape}" alcanzado (${INSTANCES_PER_SHAPE}); no se construyó.`);
      return;
    }
    const slot = instances.count;
    instances.count += 1;
    instances.mesh.count = instances.count;
    // `InstancedMesh` solo calcula su "bounding sphere" (para raycasting) la
    // primera vez que hace falta y después nunca la vuelve a tocar; sin
    // esto, quedaría calculada con el número de bloques de ese momento (a
    // veces 0) y los rayos dejarían de detectar los bloques para siempre.
    instances.mesh.boundingSphere = null;
    instances.slotId[slot] = id;

    const position = new THREE.Vector3(x, y, z);
    const scaleVec = new THREE.Vector3(scale, scale, scale);
    const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotationY, 0));

    // Matriz "de verdad" (coordenadas de mundo reales): sirve para la caja
    // de colisión, que el resto del juego compara contra la posición real
    // del jugador. La que se le pasa a la GPU (`setMatrixAt`) usa
    // coordenadas relativas a `renderOrigin` en vez de las reales (ver
    // `RECENTER_THRESHOLD_M`).
    const worldMatrix = new THREE.Matrix4().compose(position, quaternion, scaleVec);
    const instanceMatrix = new THREE.Matrix4().compose(
      position.clone().sub(this.renderOrigin),
      quaternion,
      scaleVec,
    );
    instances.mesh.setMatrixAt(slot, instanceMatrix);
    instances.mesh.instanceMatrix.needsUpdate = true;
    instances.mesh.setColorAt(slot, new THREE.Color(color));
    if (instances.mesh.instanceColor) {
      instances.mesh.instanceColor.needsUpdate = true;
    }

    // Caja alineada a los ejes a partir de la forma real (ya rotada y
    // escalada): simple, pero suficiente para que no se pueda atravesar
    // caminando (igual que los edificios reales, ver BuildingBuilder.ts).
    const box = instances.geometryBounds.clone().applyMatrix4(worldMatrix);
    const aabb: BlockCollider = {
      minX: box.min.x,
      maxX: box.max.x,
      minZ: box.min.z,
      maxZ: box.max.z,
      minY: box.min.y,
      maxY: box.max.y,
    };

    this.blocks.set(id, { shape, slot, color, scale, rotationY, position, aabb });
  }

  /**
   * Recentra el origen de render cerca del jugador (ver `RECENTER_THRESHOLD_M`):
   * reescribe la matriz de cada bloque ya puesto, relativa al nuevo origen,
   * y desplaza `this.group` (que ya no se mueve solo, como un chunk) para
   * compensar — la posición "de verdad" de cada bloque no cambia en nada.
   */
  private recenterOrigin(originX: number, originZ: number): void {
    this.renderOrigin.set(originX, 0, originZ);
    this.group.position.set(originX, 0, originZ);

    for (const entry of this.blocks.values()) {
      const instances = this.shapeInstances[entry.shape];
      const scaleVec = new THREE.Vector3(entry.scale, entry.scale, entry.scale);
      const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, entry.rotationY, 0));
      const instanceMatrix = new THREE.Matrix4().compose(
        entry.position.clone().sub(this.renderOrigin),
        quaternion,
        scaleVec,
      );
      instances.mesh.setMatrixAt(entry.slot, instanceMatrix);
    }
    BUILD_CONFIG.shapes.forEach((shape) => {
      this.shapeInstances[shape].mesh.instanceMatrix.needsUpdate = true;
    });
  }

  private despawnBlock(id: string): void {
    const entry = this.blocks.get(id);
    if (!entry) {
      return;
    }
    const instances = this.shapeInstances[entry.shape];
    const lastSlot = instances.count - 1;

    if (entry.slot !== lastSlot) {
      // Tapa el hueco moviendo ahí la última instancia ocupada, para que
      // `count` siga siendo compacto (sin huecos) y no haya que reescribir
      // el buffer entero.
      const movedId = instances.slotId[lastSlot] ?? null;
      const matrix = new THREE.Matrix4();
      instances.mesh.getMatrixAt(lastSlot, matrix);
      instances.mesh.setMatrixAt(entry.slot, matrix);
      const color = new THREE.Color();
      instances.mesh.getColorAt(lastSlot, color);
      instances.mesh.setColorAt(entry.slot, color);
      instances.slotId[entry.slot] = movedId;
      if (movedId) {
        const movedEntry = this.blocks.get(movedId);
        if (movedEntry) {
          movedEntry.slot = entry.slot;
        }
      }
    }

    instances.slotId[lastSlot] = null;
    instances.count -= 1;
    instances.mesh.count = instances.count;
    instances.mesh.boundingSphere = null;
    instances.mesh.instanceMatrix.needsUpdate = true;
    if (instances.mesh.instanceColor) {
      instances.mesh.instanceColor.needsUpdate = true;
    }

    this.blocks.delete(id);
  }

  /**
   * Punto donde caería un bloque apuntando con el mouse (`pointerNDC`, la
   * cruz del HUD lo sigue), con el mismo límite de alcance que en
   * Minecraft: más allá de `BUILD_CONFIG.maxPlaceDistance` se sigue
   * mostrando el fantasma (en rojo) pero no se puede construir ni borrar ahí.
   */
  private raycastPlacementPoint(): PlacementResult {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.raycastTargets, true);
    const hit = hits[0];
    const halfSize = (this.scale * BUILD_CONFIG.unitSize) / 2;

    if (hit && hit.distance <= BUILD_CONFIG.maxPlaceDistance) {
      const localNormal = hit.face?.normal ?? new THREE.Vector3(0, 1, 0);
      const normal = localNormal.clone().transformDirection(hit.object.matrixWorld);

      // "Imán": si se apunta a un bloque ya puesto, la nueva pieza se
      // ajusta exactamente contra esa cara (como en Minecraft) en vez de
      // quedar a la posición exacta del rayo. Con Shift sostenido se
      // desactiva, para poder colocarlo libremente en cualquier punto.
      const targetId = this.findBlockId(hit);
      const target = targetId ? this.blocks.get(targetId) : undefined;
      if (target && !this.shiftHeld) {
        return { point: this.snapToBlock(target, normal), inRange: true };
      }

      // Por si acaso la normal del impacto mirara "hacia abajo" (no
      // debería pasar con los planos planos del suelo, pero es una red de
      // seguridad barata): forzarla hacia arriba evita que el bloque se
      // hunda bajo el suelo al construir.
      if (normal.y < 0) {
        normal.negate();
      }
      const point = hit.point.clone().addScaledVector(normal, halfSize);
      point.y = Math.max(point.y, halfSize);
      return { point, inRange: true };
    }

    // Nada a la vista dentro del alcance (o lo que hay está más lejos que
    // el límite): se muestra el fantasma al límite de alcance, en rojo, para
    // que quede claro que ahí no se puede construir. Usa la dirección real
    // del rayo (hacia donde apunta la cruz/mouse), no hacia donde mira la
    // cámara, que en tercera persona es un punto distinto (el jugador).
    const point = this.raycaster.ray.origin
      .clone()
      .addScaledVector(this.raycaster.ray.direction, BUILD_CONFIG.maxPlaceDistance);
    point.y = Math.max(point.y, halfSize);
    return { point, inRange: false };
  }

  /** Ajusta la posición para que la nueva pieza quede pegada a `target`, cara a cara. */
  private snapToBlock(target: PlacedBlock, normal: THREE.Vector3): THREE.Vector3 {
    const axis = dominantAxis(normal);
    const existingHalf = (target.scale * BUILD_CONFIG.unitSize) / 2;
    const newHalf = (this.scale * BUILD_CONFIG.unitSize) / 2;

    const point = target.position.clone();
    point[axis.name] += axis.sign * (existingHalf + newHalf);
    point.y = Math.max(point.y, newHalf);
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
    this.ghost.rotation.y = this.rotationY;
    this.ghost.scale.setScalar(this.scale);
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

    const transformRow = document.createElement("div");
    transformRow.className = "build-panel__row";
    transformRow.append(
      this.createToolButton("⟳ Rotar", () => this.rotate()),
      this.createToolButton("− Escala", () => this.scaleDown()),
      this.createToolButton("+ Escala", () => this.scaleUp()),
    );

    const hint = document.createElement("div");
    hint.className = "build-panel__hint";
    hint.textContent =
      "Clic: construir · Supr: borrar · 1-5: forma · Q/E: color · R: rotar · +/-: escala · Shift: sin imán · B: salir";

    panel.append(shapesRow, colorsRow, transformRow, hint);
    panel.style.display = "none";
    this.updateSelectionStyles();
    return panel;
  }

  private createToolButton(label: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "build-panel__tool";
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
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

function dominantAxis(normal: THREE.Vector3): AxisSnap {
  const absX = Math.abs(normal.x);
  const absY = Math.abs(normal.y);
  const absZ = Math.abs(normal.z);

  if (absY >= absX && absY >= absZ) {
    return { name: "y", sign: normal.y >= 0 ? 1 : -1 };
  }
  if (absX >= absZ) {
    return { name: "x", sign: normal.x >= 0 ? 1 : -1 };
  }
  return { name: "z", sign: normal.z >= 0 ? 1 : -1 };
}

/** Un `InstancedMesh` por forma (ver `ShapeInstances`): todos los bloques puestos de esa forma comparten una sola llamada de dibujo. */
function buildShapeInstances(): Record<ShapeName, ShapeInstances> {
  const entries = BUILD_CONFIG.shapes.map((shape): [ShapeName, ShapeInstances] => {
    const geometry = createShapeGeometry(shape);
    geometry.computeBoundingBox();
    const material = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    const mesh = new THREE.InstancedMesh(geometry, material, INSTANCES_PER_SHAPE);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    // Que no proyecten sombra ahorra bastante con muchos bloques puestos;
    // igual reciben la sombra de edificios y de otros bloques.
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.name = `PlacedBlocks_${shape}`;
    // La esfera de culling de un InstancedMesh no se recalcula sola al
    // mover instancias lejos del origen; sin esto, el renderer los
    // descarta (cree que están vacíos) en cuanto la cámara se aleja.
    mesh.frustumCulled = false;

    return [
      shape,
      {
        mesh,
        slotId: new Array(INSTANCES_PER_SHAPE).fill(null),
        count: 0,
        geometryBounds: geometry.boundingBox?.clone() ?? new THREE.Box3(),
      },
    ];
  });
  return Object.fromEntries(entries) as Record<ShapeName, ShapeInstances>;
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
