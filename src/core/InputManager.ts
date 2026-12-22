// src/core/InputManager.ts

/** Estado de entrada del jugador: movimiento WASD / flechas y salto (espacio). */
export class InputManager {
  private readonly pressedKeys = new Set<string>();
  private jumpRequested = false;
  private cameraCycleRequested = false;

  constructor() {
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!event.repeat) {
      if (event.code === "Space") {
        this.jumpRequested = true;
      }
      if (event.code === "KeyC") {
        this.cameraCycleRequested = true;
      }
    }
    this.pressedKeys.add(event.code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.code);
  };

  get moveForward(): boolean {
    return this.pressedKeys.has("KeyW") || this.pressedKeys.has("ArrowUp");
  }

  get moveBackward(): boolean {
    return this.pressedKeys.has("KeyS") || this.pressedKeys.has("ArrowDown");
  }

  get moveLeft(): boolean {
    return this.pressedKeys.has("KeyA") || this.pressedKeys.has("ArrowLeft");
  }

  get moveRight(): boolean {
    return this.pressedKeys.has("KeyD") || this.pressedKeys.has("ArrowRight");
  }

  /** Devuelve `true` una sola vez por cada pulsación de espacio (no por repetición). */
  consumeJumpRequest(): boolean {
    if (this.jumpRequested) {
      this.jumpRequested = false;
      return true;
    }
    return false;
  }

  /** Devuelve `true` una sola vez por cada pulsación de "C" (cambiar cámara). */
  consumeCameraCycleRequest(): boolean {
    if (this.cameraCycleRequested) {
      this.cameraCycleRequested = false;
      return true;
    }
    return false;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
  }
}
