// src/entities/CombatManager.ts
import * as THREE from "three";
import { COMBAT_CONFIG } from "../core/config";
import { isTypingInField } from "../core/inputGuard";
import type { NetworkClient } from "../network/NetworkClient";

export type WeaponName = (typeof COMBAT_CONFIG.weapons)[number];

interface CombatTarget {
  id: number;
  mesh: THREE.Object3D;
}

/** El trazo de un disparo (pistola/francotirador): una línea que se desvanece rápido. */
interface ShotTracer {
  line: THREE.Line;
  material: THREE.LineBasicMaterial;
  remaining: number;
}

/** Cuánto dura en pantalla el trazo/destello de un disparo (segundos). */
const TRACER_DURATION = 0.12;

/**
 * Modo "shooter" (tecla G o el botón en pantalla): tres armas (espada,
 * pistola, francotirador), un botón de PvP independiente (si no está
 * activado, ese jugador no puede recibir daño de nadie) y vida con
 * reaparición. El daño se calcula en el cliente que ataca (igual que los
 * bloques construidos) y se avisa por red; quien lo recibe decide si lo
 * acepta según si tiene el PvP activado.
 */
export class CombatManager {
  private enabled = false;
  private pvpEnabled = false;
  private weaponIndex = 0;
  private health = COMBAT_CONFIG.maxHealth;
  private isDead = false;
  private respawnRemaining = 0;
  private cooldownRemaining = 0;
  private zooming = false;
  private readonly baseFov: number;

  private raycastTargets: THREE.Object3D[] = [];
  private targetsProvider: (() => CombatTarget[]) | null = null;
  private onEnableChange: ((enabled: boolean) => void) | null = null;
  private onRespawn: (() => void) | null = null;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNDC = new THREE.Vector2(0, 0);
  /** Trazos/destellos de disparo en curso (se van desvaneciendo, ver `update`). */
  private readonly tracers: ShotTracer[] = [];

  private readonly weaponMeshes: Record<WeaponName, THREE.Group>;

  private readonly panel: HTMLDivElement;
  private readonly weaponButtons: HTMLButtonElement[] = [];
  private readonly pvpButton: HTMLButtonElement;
  private readonly healthBar: HTMLDivElement;
  private readonly healthBarFill: HTMLDivElement;
  private readonly deathOverlay: HTMLDivElement;

  constructor(
    container: HTMLElement,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly canvasElement: HTMLElement,
    private readonly playerMesh: THREE.Group,
    private network: NetworkClient | null,
  ) {
    this.baseFov = camera.fov;

    this.weaponMeshes = {
      sword: buildSwordMesh(),
      pistol: buildPistolMesh(),
      rifle: buildRifleMesh(),
    };
    Object.values(this.weaponMeshes).forEach((mesh) => {
      mesh.visible = false;
      this.playerMesh.add(mesh);
    });

    this.pvpButton = this.buildPvpButton();
    container.appendChild(this.pvpButton);

    this.healthBar = document.createElement("div");
    this.healthBar.className = "health-bar";
    this.healthBarFill = document.createElement("div");
    this.healthBarFill.className = "health-bar__fill";
    this.healthBar.appendChild(this.healthBarFill);
    container.appendChild(this.healthBar);
    this.healthBar.style.display = "none";

    this.deathOverlay = document.createElement("div");
    this.deathOverlay.className = "death-overlay";
    this.deathOverlay.textContent = "Has muerto";
    container.appendChild(this.deathOverlay);
    this.deathOverlay.style.display = "none";

    this.panel = this.buildPanel();
    container.appendChild(this.panel);

    window.addEventListener("keydown", this.handleKeyDown);
    canvasElement.addEventListener("mousedown", this.handleMouseDown);
    window.addEventListener("mouseup", this.handleMouseUp);
    window.addEventListener("mousemove", this.handleMouseMove);
    window.addEventListener("blur", this.handleBlur);

    this.updateWeaponVisibility();
  }

