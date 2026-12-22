// src/entities/MultiplayerManager.ts
import * as THREE from "three";
import type { RemotePlayerState } from "../network/NetworkClient";
import { RemotePlayer } from "./RemotePlayer";

/**
 * Mantiene la colección de jugadores remotos (otros equipos conectados por
 * LAN) y sus mallas en la escena, independiente de cómo llegan los
 * mensajes de red (eso lo resuelve `NetworkClient`, Game.ts solo conecta
 * los eventos con los métodos de aquí).
 */
export class MultiplayerManager {
  readonly group: THREE.Group;
  private readonly players = new Map<number, RemotePlayer>();

  constructor() {
    this.group = new THREE.Group();
    this.group.name = "RemotePlayers";
  }

  addOrUpdate(state: RemotePlayerState): void {
    const existing = this.players.get(state.id);
    if (existing) {
      existing.setTarget(state.x, state.z, state.yaw);
      return;
    }

    const player = new RemotePlayer(state.x, state.z, state.yaw);
    this.players.set(state.id, player);
    this.group.add(player.mesh);
  }

  remove(id: number): void {
    const player = this.players.get(id);
    if (!player) {
      return;
    }
    this.group.remove(player.mesh);
    player.dispose();
    this.players.delete(id);
  }

  update(): void {
    this.players.forEach((player) => player.update());
  }
}
