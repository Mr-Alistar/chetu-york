// src/core/config.ts

/**
 * Origen local del mapa: Boulevard Bahía con Av. Reforma, Centro de
 * Chetumal (coordenadas reales tomadas de OpenStreetMap).
 */
export const MAP_ORIGIN = {
  lat: 18.4935,
  lon: -88.2999,
};

/**
 * El mundo ya no tiene límite fijo: el mapa real (calles y agua de
 * OpenStreetMap) se pide al servidor en vivo por chunk, según hacia dónde
 * camine el jugador (en cualquier parte del mundo), y se cachea en disco
 * ahí (ver `server/index.mjs`) para no volver a pedirlo después.
 */
export const CHUNK_CONFIG = {
  /** Ruta (en el servidor del WebSocket, ver `NETWORK_CONFIG`) para pedir el área de un chunk. */
  areaPath: "/osm/area",
  sizeMeters: 300,
  /** Radio (en chunks) alrededor del jugador que se mantiene cargado. */
  loadRadiusChunks: 2,
  /** Chunks extra de margen antes de descargar, para evitar parpadeo en el borde. */
  unloadMarginChunks: 1,
  /** Si un chunk falla al pedirse (sin red, servidor caído, etc.), cuánto esperar antes de reintentar. */
  retryDelayMs: 5000,
  /**
   * Como máximo, cuántos chunks van juntos en un solo pedido combinado
   * (ver `ChunkManager.loadChunkBatch`): agrupar de más (p. ej. los 16 del
   * anillo más externo, todos juntos) hace que el pedido entero espere al
   * chunk más lento de los 16 para resolver cualquiera de ellos. Con lotes
   * más chicos, uno lento no bloquea a los demás del mismo anillo.
   */
  maxBatchSize: 6,
  /**
   * Tope (ms) de espera por un lote de chunks: si el servidor tarda más que
   * esto (zona nueva muy lejos, Overpass lento), se corta y se reintenta
   * más tarde en vez de dejar la conexión del navegador ocupada sin fin
   * (el navegador solo permite unas pocas conexiones a la vez al mismo
   * servidor). El servidor puede seguir trabajándolo igual mientras tanto,
   * así que el reintento suele encontrar ya cacheado parte de lo que
   * faltaba.
   */
  fetchTimeoutMs: 45_000,
};

export const PLAYER_CONFIG = {
  radius: 0.4,
  height: 1.7,
  moveSpeed: 6.5,
  turnLerp: 0.18,
  /** Sobre una calle real despejada, a pocos metros del Boulevard Bahía. */
  spawnPosition: { x: 11, z: 6 },
  jumpHeight: 1.4,
  gravity: 22,
};

/**
 * Cámara orbitando al jugador, orientada con el mouse (clic derecho). Con
 * la tecla C se cicla entre tercera persona (por detrás, la de siempre),
 * primera persona (desde los ojos) y "segunda persona" (desde el frente,
 * mirando al personaje de cara).
 */
export const CAMERA_CONFIG = {
  radius: 10.3,
  initialYaw: 0,
  initialPitch: Math.atan2(5, 9),
  minPitch: 0.12,
  maxPitch: 1.35,
  lookHeight: 1.4,
  /** Qué tan rápido la posición de la cámara alcanza al jugador (1 = instantáneo). */
  positionLerp: 0.14,
  mouseSensitivity: 0.0025,
  /** Altura de los ojos en primera persona (desde el suelo). */
  eyeHeight: 1.6,
  /** Qué tan lejos adelante se proyecta la mirada en primera persona. */
  firstPersonLookDistance: 10,
};

export const BUILDING_CONFIG = {
  floorHeightM: 3,
  minFloors: 1,
  maxFloors: 3,
  colors: [0xe7d9c9, 0xdcd0e0, 0xd8e3dc, 0xe3d3d3, 0xdde3ea],
};

export const ROAD_CONFIG = {
  streetWidthM: 7,
  avenueWidthM: 12,
  streetColor: 0x4a4a4a,
  avenueColor: 0x3c3c3c,
};

export const WATER_CONFIG = {
  color: 0x3fb6c9,
  groundColor: 0xe9e4d8,
  /** Lado (metros) del plano de "suelo" de respaldo bajo las calles; sigue al jugador (ver `WorldManager`). */
  groundPlaneSizeM: 2400,
};

export const COLLISION_CONFIG = {
  playerRadius: 0.45,
};

/**
 * Minimapa 2D en la esquina superior derecha, centrado en el jugador. Se
 * puede expandir (clic) a una vista grande al centro de la pantalla, que
 * además se puede arrastrar con el mouse y hacer zoom (rueda) hasta escala
 * de país. El fondo son teselas de mapa ya renderizadas (ver
 * `tileUrlTemplate`), no calles dibujadas a mano: así se ve el mundo
 * completo (y a cualquier zoom) sin tener que pedirle a Overpass el área
 * entera que se esté mirando.
 */
