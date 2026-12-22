// src/entities/FollowCamera.ts
import * as THREE from "three";
import { CAMERA_CONFIG } from "../core/config";
import type { LookAngles } from "../core/MouseOrbitInput";

/**
 * Cámara en tercera persona que orbita al jugador según los ángulos de
 * `PointerLookInput` (controlados con el mouse) y lo sigue con suavizado
 * (lerp). Independiente del controlador del jugador para permitir otros
 * modos de cámara en el futuro.
 */
export class FollowCamera {
  private readonly desiredPosition = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** Coloca la cámara de inmediato en su posición orbital, sin suavizado. */
  snapTo(target: THREE.Object3D, angles: LookAngles): void {
    this.computeDesired(target, angles);
    this.camera.position.copy(this.desiredPosition);
    this.camera.lookAt(this.desiredLookAt);
  }

  update(target: THREE.Object3D, angles: LookAngles): void {
    this.computeDesired(target, angles);

    this.camera.position.lerp(this.desiredPosition, CAMERA_CONFIG.positionLerp);

    const currentLookAt = new THREE.Vector3();
    this.camera.getWorldDirection(currentLookAt);
    currentLookAt.add(this.camera.position);
    currentLookAt.lerp(this.desiredLookAt, CAMERA_CONFIG.lookLerp);

    this.camera.lookAt(currentLookAt);
  }

  private computeDesired(target: THREE.Object3D, angles: LookAngles): void {
    const horizontalRadius = CAMERA_CONFIG.radius * Math.cos(angles.pitch);
    const offsetX = horizontalRadius * Math.sin(angles.yaw);
    const offsetZ = horizontalRadius * Math.cos(angles.yaw);
    const offsetY = CAMERA_CONFIG.radius * Math.sin(angles.pitch);

    this.desiredPosition.set(
      target.position.x + offsetX,
      target.position.y + offsetY,
      target.position.z + offsetZ,
    );

    this.desiredLookAt
      .copy(target.position)
      .setY(target.position.y + CAMERA_CONFIG.lookHeight);
  }
}
