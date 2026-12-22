// src/world/PropsBuilder.ts
import * as THREE from "three";

/** Posiciones locales fijas (X, Z) para decoración a lo largo del malecón. */
const LAMP_POST_POSITIONS: ReadonlyArray<readonly [number, number]> = [
  [-30, 55],
  [-10, 58],
  [10, 58],
  [30, 55],
  [50, 50],
];

const PALM_TREE_POSITIONS: ReadonlyArray<readonly [number, number]> = [
  [-40, 48],
  [-20, 50],
  [0, 52],
  [20, 50],
  [40, 46],
];

/** Construye faroles y palmeras decorativas opcionales del malecón. */
export function buildProps(): THREE.Group {
  const group = new THREE.Group();
  group.name = "Props";

  LAMP_POST_POSITIONS.forEach(([x, z]) => {
    group.add(buildLampPost(x, z));
  });

  PALM_TREE_POSITIONS.forEach(([x, z]) => {
    group.add(buildPalmTree(x, z));
  });

  return group;
}

function buildLampPost(x: number, z: number): THREE.Group {
  const lamp = new THREE.Group();
  lamp.name = "LampPost";
  lamp.position.set(x, 0, z);

  const poleGeometry = new THREE.CylinderGeometry(0.06, 0.08, 3.2, 6);
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x3a3a3a });
  const pole = new THREE.Mesh(poleGeometry, poleMaterial);
  pole.position.y = 1.6;
  pole.castShadow = true;
  lamp.add(pole);

  const headGeometry = new THREE.SphereGeometry(0.22, 8, 8);
  const headMaterial = new THREE.MeshStandardMaterial({
    color: 0xfff1c2,
    emissive: 0xffe9a8,
    emissiveIntensity: 0.6,
  });
  const head = new THREE.Mesh(headGeometry, headMaterial);
  head.position.y = 3.2;
  lamp.add(head);

  return lamp;
}

function buildPalmTree(x: number, z: number): THREE.Group {
  const palm = new THREE.Group();
  palm.name = "PalmTree";
  palm.position.set(x, 0, z);

  const trunkGeometry = new THREE.CylinderGeometry(0.12, 0.18, 2.6, 6);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x8a6b4a });
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.position.y = 1.3;
  trunk.rotation.z = 0.08;
  trunk.castShadow = true;
  palm.add(trunk);

  const leavesGeometry = new THREE.ConeGeometry(1.1, 1.4, 6);
  const leavesMaterial = new THREE.MeshStandardMaterial({ color: 0x4f9d5c });
  const leaves = new THREE.Mesh(leavesGeometry, leavesMaterial);
  leaves.position.y = 2.9;
  leaves.castShadow = true;
  palm.add(leaves);

  return palm;
}
