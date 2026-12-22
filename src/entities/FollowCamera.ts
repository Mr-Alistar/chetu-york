// src/entities/FollowCamera.ts
import * as THREE from "three";
import { CAMERA_CONFIG } from "../core/config";
import type { LookAngles } from "../core/MouseOrbitInput";

export type CameraMode = "first" | "second" | "third";

/** Orden en que la tecla "C" cicla entre modos de cámara. */
export const CAMERA_MODE_ORDER: readonly CameraMode[] = ["third", "first", "second"];

export const CAMERA_MODE_LABELS: Record<CameraMode, string> = {
  third: "tercera persona",
  first: "primera persona",
  second: "segunda persona",
};

/**
 * Cámara que sigue al jugador según los ángulos de `MouseOrbitInput`
 * (clic derecho + arrastre) y un modo (`CameraMode`): tercera persona
 * (detrás, la de siempre), primera persona (desde los ojos) o "segunda
 * persona" (desde el frente, mirando al personaje de cara). El suavizado
 * (lerp) es el mismo en los tres modos.
 */
export class FollowCamera {
  private mode: CameraMode = "third";

  private readonly desiredPosition = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  /** Coloca la cámara de inmediato en su posición, sin suavizado. */
  snapTo(target: THREE.Object3D, angles: LookAngles): void {
    this.computeDesired(target, angles);
    this.camera.position.copy(this.desiredPosition);
    this.camera.lookAt(this.desiredLookAt);
  }

  update(target: THREE.Object3D, angles: LookAngles): void {
    this.computeDesired(target, angles);

    // Hacia dónde mira la cámara responde al mouse al instante (sin
    // suavizado): suavizarlo hacía que mirar alrededor se sintiera con
    // retraso/"flotando", sobre todo con el mouse libre (sin clic
    // sostenido). Solo se suaviza la posición, para que al caminar o
    // saltar la cámara no dé tirones; en primera persona va pegada a los
    // ojos sin ningún suavizado (cualquier retraso ahí marea).
    if (this.mode === "first") {
      this.camera.position.copy(this.desiredPosition);
    } else {
      this.camera.position.lerp(this.desiredPosition, CAMERA_CONFIG.positionLerp);
    }

    this.camera.lookAt(this.desiredLookAt);
  }

  private computeDesired(target: THREE.Object3D, angles: LookAngles): void {
    if (this.mode === "first") {
      this.computeFirstPerson(target, angles);
      return;
    }
    // "second" ve al personaje de frente: la misma órbita que "third" pero
    // mirando desde el lado opuesto (yaw + 180°).
    const effectiveYaw = this.mode === "second" ? angles.yaw + Math.PI : angles.yaw;
    this.computeOrbit(target, effectiveYaw, angles.pitch);
  }

  private computeOrbit(target: THREE.Object3D, yaw: number, pitch: number): void {
    const horizontalRadius = CAMERA_CONFIG.radius * Math.cos(pitch);
    const offsetX = horizontalRadius * Math.sin(yaw);
    const offsetZ = horizontalRadius * Math.cos(yaw);
    const offsetY = CAMERA_CONFIG.radius * Math.sin(pitch);

    this.desiredPosition.set(
      target.position.x + offsetX,
      target.position.y + offsetY,
      target.position.z + offsetZ,
    );

    this.desiredLookAt
      .copy(target.position)
      .setY(target.position.y + CAMERA_CONFIG.lookHeight);
  }

  private computeFirstPerson(target: THREE.Object3D, angles: LookAngles): void {
    this.desiredPosition.set(
      target.position.x,
      target.position.y + CAMERA_CONFIG.eyeHeight,
      target.position.z,
    );

    // Mismo signo que la órbita de tercera persona (pitch alto = vista más
    // hacia abajo), así la sensación del mouse no cambia entre modos.
    const tilt = CAMERA_CONFIG.initialPitch - angles.pitch;
    const forwardX = -Math.sin(angles.yaw) * Math.cos(tilt);
    const forwardZ = -Math.cos(angles.yaw) * Math.cos(tilt);
    const forwardY = Math.sin(tilt);

    this.desiredLookAt.set(
      this.desiredPosition.x + forwardX * CAMERA_CONFIG.firstPersonLookDistance,
      this.desiredPosition.y + forwardY * CAMERA_CONFIG.firstPersonLookDistance,
      this.desiredPosition.z + forwardZ * CAMERA_CONFIG.firstPersonLookDistance,
    );
  }
}
