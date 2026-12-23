// src/entities/RemotePlayer.ts
import * as THREE from "three";
import { COMBAT_CONFIG, NETWORK_CONFIG, PLAYER_CONFIG } from "../core/config";
import { NameTag } from "./NameTag";
import { buildPlayerMesh, updateWalkAnimation, type PlayerLimbs } from "./PlayerModel";
import { buildWeaponRigs, triggerWeaponKick, updateWeaponAnimation, type WeaponName, type WeaponRig } from "./WeaponModels";

const REMOTE_PLAYER_COLOR = 0x3f8efc;
/** Qué tan rápido avanza el ciclo de caminata por cada metro recorrido (radianes/metro). */
const WALK_CYCLE_PER_METER = 3.2;
/** Qué tan rápido aparece/desaparece el balanceo al empezar o dejar de caminar. */
const WALK_BLEND_SPEED = 8;
/** Por debajo de esto se considera "parado" (evita que el lerp de red haga temblar la animación). */
const MOVING_THRESHOLD = 0.0005;

/**
 * Representa a otro jugador conectado por LAN: la misma cápsula que el
 * jugador local, en otro color y con su nombre encima, suavizando (lerp)
 * hacia la última posición recibida del servidor para que no se vea con
 * saltos entre actualizaciones.
 */
export class RemotePlayer {
  readonly mesh: THREE.Group;

  private readonly limbs: PlayerLimbs;
  private readonly nameTag: NameTag;
  private readonly weaponRigs: Record<WeaponName, WeaponRig>;
  /** Arma que tiene equipada ahora mismo (ver `COMBAT_CONFIG.weapons`), o `null` si no está en modo combate. */
  private equippedWeapon: WeaponName | null = null;
  private targetX: number;
  private targetY: number;
  private targetZ: number;
  private targetYaw: number;
  private walkPhase = 0;
  private walkAmount = 0;
  private healthRatio = 1;
  private healthBarVisible = false;

  constructor(x: number, y: number, z: number, yaw: number, name: string) {
    const model = buildPlayerMesh(REMOTE_PLAYER_COLOR);
    this.mesh = model.group;
    this.limbs = model.limbs;
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.y = yaw;
    this.targetX = x;
    this.targetY = y;
    this.targetZ = z;
    this.targetYaw = yaw;

    this.weaponRigs = buildWeaponRigs();
    Object.values(this.weaponRigs).forEach((rig) => {
      rig.group.visible = false;
      this.mesh.add(rig.group);
    });

    this.nameTag = new NameTag(name, PLAYER_CONFIG.height + 0.35);
    this.mesh.add(this.nameTag.sprite);
  }

  setName(name: string): void {
    this.nameTag.setText(name);
  }

  /** Qué arma tiene equipada ahora mismo este jugador (`-1` = ninguna/no está en modo combate; ver `CombatManager.getWeaponForNetwork`). */
  setWeaponIndex(index: number): void {
    const weapon = COMBAT_CONFIG.weapons[index] ?? null;
    if (weapon === this.equippedWeapon) {
      return;
    }
    this.equippedWeapon = weapon;
    (Object.keys(this.weaponRigs) as WeaponName[]).forEach((name) => {
      this.weaponRigs[name].group.visible = name === weapon;
    });
  }

  /** Reproduce la animación de ataque/disparo de `weapon` (ver `MultiplayerManager.triggerRemoteAttack`). */
  playAttackAnimation(weapon: WeaponName): void {
    triggerWeaponKick(this.weaponRigs[weapon]);
  }

  /** Punta del arma `weapon`, en coordenadas del mundo (para el trazo del disparo). */
  getMuzzleWorldPosition(weapon: WeaponName): THREE.Vector3 {
    const group = this.weaponRigs[weapon].group;
    const tip = new THREE.Vector3(0, 0, weapon === "rifle" ? 0.5 : 0.18);
    group.updateMatrixWorld(true);
    return group.localToWorld(tip);
  }

  /** Guarda cuánta vida le queda (se muestra o no según `setHealthBarVisible`). */
  applyCombatState(_pvpEnabled: boolean, health: number): void {
    this.healthRatio = health / COMBAT_CONFIG.maxHealth;
    if (this.healthBarVisible) {
      this.nameTag.setHealth(this.healthRatio);
    }
  }

  /** Solo tiene sentido ver la vida de los demás mientras uno mismo está en modo combate. */
  setHealthBarVisible(visible: boolean): void {
    if (this.healthBarVisible === visible) {
      return;
    }
    this.healthBarVisible = visible;
    this.nameTag.setHealth(visible ? this.healthRatio : null);
  }

  setTarget(x: number, y: number, z: number, yaw: number): void {
    this.targetX = x;
    this.targetY = y;
    this.targetZ = z;
    this.targetYaw = yaw;
  }

  update(deltaSeconds: number): void {
    const t = NETWORK_CONFIG.remoteLerpFactor;
    const startX = this.mesh.position.x;
    const startZ = this.mesh.position.z;
    this.mesh.position.x += (this.targetX - this.mesh.position.x) * t;
    this.mesh.position.y += (this.targetY - this.mesh.position.y) * t;
    this.mesh.position.z += (this.targetZ - this.mesh.position.z) * t;

    const delta = Math.atan2(
      Math.sin(this.targetYaw - this.mesh.rotation.y),
      Math.cos(this.targetYaw - this.mesh.rotation.y),
    );
    this.mesh.rotation.y += delta * t;

    const distanceMoved = Math.hypot(this.mesh.position.x - startX, this.mesh.position.z - startZ);
    this.updateWalkCycle(deltaSeconds, distanceMoved);

    if (this.equippedWeapon) {
      updateWeaponAnimation(this.equippedWeapon, this.weaponRigs[this.equippedWeapon], deltaSeconds);
    }
  }

  /** Balancea brazos y piernas mientras se mueve, igual que el jugador local. */
  private updateWalkCycle(deltaSeconds: number, distanceMoved: number): void {
    const isWalking = distanceMoved > MOVING_THRESHOLD;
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

  dispose(): void {
    this.nameTag.dispose();
    this.mesh.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }
}
