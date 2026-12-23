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
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 8787);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, "world-data.json");

const wss = new WebSocketServer({ port: PORT, host: "0.0.0.0" });

/** @type {Map<number, {x:number, z:number, yaw:number, name:string}>} */
const players = new Map();
/** @type {Map<string, {shape:string, color:number, x:number, y:number, z:number, rotationY:number, scale:number}>} */
const blocks = loadBlocks();
let nextPlayerId = 1;
let saveTimer = null;

// --- Grupos (chat grupal + ver ubicación de quien está en el mismo grupo) ---
/** @type {Map<number, Set<number>>} id de grupo -> ids de los miembros. */
const groups = new Map();
/** @type {Map<number, number>} id de jugador -> id del grupo en el que está (si está en alguno). */
const playerGroup = new Map();
/** @type {Map<number, {fromId:number, groupId:number|null}>} id del jugador invitado -> quién lo invitó. */
const pendingInvites = new Map();
let nextGroupId = 1;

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

function sendToPlayer(playerId, data) {
  for (const client of wss.clients) {
    if (client.playerId === playerId) {
      send(client, data);
      return;
    }
  }
}

function groupRoster(groupId) {
  const members = groups.get(groupId);
  if (!members) {
    return [];
  }
  return Array.from(members).map((memberId) => ({
    id: memberId,
    name: players.get(memberId)?.name ?? "Jugador",
  }));
}

/** Avisa a cada miembro actual de `groupId` quién está en el grupo ahora. */
function sendGroupUpdate(groupId) {
  const members = groupRoster(groupId);
  members.forEach((member) => sendToPlayer(member.id, { type: "group_update", groupId, members }));
}

function createGroup() {
  const groupId = nextGroupId++;
  groups.set(groupId, new Set());
  return groupId;
}

/** Mete a `playerId` en `groupId` (sale antes de cualquier otro grupo en el que estuviera). */
function addPlayerToGroup(playerId, groupId) {
  if (playerGroup.get(playerId) === groupId) {
    return;
  }
  if (playerGroup.has(playerId)) {
    leaveGroup(playerId, { silent: true });
  }
  let members = groups.get(groupId);
  if (!members) {
    members = new Set();
    groups.set(groupId, members);
  }
  members.add(playerId);
  playerGroup.set(playerId, groupId);
}

/**
 * Saca a `playerId` de su grupo. Un grupo de un solo integrante no tiene
 * sentido, así que si queda en 1 se disuelve entero (avisa a quien quedaba
 * también). `silent` es para cuando ya se le va a avisar aparte justo
 * después (p. ej. al pasarlo a otro grupo).
 */
function leaveGroup(playerId, { silent = false } = {}) {
  const groupId = playerGroup.get(playerId);
  if (groupId === undefined) {
    return;
  }
  playerGroup.delete(playerId);
  const members = groups.get(groupId);
  if (!members) {
    return;
  }
  members.delete(playerId);

  if (members.size <= 1) {
    const stillIn = Array.from(members);
    stillIn.forEach((memberId) => playerGroup.delete(memberId));
    groups.delete(groupId);
    if (!silent) {
      sendToPlayer(playerId, { type: "group_update", groupId: null, members: [] });
    }
    stillIn.forEach((memberId) => sendToPlayer(memberId, { type: "group_update", groupId: null, members: [] }));
  } else {
    if (!silent) {
      sendToPlayer(playerId, { type: "group_update", groupId: null, members: [] });
    }
    sendGroupUpdate(groupId);
  }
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
      case "attack": {
        const weapon = String(message.weapon ?? "");
        if (["sword", "pistol", "rifle"].includes(weapon)) {
          broadcast({ type: "attack", id, weapon }, ws);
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
      case "chat_global": {
        const text = String(message.text ?? "").trim().slice(0, 300);
        if (!text) {
          break;
        }
        const name = players.get(id)?.name ?? "Jugador";
        // A todos, incluido quien lo mandó (no se hace eco local en el
        // cliente, así el orden de los mensajes queda igual para todos).
        broadcast({ type: "chat_global", id, name, text });
        break;
      }
      case "group_invite": {
        const targetId = Number(message.targetId);
        if (!Number.isFinite(targetId) || targetId === id || !players.has(targetId)) {
          break;
        }
        const groupId = playerGroup.get(id) ?? null;
        pendingInvites.set(targetId, { fromId: id, groupId });
        const fromName = players.get(id)?.name ?? "Jugador";
        sendToPlayer(targetId, { type: "group_invite", fromId: id, fromName, groupId });
        break;
      }
      case "group_invite_response": {
        const invite = pendingInvites.get(id);
        pendingInvites.delete(id);
        if (!invite) {
          break;
        }
        if (message.accept) {
          let groupId = invite.groupId;
          if (groupId === null || !groups.has(groupId)) {
            groupId = createGroup();
            addPlayerToGroup(invite.fromId, groupId);
          }
          addPlayerToGroup(id, groupId);
          sendGroupUpdate(groupId);
        } else {
          const name = players.get(id)?.name ?? "Jugador";
          sendToPlayer(invite.fromId, { type: "group_invite_declined", id, name });
        }
        break;
      }
      case "group_leave": {
        leaveGroup(id);
        break;
      }
      case "group_chat": {
        const groupId = playerGroup.get(id);
        if (groupId === undefined) {
          break;
        }
        const text = String(message.text ?? "").trim().slice(0, 300);
        if (!text) {
          break;
        }
        const name = players.get(id)?.name ?? "Jugador";
        const rawCoords = message.coords;
        const coords =
          rawCoords && Number.isFinite(rawCoords.x) && Number.isFinite(rawCoords.z)
            ? { x: rawCoords.x, z: rawCoords.z }
            : undefined;
        const data = { type: "group_chat", groupId, id, name, text, coords };
        const members = groups.get(groupId);
        members?.forEach((memberId) => sendToPlayer(memberId, data));
        break;
      }
      default:
        break;
    }
  });

  ws.on("close", () => {
    players.delete(id);
    pendingInvites.delete(id);
    leaveGroup(id, { silent: true });
    broadcast({ type: "player_leave", id });
    console.log(`[-] Jugador ${id} desconectado (${wss.clients.size} en total)`);
  });
});

console.log(`Servidor multijugador escuchando en ws://0.0.0.0:${PORT}`);
console.log("Otros equipos en la misma red se conectan usando tu IP local y este puerto.");
