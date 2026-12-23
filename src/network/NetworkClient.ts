// src/network/NetworkClient.ts
import { NETWORK_CONFIG } from "../core/config";

export interface RemotePlayerState {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  health: number;
  pvpEnabled: boolean;
  /** Índice del arma equipada (ver `COMBAT_CONFIG.weapons`), o -1 si no está en modo combate. */
  weapon: number;
  /** Solo viene en la lista inicial de `welcome`, no en cada "state". */
  name?: string;
}

export interface DamageMessage {
  targetId: number;
  amount: number;
}

export interface AttackMessage {
  id: number;
  /** Nombre del arma (ver `COMBAT_CONFIG.weapons`); el cliente decide la animación según cuál sea. */
  weapon: string;
}

export interface NetworkBlock {
  id: string;
  shape: string;
  color: number;
  x: number;
  y: number;
  z: number;
  rotationY?: number;
  scale?: number;
}

export interface ChatGlobalMessage {
  id: number;
  name: string;
  text: string;
}

export interface GroupMember {
  id: number;
  name: string;
}

export interface GroupChatMessage {
  groupId: number;
  id: number;
  name: string;
  text: string;
  coords?: { x: number; z: number };
}

export interface GroupInviteMessage {
  fromId: number;
  fromName: string;
  groupId: number | null;
}

export interface GroupUpdateMessage {
  groupId: number | null;
  members: GroupMember[];
}

export interface GroupInviteDeclinedMessage {
  id: number;
  name: string;
}

export interface NetworkHandlers {
  onWelcome?: (selfId: number, players: RemotePlayerState[], blocks: NetworkBlock[]) => void;
  onPlayerJoin?: (id: number) => void;
  onPlayerLeave?: (id: number) => void;
  onPlayerName?: (id: number, name: string) => void;
  onState?: (state: RemotePlayerState) => void;
  onPlaceBlock?: (block: NetworkBlock) => void;
  onRemoveBlock?: (id: string) => void;
  /** Alguien le hizo daño a un jugador (puede ser uno mismo: hay que comparar `targetId` con `selfId`). */
  onDamage?: (message: DamageMessage) => void;
  /** Otro jugador atacó/disparó (uno mismo ya se anima solo al atacar, no hace falta este evento). */
  onAttack?: (message: AttackMessage) => void;
  onChatGlobal?: (message: ChatGlobalMessage) => void;
  /** Alguien te invitó a su grupo (o al grupo en el que ya está). */
  onGroupInvite?: (message: GroupInviteMessage) => void;
  /** A quien invitaste le dijo que no. */
  onGroupInviteDeclined?: (message: GroupInviteDeclinedMessage) => void;
  /** El grupo propio cambió (se armó, se sumó/salió alguien, o se disolvió: `groupId` queda `null`). */
  onGroupUpdate?: (message: GroupUpdateMessage) => void;
  onGroupChat?: (message: GroupChatMessage) => void;
}

/**
 * Cliente del multijugador LAN: por defecto se conecta al servidor de
 * relay (`server/index.mjs`) usando el mismo host con el que se cargó la
 * página, para funcionar igual en `localhost` que accediendo por la IP
 * local de otro equipo. Si el cliente y el servidor quedan en dominios
 * distintos (p. ej. alojados por separado en un hosting), se puede fijar
 * la URL completa al compilar con la variable de entorno `VITE_WS_URL`
 * (p. ej. `VITE_WS_URL=wss://mi-servidor.ejemplo.com`). Si no hay
 * servidor corriendo, el juego sigue funcionando normal en modo solo
 * jugador (los envíos simplemente no llegan a nadie).
 */
export class NetworkClient {
  selfId: number | null = null;

  private socket: WebSocket | null = null;
  private connected = false;
  /** Mensajes pedidos antes de que el socket termine de abrir (p. ej. el nombre). */
  private readonly pendingMessages: Record<string, unknown>[] = [];

  constructor(private readonly handlers: NetworkHandlers) {
    this.connect();
  }

  private connect(): void {
    const configuredUrl = import.meta.env.VITE_WS_URL as string | undefined;
    const url = configuredUrl || `ws://${window.location.hostname}:${NETWORK_CONFIG.port}`;
    try {
      this.socket = new WebSocket(url);
    } catch (error) {
      console.warn("No se pudo iniciar la conexión multijugador:", error);
      return;
    }

    this.socket.addEventListener("open", () => {
      this.connected = true;
      this.pendingMessages.splice(0).forEach((data) => this.send(data));
    });
    this.socket.addEventListener("close", () => {
      this.connected = false;
    });
    this.socket.addEventListener("error", () => {
      this.connected = false;
    });
    this.socket.addEventListener("message", (event: MessageEvent<string>) => {
      this.handleMessage(event.data);
    });
  }

