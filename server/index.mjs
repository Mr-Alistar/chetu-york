// server/index.mjs
//
// Servidor de relay para el multijugador LAN de Chetumal 3D. No simula el
// juego ni valida el mundo: solo guarda la lista de jugadores conectados y
// de bloques construidos, y reenvía los mensajes de cada cliente al resto.
// Pensado para correr en la misma red local (LAN): otros equipos se
// conectan con la IP local de esta máquina.
//
// Lo construido se guarda en disco (world-data.json, junto a este archivo)
// cada vez que alguien pone o quita un bloque, así que sobrevive a
// reiniciar el servidor; no es una base de datos real, solo un archivo
// JSON, pero alcanza para este alcance (un mundo compartido por LAN, sin
// usuarios ni permisos que proteger).
import { WebSocketServer } from "ws";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleOsmAreaRequest } from "./osmProxy.mjs";

const PORT = Number(process.env.PORT ?? 8787);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, "world-data.json");

const httpServer = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "GET" && url.pathname === "/osm/area") {
    handleOsmAreaRequest(url, res);
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not found");
});

const wss = new WebSocketServer({ server: httpServer });

/** @type {Map<number, {x:number, z:number, yaw:number, name:string}>} */
const players = new Map();
/** @type {Map<string, {shape:string, color:number, x:number, y:number, z:number, rotationY:number, scale:number}>} */
const blocks = loadBlocks();
let nextPlayerId = 1;
let saveTimer = null;

function loadBlocks() {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    const entries = Array.isArray(parsed.blocks) ? parsed.blocks : [];
    return new Map(entries.map(({ id, ...block }) => [id, block]));
  } catch {
    return new Map();
  }
}

/** Guarda en disco con un pequeño retraso, para no escribir el archivo en cada tecla si llegan varios cambios juntos. */
function scheduleSave() {
  if (saveTimer) {
    return;
  }
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const blocksArray = Array.from(blocks.entries()).map(([id, block]) => ({ id, ...block }));
    fs.writeFile(DATA_FILE, JSON.stringify({ blocks: blocksArray }), (err) => {
      if (err) {
        console.error("No se pudo guardar world-data.json:", err);
      }
    });
  }, 500);
}

console.log(`Mundo cargado: ${blocks.size} bloque(s) desde ${DATA_FILE}`);

function send(ws, data) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function broadcast(data, exceptWs) {
  const json = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client !== exceptWs && client.readyState === client.OPEN) {
      client.send(json);
    }
  });
}

wss.on("connection", (ws) => {
  const id = nextPlayerId++;
  ws.playerId = id;
  players.set(id, { x: 0, y: 0, z: 0, yaw: 0, health: 100, pvpEnabled: false, weapon: -1, name: "Jugador" });

  send(ws, {
    type: "welcome",
    id,
    players: Array.from(players.entries())
      .filter(([playerId]) => playerId !== id)
      .map(([playerId, state]) => ({ id: playerId, ...state })),
    blocks: Array.from(blocks.entries()).map(([blockId, block]) => ({ id: blockId, ...block })),
  });
  broadcast({ type: "player_join", id }, ws);
  console.log(`[+] Jugador ${id} conectado (${wss.clients.size} en total)`);

  ws.on("message", (raw) => {
    let message;
    try {
      message = JSON.parse(raw.toString());
    } catch {
      return;
    }

    switch (message.type) {
      case "state": {
        const previous = players.get(id);
        const state = {
          x: message.x,
          y: message.y ?? 0,
          z: message.z,
          yaw: message.yaw,
          health: message.health ?? 100,
          pvpEnabled: Boolean(message.pvpEnabled),
          weapon: message.weapon ?? -1,
          name: previous?.name ?? "Jugador",
        };
        players.set(id, state);
        broadcast(
          {
            type: "state",
            id,
            x: state.x,
            y: state.y,
            z: state.z,
            yaw: state.yaw,
            health: state.health,
            pvpEnabled: state.pvpEnabled,
            weapon: state.weapon,
          },
          ws,
        );
        break;
      }
      case "damage": {
        const targetId = Number(message.targetId);
        const amount = Number(message.amount);
        if (Number.isFinite(targetId) && Number.isFinite(amount)) {
          broadcast({ type: "damage", targetId, amount }, ws);
        }
        break;
      }
      case "set_name": {
        const name = String(message.name ?? "Jugador").slice(0, 16) || "Jugador";
        const previous = players.get(id) ?? {
          x: 0,
          y: 0,
          z: 0,
          yaw: 0,
          health: 100,
          pvpEnabled: false,
          weapon: -1,
          name: "Jugador",
        };
        players.set(id, { ...previous, name });
        broadcast({ type: "player_name", id, name }, ws);
        break;
      }
      case "place_block": {
        const block = {
          shape: message.shape,
          color: message.color,
          x: message.x,
          y: message.y,
          z: message.z,
          rotationY: message.rotationY ?? 0,
          scale: message.scale ?? 1,
        };
        blocks.set(message.id, block);
        scheduleSave();
        broadcast({ type: "place_block", id: message.id, ...block }, ws);
        break;
      }
      case "remove_block": {
        blocks.delete(message.id);
        scheduleSave();
        broadcast({ type: "remove_block", id: message.id }, ws);
        break;
      }
      default:
        break;
    }
  });

  ws.on("close", () => {
    players.delete(id);
    broadcast({ type: "player_leave", id });
    console.log(`[-] Jugador ${id} desconectado (${wss.clients.size} en total)`);
  });
});

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Servidor multijugador escuchando en ws://0.0.0.0:${PORT}`);
  console.log("Otros equipos en la misma red se conectan usando tu IP local y este puerto.");
  console.log(`Mapa real (OpenStreetMap) en vivo: http://0.0.0.0:${PORT}/osm/area`);
});
