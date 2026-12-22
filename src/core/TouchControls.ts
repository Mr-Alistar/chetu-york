// src/core/TouchControls.ts
import type { BuildManager } from "../world/BuildManager";
import { TOUCH_CONFIG } from "./config";
import type { InputManager } from "./InputManager";
import type { MouseOrbitInput } from "./MouseOrbitInput";

/**
 * Controles para pantalla táctil (celular/tablet): un joystick virtual
 * (abajo a la izquierda) para moverse, arrastrar el dedo por el resto de
 * la pantalla para mirar alrededor (equivale al clic derecho + arrastre
 * del mouse) y botones para saltar, cambiar de cámara y construir. Solo
 * tiene sentido crearla si el dispositivo tiene pantalla táctil.
 */
export class TouchControls {
  static isTouchDevice(): boolean {
    return "ontouchstart" in window || navigator.maxTouchPoints > 0;
  }

  private readonly lookLayer: HTMLDivElement;
  private readonly joystickBase: HTMLDivElement;
  private readonly joystickKnob: HTMLDivElement;
  private readonly placeButton: HTMLButtonElement;
  private readonly removeButton: HTMLButtonElement;

  private joystickTouchId: number | null = null;
  private joystickCenter = { x: 0, y: 0 };

  private lookTouchId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;

  constructor(
    container: HTMLElement,
    private readonly input: InputManager,
    private readonly mouseOrbit: MouseOrbitInput,
    private readonly buildManager: BuildManager,
  ) {
    const root = document.createElement("div");
    root.className = "touch-controls";

    this.lookLayer = document.createElement("div");
    this.lookLayer.className = "touch-controls__look-layer";

    this.joystickBase = document.createElement("div");
    this.joystickBase.className = "touch-controls__joystick-base";
    this.joystickKnob = document.createElement("div");
    this.joystickKnob.className = "touch-controls__joystick-knob";
    this.joystickBase.appendChild(this.joystickKnob);

    const buttons = document.createElement("div");
    buttons.className = "touch-controls__buttons";

    const jumpButton = this.createButton("Saltar", "touch-controls__button");
    jumpButton.addEventListener("touchstart", (event) => {
      event.preventDefault();
      this.input.requestJump();
    });

    const cameraButton = this.createButton("Cámara", "touch-controls__button");
    cameraButton.addEventListener("touchstart", (event) => {
      event.preventDefault();
      this.input.requestCameraCycle();
    });

    const buildButton = this.createButton("Construir", "touch-controls__button");
    buildButton.addEventListener("touchstart", (event) => {
      event.preventDefault();
      this.buildManager.setEnabled(!this.buildManager.isEnabled());
      this.updateBuildButtonsVisibility();
    });

    this.placeButton = this.createButton("Poner", "touch-controls__button touch-controls__button--accent");
    this.placeButton.addEventListener("touchstart", (event) => {
      event.preventDefault();
      this.buildManager.placeHere();
    });

    this.removeButton = this.createButton("Quitar", "touch-controls__button touch-controls__button--accent");
    this.removeButton.addEventListener("touchstart", (event) => {
      event.preventDefault();
      this.buildManager.removeHere();
    });

    buttons.append(jumpButton, cameraButton, buildButton, this.placeButton, this.removeButton);
    this.updateBuildButtonsVisibility();

    root.append(this.lookLayer, this.joystickBase, buttons);
    container.appendChild(root);

    this.joystickBase.addEventListener("touchstart", this.handleJoystickStart, { passive: false });
    this.lookLayer.addEventListener("touchstart", this.handleLookStart, { passive: false });
    window.addEventListener("touchmove", this.handleTouchMove, { passive: false });
    window.addEventListener("touchend", this.handleTouchEnd);
    window.addEventListener("touchcancel", this.handleTouchEnd);
  }

  private createButton(label: string, className: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    return button;
  }

  private updateBuildButtonsVisibility(): void {
    const show = this.buildManager.isEnabled() ? "block" : "none";
    this.placeButton.style.display = show;
    this.removeButton.style.display = show;
  }

  private readonly handleJoystickStart = (event: TouchEvent): void => {
    event.preventDefault();
    const touch = event.changedTouches[0];
    if (!touch || this.joystickTouchId !== null) {
      return;
    }
    this.joystickTouchId = touch.identifier;
    const rect = this.joystickBase.getBoundingClientRect();
    this.joystickCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };

  private readonly handleLookStart = (event: TouchEvent): void => {
    event.preventDefault();
    const touch = event.changedTouches[0];
    if (!touch || this.lookTouchId !== null) {
      return;
    }
    this.lookTouchId = touch.identifier;
    this.lastLookX = touch.clientX;
    this.lastLookY = touch.clientY;
  };

  private readonly handleTouchMove = (event: TouchEvent): void => {
    Array.from(event.changedTouches).forEach((touch) => {
      if (touch.identifier === this.joystickTouchId) {
        event.preventDefault();
        this.updateJoystick(touch.clientX, touch.clientY);
      } else if (touch.identifier === this.lookTouchId) {
        event.preventDefault();
        const deltaX = touch.clientX - this.lastLookX;
        const deltaY = touch.clientY - this.lastLookY;
        this.lastLookX = touch.clientX;
        this.lastLookY = touch.clientY;
        this.mouseOrbit.applyLookDelta(
          deltaX * TOUCH_CONFIG.lookSensitivity,
          deltaY * TOUCH_CONFIG.lookSensitivity,
        );
      }
    });
  };

  private readonly handleTouchEnd = (event: TouchEvent): void => {
    Array.from(event.changedTouches).forEach((touch) => {
      if (touch.identifier === this.joystickTouchId) {
        this.joystickTouchId = null;
        this.input.setTouchMoveAxis(0, 0);
        this.joystickKnob.style.transform = "translate(0px, 0px)";
      } else if (touch.identifier === this.lookTouchId) {
        this.lookTouchId = null;
      }
    });
  };

  private updateJoystick(clientX: number, clientY: number): void {
    const radius = TOUCH_CONFIG.joystickRadiusPx;
    const dx = clientX - this.joystickCenter.x;
    const dy = clientY - this.joystickCenter.y;
    const distance = Math.min(radius, Math.hypot(dx, dy));
    const angle = Math.atan2(dy, dx);
    const knobX = Math.cos(angle) * distance;
    const knobY = Math.sin(angle) * distance;
    this.joystickKnob.style.transform = `translate(${knobX}px, ${knobY}px)`;

    let normX = knobX / radius;
    let normZ = knobY / radius;
    if (Math.hypot(normX, normZ) < TOUCH_CONFIG.joystickDeadZone) {
      normX = 0;
      normZ = 0;
    }
    this.input.setTouchMoveAxis(normX, normZ);
  }
}