  private handleMessage(raw: string): void {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    switch (message["type"]) {
      case "welcome":
        this.selfId = message["id"] as number;
        this.handlers.onWelcome?.(
          message["id"] as number,
          message["players"] as RemotePlayerState[],
          message["blocks"] as NetworkBlock[],
        );
        break;
      case "player_join":
        this.handlers.onPlayerJoin?.(message["id"] as number);
        break;
      case "player_leave":
        this.handlers.onPlayerLeave?.(message["id"] as number);
        break;
      case "player_name":
        this.handlers.onPlayerName?.(message["id"] as number, message["name"] as string);
        break;
      case "state":
        this.handlers.onState?.(message as unknown as RemotePlayerState);
        break;
      case "place_block":
        this.handlers.onPlaceBlock?.(message as unknown as NetworkBlock);
        break;
      case "remove_block":
        this.handlers.onRemoveBlock?.(message["id"] as string);
        break;
      case "damage":
        this.handlers.onDamage?.(message as unknown as DamageMessage);
        break;
      case "attack":
        this.handlers.onAttack?.(message as unknown as AttackMessage);
        break;
      case "chat_global":
        this.handlers.onChatGlobal?.(message as unknown as ChatGlobalMessage);
        break;
      case "group_invite":
        this.handlers.onGroupInvite?.(message as unknown as GroupInviteMessage);
        break;
      case "group_invite_declined":
        this.handlers.onGroupInviteDeclined?.(message as unknown as GroupInviteDeclinedMessage);
        break;
      case "group_update":
        this.handlers.onGroupUpdate?.(message as unknown as GroupUpdateMessage);
        break;
      case "group_chat":
        this.handlers.onGroupChat?.(message as unknown as GroupChatMessage);
        break;
      default:
        break;
    }
  }

  sendName(name: string): void {
    this.send({ type: "set_name", name });
  }

  sendState(
    x: number,
    y: number,
    z: number,
    yaw: number,
    health: number,
    pvpEnabled: boolean,
    weapon: number,
  ): void {
    this.send({ type: "state", x, y, z, yaw, health, pvpEnabled, weapon });
  }

  /** Avisa que se le hizo `amount` de daño a `targetId` (el propio cliente del objetivo decide si lo acepta). */
  sendDamage(targetId: number, amount: number): void {
    this.send({ type: "damage", targetId, amount });
  }

  /** Avisa que se atacó/disparó con `weapon`, para que los demás vean la animación (y el trazo, si dispara). */
  sendAttack(weapon: string): void {
    this.send({ type: "attack", weapon });
  }

  sendPlaceBlock(block: NetworkBlock): void {
    this.send({ type: "place_block", ...block });
  }

  sendRemoveBlock(id: string): void {
    this.send({ type: "remove_block", id });
  }

  sendChatGlobal(text: string): void {
    this.send({ type: "chat_global", text });
  }

  /** Invita a `targetId` a tu grupo (o arma uno nuevo si todavía no estás en ninguno). */
  sendGroupInvite(targetId: number): void {
    this.send({ type: "group_invite", targetId });
  }

  sendGroupInviteResponse(accept: boolean): void {
    this.send({ type: "group_invite_response", accept });
  }

  sendGroupLeave(): void {
    this.send({ type: "group_leave" });
  }

  sendGroupChat(text: string, coords?: { x: number; z: number }): void {
    this.send({ type: "group_chat", text, coords });
  }

  private send(data: Record<string, unknown>): void {
    if (this.connected && this.socket) {
      this.socket.send(JSON.stringify(data));
      return;
    }

    // Mientras no hay conexión, solo tiene sentido guardar la última
    // posición (se manda cada poco rato); el resto de mensajes sí se
    // guardan todos, para no perder nombres ni bloques construidos.
    if (data["type"] === "state") {
      const index = this.pendingMessages.findIndex((item) => item["type"] === "state");
      if (index >= 0) {
        this.pendingMessages[index] = data;
        return;
      }
    }
    this.pendingMessages.push(data);
  }
}
