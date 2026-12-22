// src/entities/RemotePlayer.ts
import * as THREE from "three";
import { NETWORK_CONFIG } from "../core/config";
import { buildPlayerMesh } from "./PlayerController";

const REMOTE_PLAYER_COLOR = 0x3f8efc;

/**
 * Representa a otro jugador conectado por LAN: la misma cápsula que el
 * jugador local, en otro color, suavizando (lerp) hacia la última posición
 * recibida del servidor para que no se vea con saltos entre actualizaciones.
 */
export class RemotePlayer {
  readonly mesh: THREE.Group;

  private targetX: number;
  private targetZ: number;
  private targetYaw: number;

  constructor(x: number, z: number, yaw: number) {
    this.mesh = buildPlayerMesh(REMOTE_PLAYER_COLOR);
    this.mesh.position.set(x, 0, z);
    this.mesh.rotation.y = yaw;
    this.targetX = x;
    this.targetZ = z;
    this.targetYaw = yaw;
  }

  setTarget(x: number, z: number, yaw: number): void {
    this.targetX = x;
    this.targetZ = z;
    this.targetYaw = yaw;
  }

  update(): void {
    const t = NETWORK_CONFIG.remoteLerpFactor;
    this.mesh.position.x += (this.targetX - this.mesh.position.x) * t;
    this.mesh.position.z += (this.targetZ - this.mesh.position.z) * t;

    const delta = Math.atan2(
      Math.sin(this.targetYaw - this.mesh.rotation.y),
      Math.cos(this.targetYaw - this.mesh.rotation.y),
    );
    this.mesh.rotation.y += delta * t;
  }

  dispose(): void {
    this.mesh.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }
}