  setRaycastTargets(targets: THREE.Object3D[]): void {
    this.raycastTargets = targets;
  }

  /** De dónde saca la lista de jugadores a los que se les puede pegar/disparar (id + su malla). */
  setTargetsProvider(provider: () => CombatTarget[]): void {
    this.targetsProvider = provider;
  }

  setNetwork(network: NetworkClient | null): void {
    this.network = network;
  }

  /** Se llama cuando este modo se activa, para que Game.ts pueda apagar el modo construcción (y viceversa). */
  setOnEnableChange(callback: (enabled: boolean) => void): void {
    this.onEnableChange = callback;
  }

  /** Se llama cuando termina la cuenta regresiva de reaparición. */
  setOnRespawn(callback: () => void): void {
    this.onRespawn = callback;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.panel.style.display = enabled ? "flex" : "none";
    this.updateWeaponVisibility();
    if (enabled) {
      this.onEnableChange?.(true);
    }
  }

  isPvpEnabled(): boolean {
    return this.pvpEnabled;
  }

  getHealth(): number {
    return this.health;
  }

  getMaxHealth(): number {
    return COMBAT_CONFIG.maxHealth;
  }

  /** Arma a mandar por red: el índice equipado si el modo combate está activo, o -1 (sin arma visible). */
  getWeaponForNetwork(): number {
    return this.enabled && !this.isDead ? this.weaponIndex : -1;
  }

  /** Alguien le pegó/disparó a este jugador; si no tiene el PvP activado, no pasa nada. */
  takeDamage(amount: number): void {
    if (!this.pvpEnabled || this.isDead) {
      return;
    }
    this.health = Math.max(0, this.health - amount);
    this.updateHealthUi();
    if (this.health <= 0) {
      this.die();
    }
  }

