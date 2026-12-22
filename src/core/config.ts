// src/core/config.ts

/**
 * Origen local del mapa: Boulevard Bahía con Av. Reforma, Centro de
 * Chetumal (coordenadas reales tomadas de OpenStreetMap).
 */
export const MAP_ORIGIN = {
  lat: 18.4935,
  lon: -88.2999,
};

/** Mitad del lado (en metros) del área jugable cuadrada alrededor del origen. */
export const MAP_HALF_EXTENT_M = 3000;

/**
 * El mapa real de Chetumal está pre-partido en chunks estáticos (ver
 * `public/data/chetumal/`) para cargar y renderizar solo el área cercana al
 * jugador; el mundo se "amplía" conforme camina, sin descargar todo de una
 * vez.
 */
export const CHUNK_CONFIG = {
  manifestUrl: "/data/chetumal/manifest.json",
  chunkUrl: (cx: number, cz: number): string => `/data/chetumal/chunks/${cx}_${cz}.geojson`,
  sizeMeters: 300,
  /** Radio (en chunks) alrededor del jugador que se mantiene cargado. */
  loadRadiusChunks: 2,
  /** Chunks extra de margen antes de descargar, para evitar parpadeo en el borde. */
  unloadMarginChunks: 1,
};

/**
 * Dataset único con TODO el mapa real (todas las calles, edificios y agua
 * de los chunks, ya combinados), usado solo por el minimapa: a diferencia
 * del mundo 3D (que carga por chunks cerca del jugador), el minimapa
 * siempre puede mostrar cualquier parte del mapa, incluso lejos de donde
 * el jugador está parado.
 */
export const OVERVIEW_DATA_URL = "/data/chetumal/overview.geojson";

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
};

export const COLLISION_CONFIG = {
  playerRadius: 0.45,
};

/**
 * Minimapa 2D en la esquina superior derecha, centrado en el jugador. Se
 * puede expandir (clic) a una vista grande al centro de la pantalla, que
 * además se puede arrastrar con el mouse para explorar lo ya cargado.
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
  maxRangeMeters: 1500,
  /** Cuánto cambia el rango por cada "tick" de la rueda del mouse. */
  zoomStep: 1.15,
  backgroundColor: "#e8e2d4",
  waterColor: "#2f8fae",
  roadColor: "#5b564c",
  avenueColor: "#332f2a",
  buildingColor: "#b7a890",
  buildingStrokeColor: "#8c7c63",
  playerColor: "#ff6f4a",
  borderColor: "rgba(27, 43, 52, 0.35)",
  labelColor: "#2a2420",
  labelFont: "11px 'Segoe UI', system-ui, sans-serif",
  /** Los nombres de calle solo se dibujan con zoom igual o mayor a este (rango menor = más zoom). */
  labelMaxRangeMeters: 140,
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
