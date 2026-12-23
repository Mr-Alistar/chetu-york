// src/core/InputManager.ts
import { isTypingInField } from "./inputGuard";

/**
 * Estado de entrada del jugador: movimiento WASD / flechas y salto
 * (espacio) desde teclado, más un eje de movimiento "virtual" que puede
 * poner el joystick táctil (ver `TouchControls`), sumado al del teclado.
 */
export class InputManager {
  private readonly pressedKeys = new Set<string>();
  private jumpRequested = false;
  private cameraCycleRequested = false;
  private touchAxisX = 0;
  private touchAxisZ = 0;

  constructor() {
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    // Si la ventana pierde el foco (alt-tab, cambiar de pestaña) el
    // navegador no entrega el keyup de las teclas que seguían presionadas:
    // sin esto, el personaje se queda caminando solo para siempre.
    window.addEventListener("blur", this.handleBlur);
    // Igual si el foco pasa a un campo de texto (p. ej. abrir el chat) con
    // una tecla de movimiento ya sostenida: sin esto, el personaje se
    // sigue moviendo mientras se escribe.
    window.addEventListener("focusin", this.handleFocusIn);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (isTypingInField()) {
      return;
    }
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

  private readonly handleBlur = (): void => {
    this.pressedKeys.clear();
  };

  private readonly handleFocusIn = (): void => {
    if (isTypingInField()) {
      this.pressedKeys.clear();
    }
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

  /** Simula una pulsación de espacio (botón de salto táctil). */
  requestJump(): void {
    this.jumpRequested = true;
  }

  /** Simula una pulsación de "C" (botón de cámara táctil). */
  requestCameraCycle(): void {
    this.cameraCycleRequested = true;
  }

  /** Eje de movimiento del joystick táctil, cada componente entre -1 y 1. */
  get touchMoveAxisX(): number {
    return this.touchAxisX;
  }

  get touchMoveAxisZ(): number {
    return this.touchAxisZ;
  }

  setTouchMoveAxis(x: number, z: number): void {
    this.touchAxisX = x;
    this.touchAxisZ = z;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
    window.removeEventListener("focusin", this.handleFocusIn);
  }
}
