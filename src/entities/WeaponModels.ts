// src/entities/WeaponModels.ts
//
// Mallas y animación de las armas (espada, pistola, francotirador): las
// usa tanto el propio jugador (`CombatManager`) como los demás conectados
// por LAN (`RemotePlayer`), para que se vea la misma arma y el mismo golpe
// o disparo sin duplicar el modelo 3D ni la animación en dos lugares.
import * as THREE from "three";
import { COMBAT_CONFIG } from "../core/config";

export type WeaponName = (typeof COMBAT_CONFIG.weapons)[number];

/**
 * Un arma puesta más su "pose de reposo" (de dónde parte y a dónde vuelve
 * después de atacar) y qué tan avanzada va la animación en curso (`kick`:
 * 1 = recién atacó, decae a 0 = en reposo).
 */
export interface WeaponRig {
  readonly group: THREE.Group;
  readonly restPosition: THREE.Vector3;
  readonly restRotation: THREE.Euler;
  /** Destello del disparo (pistola/francotirador; `null` en la espada). */
  readonly muzzleFlash: THREE.Mesh | null;
  kick: number;
}

/** Qué tan rápido decae `kick` de 1 a 0 tras un ataque (por segundo). */
const KICK_DECAY_PER_SECOND = 7;
const SWORD_SWING_RAD = THREE.MathUtils.degToRad(75);
const PISTOL_RECOIL_M = 0.05;
const RIFLE_RECOIL_M = 0.08;
/** Por encima de este `kick` se ve el destello del disparo (se apaga solo, muy rápido). */
const MUZZLE_FLASH_THRESHOLD = 0.55;

export function buildWeaponRigs(): Record<WeaponName, WeaponRig> {
  return {
    sword: makeRig(buildSwordMesh(), null),
    pistol: makeRig(...buildGunMesh(buildPistolMesh(), 0.18)),
    rifle: makeRig(...buildGunMesh(buildRifleMesh(), 0.5)),
  };
}

function makeRig(group: THREE.Group, muzzleFlash: THREE.Mesh | null): WeaponRig {
  return {
    group,
    restPosition: group.position.clone(),
    restRotation: group.rotation.clone(),
    muzzleFlash,
    kick: 0,
  };
}

/** Agrega un destello (apagado por defecto) en la punta del cañón, a `muzzleZ` de la culata del arma. */
function buildGunMesh(group: THREE.Group, muzzleZ: number): [THREE.Group, THREE.Mesh] {
  const flash = new THREE.Mesh(
    new THREE.ConeGeometry(0.05, 0.12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff3a0, transparent: true, depthTest: false }),
  );
  flash.rotation.x = -Math.PI / 2;
  flash.position.set(0, 0, muzzleZ + 0.06);
  flash.visible = false;
  flash.renderOrder = 999;
  group.add(flash);
  return [group, flash];
}

/** Marca que se acaba de atacar/disparar con esta arma: dispara la animación desde el principio. */
export function triggerWeaponKick(rig: WeaponRig): void {
  rig.kick = 1;
}

/** Llamar una vez por cuadro por cada arma visible (la propia, o la que tenga equipada un jugador remoto). */
export function updateWeaponAnimation(weapon: WeaponName, rig: WeaponRig, deltaSeconds: number): void {
  rig.kick = Math.max(0, rig.kick - deltaSeconds * KICK_DECAY_PER_SECOND);

  if (weapon === "sword") {
    rig.group.position.copy(rig.restPosition);
    rig.group.rotation.set(rig.restRotation.x - rig.kick * SWORD_SWING_RAD, rig.restRotation.y, rig.restRotation.z);
    return;
  }

  const recoil = weapon === "rifle" ? RIFLE_RECOIL_M : PISTOL_RECOIL_M;
  rig.group.position.set(rig.restPosition.x, rig.restPosition.y, rig.restPosition.z - rig.kick * recoil);
  rig.group.rotation.copy(rig.restRotation);
  if (rig.muzzleFlash) {
    rig.muzzleFlash.visible = rig.kick > MUZZLE_FLASH_THRESHOLD;
  }
}

function buildSwordMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = "WeaponSword";
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.6, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xcfd8e3, metalness: 0.4, roughness: 0.4 }),
  );
  blade.position.y = 0.35;
  const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.1), new THREE.MeshStandardMaterial({ color: 0x5a3b22 }));
  group.add(blade, hilt);
  group.position.set(0.34, 1.05, 0.18);
  group.rotation.z = THREE.MathUtils.degToRad(20);
  return group;
}

function buildPistolMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = "WeaponPistol";
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.16, 0.32),
    new THREE.MeshStandardMaterial({ color: 0x2b2d2f, metalness: 0.5, roughness: 0.4 }),
  );
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.1), new THREE.MeshStandardMaterial({ color: 0x1b1c1d }));
  grip.position.set(0, -0.14, -0.08);
  group.add(body, grip);
  group.position.set(0.34, 1.05, 0.3);
  return group;
}

function buildRifleMesh(): THREE.Group {
  const group = new THREE.Group();
  group.name = "WeaponRifle";
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.12, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x3a3f33, metalness: 0.3, roughness: 0.5 }),
  );
  const scope = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.22, 10),
    new THREE.MeshStandardMaterial({ color: 0x111111 }),
  );
  scope.rotation.z = Math.PI / 2;
  scope.position.set(0, 0.09, 0.1);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.3), new THREE.MeshStandardMaterial({ color: 0x5a3b22 }));
  stock.position.z = -0.55;
  group.add(body, scope, stock);
  group.position.set(0.3, 1.1, 0.25);
  return group;
}
