// src/ui/Hud.ts

/** Overlay discreto con FPS, coordenadas, controles y atribución OSM. */
export class Hud {
  private readonly root: HTMLDivElement;
  private readonly fpsLabel: HTMLDivElement;
  private readonly coordsLabel: HTMLDivElement;
  private readonly cameraModeLabel: HTMLDivElement;
  private readonly crosshair: HTMLDivElement;

  private frameCount = 0;
  private elapsedSinceUpdate = 0;

  constructor(container: HTMLElement) {
    this.root = document.createElement("div");
    this.root.className = "hud";

    const topLeft = document.createElement("div");
    topLeft.className = "hud__corner hud__top-left";
    this.fpsLabel = document.createElement("div");
    this.coordsLabel = document.createElement("div");
    this.cameraModeLabel = document.createElement("div");
    topLeft.append(this.fpsLabel, this.coordsLabel, this.cameraModeLabel);

    const bottomLeft = document.createElement("div");
    bottomLeft.className = "hud__corner hud__bottom-left";
    bottomLeft.textContent =
      "WASD / Flechas: mover · Clic derecho + mover mouse: mirar · Espacio: saltar · C: cámara · Clic en el minimapa: ampliar";

    const bottomRight = document.createElement("div");
    bottomRight.className = "hud__corner hud__bottom-right";
    bottomRight.innerHTML =
      'Datos del mapa © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">colaboradores de OpenStreetMap</a> (ODbL)';

    this.crosshair = document.createElement("div");
    this.crosshair.className = "hud__crosshair";
    this.crosshair.append(
      this.createCrosshairArm("hud__crosshair-arm--h"),
      this.createCrosshairArm("hud__crosshair-arm--v"),
    );
    this.crosshair.style.left = `${window.innerWidth / 2}px`;
    this.crosshair.style.top = `${window.innerHeight / 2}px`;

    this.root.append(topLeft, bottomLeft, bottomRight, this.crosshair);
    container.appendChild(this.root);

    this.fpsLabel.textContent = "FPS: --";
    this.coordsLabel.textContent = "X: 0.0  Z: 0.0";

    window.addEventListener("mousemove", this.handleMouseMove);
  }

  /** La cruz sigue la posición real del mouse (ahora que la cámara usa clic derecho, el cursor se ve y se mueve libre). */
  private readonly handleMouseMove = (event: MouseEvent): void => {
    this.crosshair.style.left = `${event.clientX}px`;
    this.crosshair.style.top = `${event.clientY}px`;
  };

  update(deltaSeconds: number, positionX: number, positionZ: number): void {
    this.frameCount += 1;
    this.elapsedSinceUpdate += deltaSeconds;

    if (this.elapsedSinceUpdate >= 0.5) {
      const fps = Math.round(this.frameCount / this.elapsedSinceUpdate);
      this.fpsLabel.textContent = `FPS: ${fps}`;
      this.frameCount = 0;
      this.elapsedSinceUpdate = 0;
    }

    this.coordsLabel.textContent = `X: ${positionX.toFixed(1)}  Z: ${positionZ.toFixed(1)}`;
  }

  setCameraModeLabel(label: string): void {
    this.cameraModeLabel.textContent = `Cámara: ${label}`;
  }

  private createCrosshairArm(className: string): HTMLDivElement {
    const arm = document.createElement("div");
    arm.className = `hud__crosshair-arm ${className}`;
    return arm;
  }
}
