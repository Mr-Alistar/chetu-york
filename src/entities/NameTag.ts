// src/entities/NameTag.ts
import * as THREE from "three";

const CANVAS_WIDTH = 256;
const CANVAS_HEIGHT = 80;

/**
 * Etiqueta sobre un jugador: un sprite (así siempre mira a la cámara) con su
 * nombre y, si tiene el PvP activado, una barra de vida debajo (para saber
 * a quién se le puede disparar y cuánta vida le queda).
 */
export class NameTag {
  readonly sprite: THREE.Sprite;

  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private name: string;
  private healthRatio: number | null = null;

  constructor(name: string, heightAbovePlayer: number) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = CANVAS_WIDTH;
    this.canvas.height = CANVAS_HEIGHT;

    const context = this.canvas.getContext("2d");
    if (!context) {
      throw new Error("No se pudo crear el lienzo de la etiqueta de nombre.");
    }
    this.context = context;

    this.texture = new THREE.CanvasTexture(this.canvas);
    const material = new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      depthTest: false,
    });
    this.sprite = new THREE.Sprite(material);
    this.sprite.scale.set(1.6, 0.5, 1);
    this.sprite.position.y = heightAbovePlayer;
    this.sprite.renderOrder = 999;

    this.name = name;
    this.redraw();
  }

  setText(name: string): void {
    this.name = name;
    this.redraw();
  }

  /** Muestra (o quita, con `null`) una barra de vida bajo el nombre: solo tiene sentido si ese jugador tiene el PvP activado. */
  setHealth(ratio: number | null): void {
    this.healthRatio = ratio === null ? null : THREE.MathUtils.clamp(ratio, 0, 1);
    this.redraw();
  }

  private redraw(): void {
    const ctx = this.context;
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    ctx.fillStyle = "rgba(10, 16, 20, 0.5)";
    roundRect(ctx, 4, 14, CANVAS_WIDTH - 8, 36, 10);
    ctx.fill();

    ctx.font = "bold 28px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(this.name.slice(0, 16), CANVAS_WIDTH / 2, 32);

    if (this.healthRatio !== null) {
      const barX = 24;
      const barY = 56;
      const barWidth = CANVAS_WIDTH - 48;
      const barHeight = 14;
      ctx.fillStyle = "rgba(10, 16, 20, 0.6)";
      roundRect(ctx, barX, barY, barWidth, barHeight, 6);
      ctx.fill();
      ctx.fillStyle = this.healthRatio > 0.3 ? "#5fd35f" : "#e14a4a";
      roundRect(ctx, barX + 2, barY + 2, Math.max(0, barWidth - 4) * this.healthRatio, barHeight - 4, 4);
      ctx.fill();
    }

    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    (this.sprite.material as THREE.SpriteMaterial).dispose();
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}
