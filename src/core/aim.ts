// src/core/aim.ts
import * as THREE from "three";

/**
 * A dónde apunta siempre el juego para construir/atacar: el centro de la
 * pantalla (donde está la cruz del HUD), nunca la posición cruda del
 * mouse. La cámara se orienta con clic derecho + arrastre (`MouseOrbitInput`,
 * un delta relativo); el cursor del sistema operativo no vuelve a quedar
 * centrado solo después de arrastrar, así que su posición en pantalla no
 * tiene por qué corresponder a hacia dónde mira la cámara. Antes de esto,
 * BuildManager/CombatManager armaban el rayo con esa posición cruda: lo que
 * se construía o adónde salía un disparo podía no ser hacia donde el
 * jugador de verdad estaba mirando.
 */
export const SCREEN_CENTER_NDC: Readonly<THREE.Vector2> = new THREE.Vector2(0, 0);
