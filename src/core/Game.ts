// src/core/Game.ts
import { CombatManager } from "../entities/CombatManager";
import { CAMERA_MODE_LABELS, CAMERA_MODE_ORDER, FollowCamera } from "../entities/FollowCamera";
import { MultiplayerManager } from "../entities/MultiplayerManager";
import { PlayerController } from "../entities/PlayerController";
import type { WeaponName } from "../entities/WeaponModels";
import { NetworkClient } from "../network/NetworkClient";
import { ChatPanel } from "../ui/ChatPanel";
import { Hud } from "../ui/Hud";
import type { GroupMemberMarker } from "../ui/MiniMap";
import { MiniMap } from "../ui/MiniMap";
import { BuildManager } from "../world/BuildManager";
import { WorldManager } from "../world/WorldManager";
import { CAMERA_CONFIG, COMBAT_CONFIG, NETWORK_CONFIG, PLAYER_CONFIG } from "./config";
import { Engine } from "./Engine";
import { InputManager } from "./InputManager";
import { MouseOrbitInput } from "./MouseOrbitInput";
import { TouchControls } from "./TouchControls";

/** Orquesta el mundo, el personaje, la cámara y el HUD en el bucle principal. */
export class Game {
  private readonly engine: Engine;
  private readonly input: InputManager;
  private readonly hud: Hud;

  constructor(private readonly container: HTMLElement) {
    this.engine = new Engine(container);
    this.input = new InputManager();
    this.hud = new Hud(container);
  }