export const MINIMAP_CONFIG = {
  sizePx: 180,
  expandedSizePx: 640,
  /** Mitad del lado (en metros) del área visible alrededor del jugador. */
  rangeMeters: 160,
  /** Igual, pero en la vista expandida (se ve más área, más en detalle). */
  expandedRangeMeters: 420,
  /** Límites de zoom (rueda del mouse) para el rango visible, en metros. */
  minRangeMeters: 40,
  /** Alejado del todo (~1500 km de lado, ~3000 km de vista): a escala de país. */
  maxRangeMeters: 1_500_000,
  /** Cuánto cambia el rango por cada "tick" de la rueda del mouse. */
  zoomStep: 1.15,
  /**
   * Teselas tipo "slippy map" (igual que Google Maps) del propio
   * OpenStreetMap: gratis, sin API key, con la misma atribución que ya se
   * muestra en el HUD. (CARTO, otra opción gratis habitual, dejó de servir
   * sus teselas sin cuenta/API key). Igual que con Overpass: su política de
   * uso pide no hacer de esto un servicio de alto tráfico sin avisar — para
   * un uso serio y constante, lo correcto a futuro es correr un tile server
   * propio en vez de depender del público.
   */
  tileUrlTemplate: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  minTileZoom: 0,
  maxTileZoom: 19,
  backgroundColor: "#e8e2d4",
  playerColor: "#ff6f4a",
  borderColor: "rgba(27, 43, 52, 0.35)",
  /** Radio (px) del punto que representa un bloque construido en el minimapa. */
  blockDotRadiusPx: 3,
};

/**
 * Multijugador LAN: un servidor WebSocket aparte (`npm run server`) retransmite
 * posiciones de jugadores y bloques construidos entre todos los conectados.
 * El cliente se conecta usando el mismo host con el que se cargó la página
 * (`location.hostname`), así que sirve igual en localhost y en la IP local.
 */
export const NETWORK_CONFIG = {
  port: 8787,
  /** Cada cuánto se envía la posición propia al servidor (segundos). */
  stateSendIntervalSeconds: 0.1,
  /** Qué tan rápido se suaviza (lerp) la posición de otros jugadores. */
  remoteLerpFactor: 0.25,
};

/**
 * Modo construcción (tecla B): coloca formas geométricas de un color
 * elegible, como en Minecraft. Se comparte con el resto de jugadores
 * conectados (ver `NETWORK_CONFIG`) y también se ve en el minimapa.
 */
export const BUILD_CONFIG = {
  shapes: ["cube", "sphere", "cylinder", "cone", "pyramid"] as const,
  shapeLabels: {
    cube: "Cubo",
    sphere: "Esfera",
    cylinder: "Cilindro",
    cone: "Cono",
    pyramid: "Pirámide",
  },
  colors: [0xe63946, 0xf4a261, 0xe9c46a, 0x2a9d8f, 0x264653, 0x6a4c93, 0xf7f7f7, 0x2b2d42],
  /** Alcance máximo (metros): no se puede construir ni borrar más allá, como en Minecraft. */
  maxPlaceDistance: 12,
  ghostOpacity: 0.55,
  /** Color del fantasma cuando se apunta fuera del alcance. */
  outOfRangeColor: 0xff3333,
  /** Tamaño base de una pieza (metros); al apuntar a una ya puesta, se "imanta" a su rejilla. */
  unitSize: 1,
  /** Cuánto gira cada pulsación de rotar (grados). */
  rotationStepDeg: 15,
  /** Factor de escala por pulsación (multiplica o divide por este valor). */
  scaleStep: 1.1,
  minScale: 0.25,
  maxScale: 4,
};

/**
 * Modo "shooter" (tecla G o el botón en pantalla): tres armas elegibles,
 * cada jugador decide si puede recibir daño con el botón de PvP — si no lo
 * tiene activado, ningún disparo ni golpe le hace daño. El daño y la
 * detección de impacto se calculan en el cliente que ataca y se avisan por
 * red (mismo esquema "confiado" que ya usan los bloques construidos).
 */
export const COMBAT_CONFIG = {
  weapons: ["sword", "pistol", "rifle"] as const,
  weaponLabels: {
    sword: "Espada",
    pistol: "Pistola",
    rifle: "Francotirador",
  },
  weaponIcons: {
    sword: "🗡️",
    pistol: "🔫",
    rifle: "🎯",
  },
  maxHealth: 100,
  respawnDelaySeconds: 2.5,
  sword: { damage: 34, range: 2.2, halfAngleDeg: 55, cooldown: 0.5 },
  pistol: { damage: 18, range: 90, cooldown: 0.28 },
  rifle: { damage: 50, range: 300, cooldown: 1.1, zoomFov: 22 },
};

/**
 * Controles táctiles (celular/tablet): un joystick virtual para moverse,
 * arrastrar con el dedo para mirar alrededor (equivale al clic derecho del
 * mouse) y botones para saltar, cambiar de cámara y construir. Solo se
 * muestran si el dispositivo tiene pantalla táctil.
 */
export const TOUCH_CONFIG = {
  joystickRadiusPx: 48,
  joystickDeadZone: 0.15,
  lookSensitivity: 0.0035,
};
