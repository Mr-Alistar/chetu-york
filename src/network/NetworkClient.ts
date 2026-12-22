// src/network/NetworkClient.ts
import { NETWORK_CONFIG } from "../core/config";

export interface RemotePlayerState {
  id: number;
  x: number;
  z: number;
  yaw: number;
}

export interface NetworkBlock {
  id: string;
  shape: string;
  color: number;
  x: number;
  y: number;
  z: number;
}

export interface NetworkHandlers {
  onWelcome?: (selfId: number, players: RemotePlayerState[], blocks: NetworkBlock[]) => void;
  onPlayerJoin?: (id: number) => void;
  onPlayerLeave?: (id: number) => void;
  onState?: (state: RemotePlayerState) => void;
  onPlaceBlock?: (block: NetworkBlock) => void;
  onRemoveBlock?: (id: string) => void;
}

/**
 * Cliente del multijugador LAN: se conecta al servidor de relay
 * (`server/index.mjs`) usando el mismo host con el que se cargó la
 * página, para funcionar igual en `localhost` que accediendo por la IP
 * local de otro equipo. Si no hay servidor corriendo, el juego sigue
 * funcionando normal en modo solo jugador (los envíos simplemente no
 * llegan a nadie).
 */
export class NetworkClient {
  selfId: number | null = null;

  private socket: WebSocket | null = null;
  private connected = false;

  constructor(private readonly handlers: NetworkHandlers) {
    this.connect();
  }

  private connect(): void {
    const url = `ws://${window.location.hostname}:${NETWORK_CONFIG.port}`;
    try {
      this.socket = new WebSocket(url);
    } catch (error) {
      console.warn("No se pudo iniciar la conexión multijugador:", error);
      return;
    }

    this.socket.addEventListener("open", () => {
      this.connected = true;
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
      case "state":
        this.handlers.onState?.(message as unknown as RemotePlayerState);
        break;
      case "place_block":
        this.handlers.onPlaceBlock?.(message as unknown as NetworkBlock);
        break;
      case "remove_block":
        this.handlers.onRemoveBlock?.(message["id"] as string);
        break;
      default:
        break;
    }
  }

  sendState(x: number, z: number, yaw: number): void {
    this.send({ type: "state", x, z, yaw });
  }

  sendPlaceBlock(block: NetworkBlock): void {
    this.send({ type: "place_block", ...block });
  }

  sendRemoveBlock(id: string): void {
    this.send({ type: "remove_block", id });
  }

  private send(data: Record<string, unknown>): void {
    if (this.connected && this.socket) {
      this.socket.send(JSON.stringify(data));
    }
  }
}
