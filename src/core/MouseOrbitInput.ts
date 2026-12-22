// src/core/MouseOrbitInput.ts

export interface LookAngles {
  /** Rotación horizontal alrededor del jugador, en radianes. */
  yaw: number;
  /** Ángulo de elevación de la cámara, en radianes. */
  pitch: number;
}

/**
 * Mantener el click derecho y mover el mouse orienta la cámara (y, en
 * consecuencia, hacia dónde mira y camina el personaje). Al soltar el botón
 * se deja de rotar, para no interferir con el click izquierdo (construir) ni
 * con otros controles de la página.
 */
export class MouseOrbitInput {
  private yaw: number;
  private pitch: number;
  private dragging = false;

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
    window.addEventListener("mouseup", this.handleMouseUp);
    window.addEventListener("mousemove", this.handleMouseMove);
    // Si la ventana pierde el foco con el botón derecho sostenido, nunca
    // llega el mouseup que soltaría el arrastre.
    window.addEventListener("blur", this.handleBlur);
  }

  get angles(): LookAngles {
    return { yaw: this.yaw, pitch: this.pitch };
  }

  /** Igual que mover el mouse, pero con deltas ya en radianes (p. ej. controles táctiles). */
  applyLookDelta(deltaYaw: number, deltaPitch: number): void {
    this.yaw -= deltaYaw;
    this.pitch += deltaPitch;
    this.pitch = Math.min(this.maxPitch, Math.max(this.minPitch, this.pitch));
  }

  private readonly preventContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    if (event.button === 2) {
      this.dragging = true;
    }
  };

  private readonly handleMouseUp = (event: MouseEvent): void => {
    if (event.button === 2) {
      this.dragging = false;
    }
  };

  private readonly handleBlur = (): void => {
    this.dragging = false;
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    if (!this.dragging) {
      return;
    }

    this.yaw -= event.movementX * this.sensitivity;
    // Mover el mouse hacia arriba (movementY negativo) debe hacer que la
    // cámara mire más hacia arriba, no al revés.
    this.pitch += event.movementY * this.sensitivity;
    this.pitch = Math.min(this.maxPitch, Math.max(this.minPitch, this.pitch));
  };

  dispose(): void {
    this.element.removeEventListener("contextmenu", this.preventContextMenu);
    this.element.removeEventListener("mousedown", this.handleMouseDown);
    window.removeEventListener("mouseup", this.handleMouseUp);
    window.removeEventListener("mousemove", this.handleMouseMove);
    window.removeEventListener("blur", this.handleBlur);
  }
}