  async start(playerName: string): Promise<void> {
    const world = new WorldManager();
    this.engine.scene.add(world.group);

    const mouseOrbit = new MouseOrbitInput(
      this.engine.renderer.domElement,
      CAMERA_CONFIG.initialYaw,
      CAMERA_CONFIG.initialPitch,
      CAMERA_CONFIG.minPitch,
      CAMERA_CONFIG.maxPitch,
      CAMERA_CONFIG.mouseSensitivity,
    );

    const player = new PlayerController(this.input, world, mouseOrbit, playerName);
    this.engine.scene.add(player.mesh);

    const camera = new FollowCamera(this.engine.camera);
    camera.snapTo(player.mesh, mouseOrbit.angles);
    this.hud.setCameraModeLabel(CAMERA_MODE_LABELS[CAMERA_MODE_ORDER[0] ?? "third"]);
    let cameraModeIndex = 0;
    let currentCameraMode = CAMERA_MODE_ORDER[0] ?? "third";

    const multiplayer = new MultiplayerManager();
    this.engine.scene.add(multiplayer.group);

    const buildManager = new BuildManager(
      this.container,
      this.engine.scene,
      this.engine.camera,
      this.engine.renderer.domElement,
      null,
    );
    this.engine.scene.add(buildManager.group);
    buildManager.setRaycastTargets([world.group, buildManager.group]);
    world.setExtraColliders(() => buildManager.getCollisionAABBs());

    const combatManager = new CombatManager(
      this.container,
      this.engine.scene,
      this.engine.camera,
      this.engine.renderer.domElement,
      player.mesh,
      null,
    );
    combatManager.setRaycastTargets([multiplayer.group]);
    combatManager.setTargetsProvider(() => multiplayer.getTargets());
    combatManager.setOnRespawn(() => {
      player.teleportTo(PLAYER_CONFIG.spawnPosition.x, PLAYER_CONFIG.spawnPosition.z);
      camera.snapTo(player.mesh, mouseOrbit.angles);
    });
    // Construcción y combate son mutuamente excluyentes (comparten teclas: 1-9, Shift).
    buildManager.setOnEnableChange((enabled) => {
      if (enabled) combatManager.setEnabled(false);
    });
    combatManager.setOnEnableChange((enabled) => {
      if (enabled) buildManager.setEnabled(false);
    });

    const teleportTo = (x: number, z: number): void => {
      player.teleportTo(x, z);
      camera.snapTo(player.mesh, mouseOrbit.angles);
    };

    const chatPanel = new ChatPanel(this.container, teleportTo, () => ({
      x: player.mesh.position.x,
      z: player.mesh.position.z,
    }));
    chatPanel.setSelfName(playerName);

    const network = new NetworkClient({
      onWelcome: (selfId, players, blocks) => {
        players.forEach((state) => {
          if (state.name) {
            multiplayer.setName(state.id, state.name);
          }
          multiplayer.addOrUpdate(state);
        });
        blocks.forEach((block) => buildManager.placeBlockFromNetwork(block));
        chatPanel.handleWelcome(selfId, players);
      },
      onPlayerJoin: (id) => chatPanel.handlePlayerJoin(id),
      onPlayerLeave: (id) => {
        multiplayer.remove(id);
        chatPanel.handlePlayerLeave(id);
      },
      onPlayerName: (id, name) => {
        multiplayer.setName(id, name);
        chatPanel.handlePlayerName(id, name);
      },
      onState: (state) => multiplayer.addOrUpdate(state),
      onPlaceBlock: (block) => buildManager.placeBlockFromNetwork(block),
      onRemoveBlock: (id) => buildManager.removeBlockFromNetwork(id),
      onDamage: (message) => {
        if (message.targetId === network.selfId) {
          combatManager.takeDamage(message.amount);
        }
      },
      onAttack: (message) => {
        if (message.id === network.selfId) {
          return;
        }
        const weapon = COMBAT_CONFIG.weapons.find((name) => name === message.weapon) as WeaponName | undefined;
        if (!weapon) {
          return;
        }
        const shot = multiplayer.triggerRemoteAttack(message.id, weapon);
        if (shot) {
          const range = weapon === "rifle" ? COMBAT_CONFIG.rifle.range : COMBAT_CONFIG.pistol.range;
          combatManager.spawnRemoteTracer(shot.origin, shot.direction, range);
        }
      },
      onChatGlobal: (message) => chatPanel.handleChatGlobal(message),
      onGroupInvite: (message) => chatPanel.handleGroupInvite(message),
      onGroupInviteDeclined: (message) => chatPanel.handleGroupInviteDeclined(message),
      onGroupUpdate: (message) => chatPanel.handleGroupUpdate(message),
      onGroupChat: (message) => chatPanel.handleGroupChat(message),
    });
    buildManager.setNetwork(network);
    combatManager.setNetwork(network);
    chatPanel.setNetwork(network);
    network.sendName(playerName);

    if (TouchControls.isTouchDevice()) {
      new TouchControls(this.container, this.input, mouseOrbit, buildManager);
    }

    const minimap = new MiniMap(this.container, teleportTo);

    let stateSendTimer = 0;

    this.engine.start((deltaSeconds) => {
      if (this.input.consumeCameraCycleRequest()) {
        cameraModeIndex = (cameraModeIndex + 1) % CAMERA_MODE_ORDER.length;
        currentCameraMode = CAMERA_MODE_ORDER[cameraModeIndex] ?? "third";
        camera.setMode(currentCameraMode);
        camera.snapTo(player.mesh, mouseOrbit.angles);
        this.hud.setCameraModeLabel(CAMERA_MODE_LABELS[currentCameraMode]);
      }
      // Oculto en primera persona (para no tapar la cámara) y también
      // mientras se espera a reaparecer, sin que una condición pise a la otra.
      player.mesh.visible = currentCameraMode !== "first" && !combatManager.isPlayerDead();

      world.update(player.mesh.position.x, player.mesh.position.z);
      player.update(deltaSeconds);
      camera.update(player.mesh, mouseOrbit.angles);
      buildManager.update(player.mesh.position.x, player.mesh.position.z);
      combatManager.update(deltaSeconds);
      multiplayer.setHealthBarsVisible(combatManager.isEnabled());
      multiplayer.update(deltaSeconds);
      this.engine.followShadowTarget(player.mesh.position.x, player.mesh.position.z);
      this.hud.update(deltaSeconds, player.mesh.position.x, player.mesh.position.z);
      minimap.update(
        player.mesh.position.x,
        player.mesh.position.z,
        player.mesh.rotation.y,
        buildManager.getBlocksForMinimap(),
        chatPanel
          .getGroupMembers()
          .filter((member) => member.id !== network.selfId)
          .map((member): GroupMemberMarker | null => {
            const position = multiplayer.getPosition(member.id);
            return position ? { id: member.id, name: member.name, x: position.x, z: position.z } : null;
          })
          .filter((marker): marker is GroupMemberMarker => marker !== null),
      );

      stateSendTimer += deltaSeconds;
      if (stateSendTimer >= NETWORK_CONFIG.stateSendIntervalSeconds) {
        stateSendTimer = 0;
        network.sendState(
          player.mesh.position.x,
          player.mesh.position.y,
          player.mesh.position.z,
          player.mesh.rotation.y,
          combatManager.getHealth(),
          combatManager.isPvpEnabled(),
          combatManager.getWeaponForNetwork(),
        );
      }
    });
  }
}
