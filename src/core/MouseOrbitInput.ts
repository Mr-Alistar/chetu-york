// src/core/MouseOrbitInput.ts

export interface LookAngles {
  /** Rotación horizontal alrededor del jugador, en radianes. */
  yaw: number;
  /** Ángulo de elevación de la cámara, en radianes. */
  pitch: number;
}

/**
 * Mientras se mantiene presionado el botón derecho del mouse, arrastrarlo
 * orienta la cámara (y, en consecuencia, hacia dónde camina el personaje).
 * El clic izquierdo queda libre para otras interacciones futuras.
 */
export class MouseOrbitInput {
  private yaw: number;
  private pitch: number;
  private dragging = false;
  private lastClientX = 0;
  private lastClientY = 0;

  constructor(
    private readonly element: HTMLElement,
    initialYaw: number,
    initialPitch: number,
    private readonly minPitch: number,
    private readonly maxPitch: number,
    private readonly sensitivity: number,
  ) {
    this.yaw = initialYaw;
    this.pitch = initialPitch;

    this.element.addEventListener("contextmenu", this.preventContextMenu);
    this.element.addEventListener("mousedown", this.handleMouseDown);
    window.addEventListener("mousemove", this.handleMouseMove);
    window.addEventListener("mouseup", this.handleMouseUp);
  }

  get angles(): LookAngles {
    return { yaw: this.yaw, pitch: this.pitch };
  }

  /** Igual que arrastrar con el mouse, pero con deltas ya en radianes (p. ej. controles táctiles). */
  applyLookDelta(deltaYaw: number, deltaPitch: number): void {
    this.yaw -= deltaYaw;
    this.pitch -= deltaPitch;
    this.pitch = Math.min(this.maxPitch, Math.max(this.minPitch, this.pitch));
  }

  private readonly preventContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    if (event.button !== 2) {
      return;
    }
    this.dragging = true;
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    if (!this.dragging) {
      return;
    }

    const deltaX = event.clientX - this.lastClientX;
    const deltaY = event.clientY - this.lastClientY;
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;

    this.yaw -= deltaX * this.sensitivity;
    this.pitch -= deltaY * this.sensitivity;
    this.pitch = Math.min(this.maxPitch, Math.max(this.minPitch, this.pitch));
  };

  private readonly handleMouseUp = (event: MouseEvent): void => {
    if (event.button !== 2) {
      return;
    }
    this.dragging = false;
  };

  dispose(): void {
    this.element.removeEventListener("contextmenu", this.preventContextMenu);
    this.element.removeEventListener("mousedown", this.handleMouseDown);
    window.removeEventListener("mousemove", this.handleMouseMove);
    window.removeEventListener("mouseup", this.handleMouseUp);
  }
}
