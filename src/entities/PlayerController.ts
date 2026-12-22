// src/entities/PlayerController.ts
import * as THREE from "three";
import { PLAYER_CONFIG } from "../core/config";
import type { InputManager } from "../core/InputManager";
import type { MouseOrbitInput } from "../core/MouseOrbitInput";
import { NameTag } from "./NameTag";
import type { WorldManager } from "../world/WorldManager";

const JUMP_SPEED = Math.sqrt(2 * PLAYER_CONFIG.gravity * PLAYER_CONFIG.jumpHeight);

/**
 * Personaje placeholder: una cápsula con un indicador de dirección. Camina
 * y salta con el teclado; la dirección de caminata es relativa al ángulo
 * de cámara que controla `MouseOrbitInput` (clic derecho + arrastre).
 */
export class PlayerController {
  readonly mesh: THREE.Group;

  private facingAngle: number;
  private verticalVelocity = 0;
  private isGrounded = true;

  constructor(
    private readonly input: InputManager,
    private readonly world: WorldManager,
    private readonly mouseOrbit: MouseOrbitInput,
    playerName: string,
  ) {
    this.mesh = buildPlayerMesh();
    this.mesh.position.set(
      PLAYER_CONFIG.spawnPosition.x,
      0,
      PLAYER_CONFIG.spawnPosition.z,
    );
    this.facingAngle = this.mouseOrbit.angles.yaw + Math.PI;
    this.mesh.rotation.y = this.facingAngle;

    const nameTag = new NameTag(playerName, PLAYER_CONFIG.height + 0.35);
    this.mesh.add(nameTag.sprite);
  }

  update(deltaSeconds: number): void {
    this.updateFacing();
    this.updateHorizontalMovement(deltaSeconds);
    this.updateVerticalMovement(deltaSeconds);
  }

  /** Mueve al jugador instantáneamente a (x, z), p. ej. desde el minimapa. */
  teleportTo(x: number, z: number): void {
    this.mesh.position.set(x, 0, z);
    this.verticalVelocity = 0;
    this.isGrounded = true;
  }

  /** El personaje siempre mira hacia donde apunta la cámara (clic derecho + mouse), no hacia donde camina. */
  private updateFacing(): void {
    const targetAngle = this.mouseOrbit.angles.yaw + Math.PI;
    this.facingAngle = lerpAngle(this.facingAngle, targetAngle, PLAYER_CONFIG.turnLerp);
    this.mesh.rotation.y = this.facingAngle;
  }

  private updateHorizontalMovement(deltaSeconds: number): void {
    const inputDirection = this.readInputDirection();
    if (inputDirection.lengthSq() === 0) {
      return;
    }
    inputDirection.normalize();

    const yaw = this.mouseOrbit.angles.yaw;
    // "Adelante" es la dirección opuesta a la cámara (hacia donde mira el jugador).
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    const moveX = forwardX * -inputDirection.y + rightX * inputDirection.x;
    const moveZ = forwardZ * -inputDirection.y + rightZ * inputDirection.x;

    const distance = PLAYER_CONFIG.moveSpeed * deltaSeconds;
    const deltaX = moveX * distance;
    const deltaZ = moveZ * distance;

    const resolved = this.world.resolveMovement(
      this.mesh.position.x,
      this.mesh.position.z,
      deltaX,
      deltaZ,
      PLAYER_CONFIG.radius,
    );
    this.mesh.position.x = resolved.x;
    this.mesh.position.z = resolved.z;
  }

  private updateVerticalMovement(deltaSeconds: number): void {
    if (this.isGrounded && this.input.consumeJumpRequest()) {
      this.verticalVelocity = JUMP_SPEED;
      this.isGrounded = false;
    }

    if (this.isGrounded) {
      return;
    }

    this.verticalVelocity -= PLAYER_CONFIG.gravity * deltaSeconds;
    this.mesh.position.y += this.verticalVelocity * deltaSeconds;

    if (this.mesh.position.y <= 0) {
      this.mesh.position.y = 0;
      this.verticalVelocity = 0;
      this.isGrounded = true;
    }
  }

  private readInputDirection(): THREE.Vector2 {
    let x = this.input.touchMoveAxisX;
    let z = this.input.touchMoveAxisZ;
    if (this.input.moveForward) z -= 1;
    if (this.input.moveBackward) z += 1;
    if (this.input.moveLeft) x -= 1;
    if (this.input.moveRight) x += 1;
    return new THREE.Vector2(x, z);
  }
}

/** Cápsula con un indicador de dirección; la reutiliza también `RemotePlayer`. */
export function buildPlayerMesh(bodyColor = 0xff6f4a): THREE.Group {
  const group = new THREE.Group();
  group.name = "Player";

  const bodyGeometry = new THREE.CapsuleGeometry(
    PLAYER_CONFIG.radius,
    PLAYER_CONFIG.height - PLAYER_CONFIG.radius * 2,
    4,
    8,
  );
  const bodyMaterial = new THREE.MeshStandardMaterial({ color: bodyColor });
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  body.position.y = PLAYER_CONFIG.height / 2;
  body.castShadow = true;
  group.add(body);

  const indicatorGeometry = new THREE.ConeGeometry(0.18, 0.5, 6);
  const indicatorMaterial = new THREE.MeshStandardMaterial({ color: 0xffe14a });
  const indicator = new THREE.Mesh(indicatorGeometry, indicatorMaterial);
  indicator.rotation.x = Math.PI / 2;
  indicator.position.set(0, PLAYER_CONFIG.height - 0.3, PLAYER_CONFIG.radius + 0.2);
  group.add(indicator);

  return group;
}

/** Interpola el ángulo más corto entre `from` y `to` (radianes). */
function lerpAngle(from: number, to: number, t: number): number {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * t;
}
