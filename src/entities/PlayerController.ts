// src/entities/PlayerController.ts
import * as THREE from "three";
import { PLAYER_CONFIG } from "../core/config";
import type { InputManager } from "../core/InputManager";
import type { MouseOrbitInput } from "../core/MouseOrbitInput";
import { NameTag } from "./NameTag";
import { buildPlayerMesh, updateWalkAnimation, type PlayerLimbs } from "./PlayerModel";
import type { WorldManager } from "../world/WorldManager";

const JUMP_SPEED = Math.sqrt(2 * PLAYER_CONFIG.gravity * PLAYER_CONFIG.jumpHeight);
/** Margen (metros) para decidir si todavía se está "parado" sobre el suelo/bloque. */
const GROUND_EPSILON = 0.02;
/** Qué tan rápido avanza el ciclo de caminata por cada metro recorrido (radianes/metro). */
const WALK_CYCLE_PER_METER = 3.2;
/** Qué tan rápido aparece/desaparece el balanceo al empezar o dejar de caminar. */
const WALK_BLEND_SPEED = 8;

/**
 * Personaje low-poly articulado (ver `PlayerModel`), que balancea brazos y
 * piernas al caminar. Camina y salta con el teclado; la dirección de
 * caminata es relativa al ángulo de cámara que controla `MouseOrbitInput`
 * (clic derecho + arrastre).
 */
export class PlayerController {
  readonly mesh: THREE.Group;
  private readonly limbs: PlayerLimbs;

  private facingAngle: number;
  private verticalVelocity = 0;
  private isGrounded = true;
  private walkPhase = 0;
  private walkAmount = 0;

  constructor(
    private readonly input: InputManager,
    private readonly world: WorldManager,
    private readonly mouseOrbit: MouseOrbitInput,
    playerName: string,
  ) {
    const model = buildPlayerMesh();
    this.mesh = model.group;
    this.limbs = model.limbs;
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
    const distanceMoved = this.updateHorizontalMovement(deltaSeconds);
    this.updateVerticalMovement(deltaSeconds);
    this.updateWalkCycle(deltaSeconds, distanceMoved);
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

  /** Mueve al jugador y devuelve cuánto avanzó de verdad (tras colisiones), para la animación de caminar. */
  private updateHorizontalMovement(deltaSeconds: number): number {
    const inputDirection = this.readInputDirection();
    if (inputDirection.lengthSq() === 0) {
      return 0;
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

    const startX = this.mesh.position.x;
    const startZ = this.mesh.position.z;
    const resolved = this.world.resolveMovement(
      startX,
      this.mesh.position.y,
      startZ,
      deltaX,
      deltaZ,
      PLAYER_CONFIG.radius,
    );
    this.mesh.position.x = resolved.x;
    this.mesh.position.z = resolved.z;

    return Math.hypot(resolved.x - startX, resolved.z - startZ);
  }

  /** Balancea brazos y piernas mientras camina, apagándose suavemente al detenerse. */
  private updateWalkCycle(deltaSeconds: number, distanceMoved: number): void {
    const isWalking = distanceMoved > 0 && this.isGrounded;
    const target = isWalking ? 1 : 0;
    this.walkAmount += (target - this.walkAmount) * Math.min(1, WALK_BLEND_SPEED * deltaSeconds);

    if (isWalking) {
      this.walkPhase += distanceMoved * WALK_CYCLE_PER_METER;
    }

    if (this.walkAmount < 0.01) {
      this.walkAmount = 0;
    }
    updateWalkAnimation(this.limbs, this.walkPhase, this.walkAmount);
  }

  private updateVerticalMovement(deltaSeconds: number): void {
    // El "suelo" no siempre es 0: puede ser la parte de arriba de un bloque
    // construido ahí debajo (ver WorldManager.getGroundHeightAt).
    const groundHeight = this.world.getGroundHeightAt(this.mesh.position.x, this.mesh.position.z, PLAYER_CONFIG.radius);

    if (this.isGrounded && this.input.consumeJumpRequest()) {
      this.verticalVelocity = JUMP_SPEED;
      this.isGrounded = false;
    }

    if (this.isGrounded) {
      // Si el suelo bajo los pies bajó (se caminó fuera del borde de un
      // bloque), deja de estar "parado" y empieza a caer.
      if (this.mesh.position.y > groundHeight + GROUND_EPSILON) {
        this.isGrounded = false;
      } else {
        this.mesh.position.y = groundHeight;
        return;
      }
    }

    this.verticalVelocity -= PLAYER_CONFIG.gravity * deltaSeconds;
    this.mesh.position.y += this.verticalVelocity * deltaSeconds;

    if (this.mesh.position.y <= groundHeight) {
      this.mesh.position.y = groundHeight;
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

/** Interpola el ángulo más corto entre `from` y `to` (radianes). */
function lerpAngle(from: number, to: number, t: number): number {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * t;
}