  update(deltaSeconds: number): void {
    this.updateTracers(deltaSeconds);

    if (this.cooldownRemaining > 0) {
      this.cooldownRemaining -= deltaSeconds;
    }

    if (this.isDead) {
      this.respawnRemaining -= deltaSeconds;
      if (this.respawnRemaining <= 0) {
        this.respawn();
      }
      return;
    }

    const targetFov = this.zooming && this.currentWeapon() === "rifle" ? COMBAT_CONFIG.rifle.zoomFov : this.baseFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, deltaSeconds * 10);
      this.camera.updateProjectionMatrix();
    }
  }

  private currentWeapon(): WeaponName {
    return COMBAT_CONFIG.weapons[this.weaponIndex] ?? "sword";
  }

  private updateWeaponVisibility(): void {
    (Object.keys(this.weaponMeshes) as WeaponName[]).forEach((name) => {
      const mesh = this.weaponMeshes[name];
      mesh.visible = this.enabled && !this.isDead && name === this.currentWeapon();
    });
    this.weaponButtons.forEach((button, index) => {
      button.classList.toggle("is-selected", index === this.weaponIndex);
    });
  }

  private selectWeapon(index: number): void {
    this.weaponIndex = index;
    this.updateWeaponVisibility();
  }

  private attack(): void {
    if (!this.enabled || this.isDead || this.cooldownRemaining > 0) {
      return;
    }
    const weapon = this.currentWeapon();
    if (weapon === "sword") {
      this.cooldownRemaining = COMBAT_CONFIG.sword.cooldown;
      this.meleeAttack();
    } else {
      const config = weapon === "pistol" ? COMBAT_CONFIG.pistol : COMBAT_CONFIG.rifle;
      this.cooldownRemaining = config.cooldown;
      this.hitscanAttack(weapon, config.range, config.damage);
    }
  }

  /** Espada: golpea al jugador más cercano, dentro de rango y aproximadamente de frente. */
  private meleeAttack(): void {
    const targets = this.targetsProvider?.() ?? [];
    const config = COMBAT_CONFIG.sword;
    const halfAngle = THREE.MathUtils.degToRad(config.halfAngleDeg);
    const forward = new THREE.Vector3(-Math.sin(this.playerMesh.rotation.y), 0, -Math.cos(this.playerMesh.rotation.y));
    const origin = this.playerMesh.position;

    let best: { id: number; distance: number } | null = null;
    for (const target of targets) {
      const toTarget = new THREE.Vector3().subVectors(target.mesh.position, origin);
      toTarget.y = 0;
      const distance = toTarget.length();
      if (distance > config.range || distance === 0) {
        continue;
      }
      const angle = forward.angleTo(toTarget.normalize());
      if (angle > halfAngle) {
        continue;
      }
      if (!best || distance < best.distance) {
        best = { id: target.id, distance };
      }
    }

    if (best) {
      this.network?.sendDamage(best.id, config.damage);
    }
  }

  /** Pistola/francotirador: un rayo desde la cámara hacia donde apunta la cruz (la posición del mouse). */
  private hitscanAttack(weapon: WeaponName, range: number, damage: number): void {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.raycastTargets, true);
    const hit = hits.find((entry) => entry.distance <= range);

    const muzzle = this.muzzleWorldPosition(weapon);
    const endPoint = hit
      ? hit.point.clone()
      : this.raycaster.ray.origin.clone().addScaledVector(this.raycaster.ray.direction, range);
    this.spawnTracer(muzzle, endPoint);

    if (!hit) {
      return;
    }
    const id = findPlayerId(hit.object);
    if (id !== null) {
      this.network?.sendDamage(id, damage);
    }
  }

  /** Dónde sale el disparo: la punta del arma equipada, en coordenadas del mundo. */
  private muzzleWorldPosition(weapon: WeaponName): THREE.Vector3 {
    const mesh = this.weaponMeshes[weapon];
    const tip = new THREE.Vector3(0, 0, weapon === "rifle" ? 0.5 : 0.18);
    mesh.updateMatrixWorld(true);
    return mesh.localToWorld(tip);
  }

  /** Destello/trazo de un disparo: una línea que aparece de golpe y se desvanece casi al instante. */
  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const geometry = new THREE.BufferGeometry().setFromPoints([from, to]);
    const material = new THREE.LineBasicMaterial({
      color: 0xfff6b0,
      transparent: true,
      opacity: 1,
      depthTest: false,
    });
    const line = new THREE.Line(geometry, material);
    line.renderOrder = 998;
    this.scene.add(line);
    this.tracers.push({ line, material, remaining: TRACER_DURATION });
  }

  /** Apaga y descarta los trazos de disparo que ya terminaron de desvanecerse. */
  private updateTracers(deltaSeconds: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tracer = this.tracers[i];
      if (!tracer) {
        continue;
      }
      tracer.remaining -= deltaSeconds;
      if (tracer.remaining <= 0) {
        this.scene.remove(tracer.line);
        tracer.line.geometry.dispose();
        tracer.material.dispose();
        this.tracers.splice(i, 1);
        continue;
      }
      tracer.material.opacity = tracer.remaining / TRACER_DURATION;
    }
  }

  /** Si está muerto (esperando a reaparecer): quien controla la cámara (Game.ts) decide con esto si el personaje se ve o no, junto con el modo de cámara. */
  isPlayerDead(): boolean {
    return this.isDead;
  }

  private die(): void {
    this.isDead = true;
    this.respawnRemaining = COMBAT_CONFIG.respawnDelaySeconds;
    this.deathOverlay.style.display = "flex";
    this.updateWeaponVisibility();
  }

  private respawn(): void {
    this.isDead = false;
    this.health = COMBAT_CONFIG.maxHealth;
    this.deathOverlay.style.display = "none";
    this.updateHealthUi();
    this.updateWeaponVisibility();
    this.onRespawn?.();
  }

  private updateHealthUi(): void {
    const ratio = this.health / COMBAT_CONFIG.maxHealth;
    this.healthBarFill.style.width = `${Math.round(ratio * 100)}%`;
    this.healthBarFill.style.backgroundColor = ratio > 0.3 ? "#5fd35f" : "#e14a4a";
    this.healthBar.style.display = this.pvpEnabled ? "block" : "none";
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (isTypingInField()) {
      return;
    }
    if (event.code === "KeyG" && !event.repeat) {
      const next = !this.enabled;
      this.setEnabled(next);
      // Entrar en modo combate también activa el PvP (y salir lo quita),
      // para no tener que además hacerle clic al botón; el botón sigue
      // ahí por si se quiere activar/desactivar el PvP sin salir del modo.
      this.pvpEnabled = next;
      this.renderPvpButton(this.pvpButton);
      this.updateHealthUi();
      return;
    }
    if (!this.enabled) {
      return;
    }
    if (!event.repeat && event.code.startsWith("Digit")) {
      const weaponNumber = Number(event.code.replace("Digit", ""));
      if (weaponNumber >= 1 && weaponNumber <= COMBAT_CONFIG.weapons.length) {
        this.selectWeapon(weaponNumber - 1);
      }
    }
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    if (!this.enabled) {
      return;
    }
    if (event.button === 0) {
      this.attack();
    } else if (event.button === 2 && this.currentWeapon() === "rifle") {
      this.zooming = true;
    }
  };

  private readonly handleMouseUp = (event: MouseEvent): void => {
    if (event.button === 2) {
      this.zooming = false;
    }
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    const rect = this.canvasElement.getBoundingClientRect();
    this.pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  };

  private readonly handleBlur = (): void => {
    this.zooming = false;
  };

  private buildPvpButton(): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pvp-button";
    this.renderPvpButton(button);
    button.addEventListener("click", () => {
      this.pvpEnabled = !this.pvpEnabled;
      this.renderPvpButton(button);
      this.updateHealthUi();
    });
    return button;
  }

  private renderPvpButton(button: HTMLButtonElement): void {
    button.textContent = this.pvpEnabled ? "⚔ PvP: activado" : "⚔ PvP: desactivado";
    button.classList.toggle("pvp-button--on", this.pvpEnabled);
  }

  /** Mini inventario (como el hotbar de Minecraft): una casilla numerada por arma, se cambia con 1-3 o con clic. */
  private buildPanel(): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "combat-panel";

    const hotbar = document.createElement("div");
    hotbar.className = "hotbar";
    COMBAT_CONFIG.weapons.forEach((weapon, index) => {
      const slot = document.createElement("button");
      slot.type = "button";
      slot.className = "hotbar__slot";
      slot.title = COMBAT_CONFIG.weaponLabels[weapon];

      const number = document.createElement("span");
      number.className = "hotbar__slot-number";
      number.textContent = String(index + 1);

      const icon = document.createElement("span");
      icon.className = "hotbar__slot-icon";
      icon.textContent = COMBAT_CONFIG.weaponIcons[weapon];

      const label = document.createElement("span");
      label.className = "hotbar__slot-label";
      label.textContent = COMBAT_CONFIG.weaponLabels[weapon];

      slot.append(number, icon, label);
      slot.addEventListener("click", () => this.selectWeapon(index));
      hotbar.appendChild(slot);
      this.weaponButtons.push(slot);
    });

    const hint = document.createElement("div");
    hint.className = "combat-panel__hint";
    hint.textContent =
      "Clic: atacar · 1-3: arma · Clic derecho (francotirador): apuntar/zoom · G: salir";

    panel.append(hotbar, hint);
    panel.style.display = "none";
    return panel;
  }
}

/** Busca el id de jugador (puesto por `MultiplayerManager`/`RemotePlayer`) subiendo por los padres del objeto golpeado. */
function findPlayerId(object: THREE.Object3D): number | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    const id = current.userData["playerId"];
    if (typeof id === "number") {
      return id;
    }
    current = current.parent;
  }
  return null;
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
