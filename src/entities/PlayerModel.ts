// src/entities/PlayerModel.ts
import * as THREE from "three";
import { PLAYER_CONFIG } from "../core/config";

/** Proporciones del personaje (metros), repartidas para sumar `PLAYER_CONFIG.height`. */
const LEG_LENGTH = 0.75;
const TORSO_HEIGHT = 0.55;
const HEAD_SIZE = PLAYER_CONFIG.height - LEG_LENGTH - TORSO_HEIGHT;

const TORSO_WIDTH = 0.5;
const TORSO_DEPTH = 0.28;
const LIMB_SIZE = 0.16;
const ARM_LENGTH = 0.62;
const HIP_OFFSET_X = 0.14;
const SHOULDER_OFFSET_X = TORSO_WIDTH / 2 + LIMB_SIZE / 2;

/** Las cuatro extremidades que se animan al caminar (brazos y piernas, giran en su pivote del hombro/cadera). */
export interface PlayerLimbs {
  legLeft: THREE.Group;
  legRight: THREE.Group;
  armLeft: THREE.Group;
  armRight: THREE.Group;
}

export interface PlayerModel {
  group: THREE.Group;
  limbs: PlayerLimbs;
}

/**
 * Personaje low-poly articulado (torso, cabeza, brazos y piernas como
 * cajas simples), en vez de una sola cápsula: permite animar el caminar
 * balanceando brazos y piernas. La reutilizan tanto `PlayerController`
 * (jugador local) como `RemotePlayer` (el resto de jugadores por LAN).
 */
export function buildPlayerMesh(bodyColor = 0xff6f4a): PlayerModel {
  const group = new THREE.Group();
  group.name = "Player";

  const bodyMaterial = new THREE.MeshStandardMaterial({ color: bodyColor });
  const limbMaterial = new THREE.MeshStandardMaterial({ color: bodyColor });

  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(TORSO_WIDTH, TORSO_HEIGHT, TORSO_DEPTH),
    bodyMaterial,
  );
  torso.position.y = LEG_LENGTH + TORSO_HEIGHT / 2;
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(HEAD_SIZE, HEAD_SIZE, HEAD_SIZE), bodyMaterial);
  head.position.y = LEG_LENGTH + TORSO_HEIGHT + HEAD_SIZE / 2;
  head.castShadow = true;
  group.add(head);

  // Pequeño visor al frente de la cabeza, para que se note hacia dónde mira el personaje.
  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(HEAD_SIZE * 0.7, HEAD_SIZE * 0.3, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xffe14a }),
  );
  visor.position.set(0, head.position.y, HEAD_SIZE / 2 + 0.02);
  group.add(visor);

  const legLeft = buildLimb(limbMaterial, LEG_LENGTH, -HIP_OFFSET_X, LEG_LENGTH);
  const legRight = buildLimb(limbMaterial, LEG_LENGTH, HIP_OFFSET_X, LEG_LENGTH);
  const armLeft = buildLimb(limbMaterial, ARM_LENGTH, -SHOULDER_OFFSET_X, LEG_LENGTH + TORSO_HEIGHT);
  const armRight = buildLimb(limbMaterial, ARM_LENGTH, SHOULDER_OFFSET_X, LEG_LENGTH + TORSO_HEIGHT);
  group.add(legLeft, legRight, armLeft, armRight);

  return { group, limbs: { legLeft, legRight, armLeft, armRight } };
}

/** Un brazo/pierna: un pivote en el hombro/cadera (para poder rotarlo) con la caja colgando debajo. */
function buildLimb(material: THREE.Material, length: number, offsetX: number, pivotY: number): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(offsetX, pivotY, 0);

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(LIMB_SIZE, length, LIMB_SIZE), material);
  mesh.position.y = -length / 2;
  mesh.castShadow = true;
  pivot.add(mesh);

  return pivot;
}

/**
 * Hace oscilar brazos y piernas como al caminar: `phase` avanza con el
 * tiempo mientras el personaje se mueve, y `amount` (0 a 1) controla cuánto
 * se nota el balanceo, para que se apague suavemente al detenerse en vez de
 * cortar en seco.
 */
export function updateWalkAnimation(limbs: PlayerLimbs, phase: number, amount: number): void {
  const swing = Math.sin(phase) * amount * MAX_SWING_RAD;
  limbs.legLeft.rotation.x = swing;
  limbs.legRight.rotation.x = -swing;
  limbs.armLeft.rotation.x = -swing;
  limbs.armRight.rotation.x = swing;
}

const MAX_SWING_RAD = THREE.MathUtils.degToRad(35);
