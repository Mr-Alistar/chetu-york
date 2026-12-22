// src/core/MouseOrbitInput.ts

export interface LookAngles {
  /** Rotación horizontal alrededor del jugador, en radianes. */
  yaw: number;
  /** Ángulo de elevación de la cámara, en radianes. */
  pitch: number;
}

/**
 * Mover el mouse orienta la cámara (y, en consecuencia, hacia dónde mira y
 * camina el personaje), sin necesidad de mantener ningún botón presionado.
 * Un primer clic activa el bloqueo del puntero (Pointer Lock) del
 * navegador, que es lo que permite leer el movimiento del mouse sin límite
 * aunque el cursor "se saldría" de la pantalla; el navegador lo libera con
 * `Esc`, y un clic vuelve a activarlo.
 */
export class MouseOrbitInput {
  private yaw: number;
  private pitch: number;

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
    this.element.addEventListener("click", this.requestPointerLock);
    document.addEventListener("mousemove", this.handleMouseMove);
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

  private readonly requestPointerLock = (): void => {
    if (document.pointerLockElement !== this.element) {
      this.element.requestPointerLock();
    }
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    if (document.pointerLockElement !== this.element) {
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
    this.element.removeEventListener("click", this.requestPointerLock);
    document.removeEventListener("mousemove", this.handleMouseMove);
  }
}
