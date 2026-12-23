// src/entities/MultiplayerManager.ts
import * as THREE from "three";
import type { RemotePlayerState } from "../network/NetworkClient";
import { RemotePlayer } from "./RemotePlayer";
import type { WeaponName } from "./WeaponModels";

const DEFAULT_NAME = "Jugador";

/**
 * Mantiene la colección de jugadores remotos (otros equipos conectados por
 * LAN) y sus mallas en la escena, independiente de cómo llegan los
 * mensajes de red (eso lo resuelve `NetworkClient`, Game.ts solo conecta
 * los eventos con los métodos de aquí).
 */
export class MultiplayerManager {
  readonly group: THREE.Group;
  private readonly players = new Map<number, RemotePlayer>();
  /** Nombres conocidos antes de que llegue el primer "state" de ese jugador. */
  private readonly pendingNames = new Map<number, string>();
  /** Si uno mismo está en modo combate: se le aplica a cada jugador, incluidos los que se conecten después. */
  private healthBarsVisible = false;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "RemotePlayers";
  }

  addOrUpdate(state: RemotePlayerState): void {
    const existing = this.players.get(state.id);
    if (existing) {
      existing.setTarget(state.x, state.y, state.z, state.yaw);
      existing.applyCombatState(state.pvpEnabled, state.health);
      existing.setWeaponIndex(state.weapon);
      return;
    }

    const name = this.pendingNames.get(state.id) ?? DEFAULT_NAME;
    const player = new RemotePlayer(state.x, state.y, state.z, state.yaw, name);
    player.setHealthBarVisible(this.healthBarsVisible);
    player.applyCombatState(state.pvpEnabled, state.health);
    player.setWeaponIndex(state.weapon);
    player.mesh.userData["playerId"] = state.id;
    this.players.set(state.id, player);
    this.group.add(player.mesh);
  }

  /** Las barras de vida de los demás solo se ven mientras uno mismo está en modo combate. */
  setHealthBarsVisible(visible: boolean): void {
    this.healthBarsVisible = visible;
    this.players.forEach((player) => player.setHealthBarVisible(visible));
  }

  /** Para el modo combate: a quién se le puede pegar/disparar (id + su malla). */
  getTargets(): { id: number; mesh: THREE.Object3D }[] {
    return Array.from(this.players.entries()).map(([id, player]) => ({ id, mesh: player.mesh }));
  }

  /** Posición actual (ya suavizada) de un jugador remoto, para marcarlo en el minimapa (ver grupos). */
  getPosition(id: number): { x: number; z: number } | null {
    const player = this.players.get(id);
    return player ? { x: player.mesh.position.x, z: player.mesh.position.z } : null;
  }

  /**
   * Reproduce en `id` la animación de su ataque/disparo con `weapon`
   * (llega por red, ver `CombatManager.attack`). Si es un arma de
   * disparo, devuelve de dónde y hacia dónde salió, para que `Game.ts`
   * mande dibujar el trazo correspondiente; la espada no tiene trazo.
   */
  triggerRemoteAttack(
    id: number,
    weapon: WeaponName,
  ): { origin: THREE.Vector3; direction: THREE.Vector3 } | null {
    const player = this.players.get(id);
    if (!player) {
      return null;
    }
    player.playAttackAnimation(weapon);
    if (weapon === "sword") {
      return null;
    }
    const yaw = player.mesh.rotation.y;
    const direction = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    return { origin: player.getMuzzleWorldPosition(weapon), direction };
  }

  setName(id: number, name: string): void {
    this.pendingNames.set(id, name);
    this.players.get(id)?.setName(name);
  }

  remove(id: number): void {
    this.pendingNames.delete(id);
    const player = this.players.get(id);
    if (!player) {
      return;
    }
    this.group.remove(player.mesh);
    player.dispose();
    this.players.delete(id);
  }

  update(deltaSeconds: number): void {
    this.players.forEach((player) => player.update(deltaSeconds));
  }
}
