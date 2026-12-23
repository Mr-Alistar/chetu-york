# Chetumal 3D

Base modular de un juego 3D en navegador ambientado en Chetumal, Quintana
Roo, construida con Vite + TypeScript + Three.js en estilo low-poly. El mapa
son las calles y el agua **reales** de OpenStreetMap (vía Overpass; Google
Maps no ofrece una exportación abierta de datos vectoriales, con atribución
ODbL visible en el HUD), cargadas en **chunks** de 300 x 300 m según el
jugador camina: el mundo no tiene límite fijo, y el servidor le pide el
mapa a Overpass **en vivo** (con caché en disco) para cualquier parte del
mundo, no solo Chetumal — ver "De dónde salen los datos del mapa" más abajo
para los detalles y limitaciones de esto.

## Requisitos

- Node.js 18 o superior.

## Comandos

```bash
npm install
npm run dev
```

Abre la URL que indique Vite (por defecto `http://localhost:5173`). Primero
pide un nombre de usuario (se muestra sobre tu personaje, y sobre el de
cada jugador conectado por LAN); después entra directo a la escena. El
personaje es una figura low-poly articulada (torso, cabeza, brazos y
piernas) que balancea brazos y piernas al caminar.

- `W, A, S, D` o las flechas direccionales: mover al personaje.
- Clic derecho sostenido + mover el mouse: orienta la cámara, y el
  personaje camina y mira hacia donde apunta. Una cruz fija en el centro
  de la pantalla (como en Minecraft) marca siempre hacia dónde se está
  apuntando (útil sobre todo en modo construcción).
- Espacio: saltar.
- `C`: cicla la cámara entre tercera persona (detrás, la de siempre),
  primera persona (desde los ojos) y "segunda persona" (desde el frente,
  mirando al personaje de cara).
- Clic en el minimapa (esquina superior derecha): lo expande al centro de
  la pantalla, con el mapa real (estilo Google Maps, ver "De dónde salen
  los datos del mapa" más abajo) de fondo — se puede arrastrar para
  explorarlo y hacer zoom (rueda del mouse) desde la calle hasta ver varios
  países; clic afuera lo cierra, clic adentro teletransporta al jugador a
  ese punto exacto (cargando el mundo 3D ahí, aunque nunca se haya
  caminado por esa zona).
- `B`: entra/sale del **modo construcción** (como en Minecraft). Mueve el
  mouse para apuntar a dónde quieres construir (un fantasma translúcido
  muestra dónde caería); con el panel que aparece abajo (o las teclas
  `1`-`5` para la forma, `Q`/`E` para el color, `R` para rotar y `+`/`-`
  para la escala): clic para construir, `Supr`/`Backspace` para borrar el
  bloque al que apuntas. Al apuntar a un bloque ya puesto, el siguiente se
  "imanta" exactamente contra esa cara (como las caras de un bloque de
  Minecraft), en vez de quedar a mitad de camino; sosteniendo `Shift` se
  desactiva el imán, para colocarlo libremente en cualquier punto. El
  alcance es limitado
  (como en Minecraft): más allá de cierta distancia el fantasma se pone
  en rojo y no se puede construir ni borrar ahí. Cada bloque tiene
  colisión real (no se puede caminar a través de él), se ve también en
  el minimapa (puntos de color), se comparte con quien esté conectado por
  LAN y se guarda en el servidor (`server/world-data.json`), así que
  sigue ahí aunque se reinicie.
- `G`: entra/sale del **modo combate** (shooter). Tres armas elegibles con
  el panel de abajo (o `1`-`3`): espada (cuerpo a cuerpo, clic para
  golpear a quien esté cerca y de frente), pistola y francotirador (clic
  para disparar hacia donde apunta la cruz; con el francotirador, clic
  derecho sostenido hace zoom para apuntar mejor). Construcción y combate
  son excluyentes: activar uno desactiva el otro.
- Botón **PvP** (abajo a la izquierda): mientras no lo actives, nadie
  puede hacerte daño (ni con espada ni disparos), sin importar que estés
  en modo combate o no. Con el PvP activado se ve una barra de vida sobre
  tu nombre (y sobre el de cualquier otro jugador que también lo tenga
  activado); al llegar a 0 mueres y reapareces a los pocos segundos.

### Celular / tablet

Si abres la URL desde un dispositivo con pantalla táctil, aparecen
controles en pantalla automáticamente (no hace falta nada extra):

- Joystick (abajo a la izquierda): moverse.
- Arrastrar el dedo por el resto de la pantalla: mirar alrededor (equivale
  al clic derecho + arrastre del mouse).
- Botones (abajo a la derecha): Saltar, Cámara y Construir; con el modo
  construcción activo aparecen además "Poner" y "Quitar" (equivalen al
  clic izquierdo y a `Supr`). El panel de formas/colores/rotar/escala es
  el mismo que en escritorio, y sus botones ya responden al tacto.

Otros comandos disponibles:

```bash
npm run build    # compila TypeScript y genera el build de producción
npm run preview  # sirve el build de producción generado por "build"
```

## Multijugador por red local (LAN)

Un servidor WebSocket aparte retransmite la posición de cada jugador y los
bloques construidos a todos los demás conectados; no corre el juego ni
valida nada, solo reenvía mensajes y guarda el estado para quien se conecte
después.

1. En una terminal, levanta el servidor (queda corriendo):
   ```bash
   npm run server
   ```
2. En otra terminal, levanta el juego ya expuesto a tu red local:
   ```bash
   npm run dev:lan
   ```
   Vite imprime algo como `Network: http://192.168.x.x:5173/` — esa es tu
   IP local.
3. Tú entras normal por `http://localhost:5173`. Para que otro equipo en la
   **misma red Wi-Fi/LAN** te vea (y tú a él), que abra esa URL
   `http://192.168.x.x:5173` en su navegador. El cliente se conecta al
   servidor usando el mismo host con el que cargó la página, así que no
   hace falta configurar nada más.
4. Si no se conectan: revisa que ambos equipos estén en la misma red y que
   el firewall de Windows no esté bloqueando el puerto `5173` (el del juego)
   ni el `8787` (el del servidor de multijugador) para conexiones entrantes.

Si no hay servidor corriendo, el juego funciona igual en modo solo jugador
(simplemente nadie más ve tu posición ni tus bloques).

### Desplegar en un hosting (cliente y servidor en dominios distintos)

Si el cliente (`dist/`, como sitio estático) y el servidor
(`server/index.mjs`, como app Node.js) quedan alojados en **dominios
separados** (típico en PaaS como Railway/Zeabur/este tipo de paneles), el
cliente ya no puede asumir "mismo host de la página" para encontrar al
servidor. Para eso existe la variable de entorno `VITE_WS_URL`: al
compilar el cliente (`npm run build`), defínela con la URL completa
(protocolo incluido) del servidor:

```bash
VITE_WS_URL=wss://tu-servidor.ejemplo.com npm run build
```

Usa `wss://` (no `ws://`) y **sin puerto** si el hosting del servidor
expone todo detrás de HTTPS/443 (lo más común); si te sirve directo un
puerto propio, inclúyelo (`wss://tu-servidor.ejemplo.com:8787`). Sin esta
variable, el cliente sigue con el comportamiento de siempre (mismo host
de la página, puerto `8787`), que es lo que quieres para LAN/desarrollo
local.

El servidor (`server/index.mjs`) ya respeta la variable `PORT` que le dé
el hosting (`process.env.PORT ?? 8787`), así que normalmente no hace
falta tocarle nada a él.

## De dónde salen los datos del mapa y cómo se cargan por chunks

El mapa real (solo calles y agua; los edificios ya no se renderizan, por
rendimiento) **ya no está pre-generado**: el mundo no tiene límite fijo, se
puede caminar a cualquier parte, y el servidor (`server/index.mjs` +
`server/osmProxy.mjs`) le pide los datos a la [Overpass
API](https://overpass-api.de/) (OpenStreetMap) **en vivo**, por chunk de
300 x 300 m, según hacia dónde camine cada jugador:

- `src/world/ChunkManager.ts` calcula, cada cuadro, en qué chunk está el
  jugador y pide al servidor (`GET /osm/area?south=&north=&west=&east=`,
  ver `src/network/apiBase.ts`) el área de los chunks dentro de un radio
  configurable (`CHUNK_CONFIG.loadRadiusChunks`), liberando (dispose) los
  que quedaron lejos.
- El servidor parte el mundo en una rejilla fija de grados (`GRID_DEG` en
  `osmProxy.mjs`) y **cachea en disco** (`server/osm-cache/`, no se sube al
  repo) cada celda la primera vez que se pide, para no volver a golpear a
  Overpass después; los pedidos a Overpass van en cola (uno a la vez, con
  reintentos) para no parecer un abuso.
- **Varios espejos de Overpass** (`OVERPASS_URLS` en `osmProxy.mjs`:
  overpass-api.de, kumi.systems, openstreetmap.fr, private.coffee): cada
  reintento de una celda rota al siguiente espejo en vez de insistir en el
  mismo. El principal (overpass-api.de) es el que más se satura fuera de
  Chetumal; los demás, operados por otra gente, suelen responder aunque el
  principal esté dando 502. Cada espejo tiene su **propia cola** (en vez de
  una sola cola global para los cuatro): así, si de golpe hacen falta
  muchas celdas a la vez (p. ej. al teletransportarse a una zona nueva
  lejos de Chetumal, como una ciudad grande), hasta 4 se atienden en
  paralelo (una por espejo) en vez de formar una sola fila donde cada una
  podía tardar varios minutos en llegarle su turno.
- **Chetumal viene pre-cargado**: al arrancar, si la caché está vacía, el
  servidor la siembra de una vez con `public/data/chetumal/overview.geojson`
  (el dataset que ya se había generado antes a mano), así que el área que
  de verdad se juega hoy no depende de que Overpass responda rápido.

> **Limitación conocida**: el endpoint público de Overpass está pensado
> para uso humano/de navegador, no para pedidos automáticos sostenidos — su
> propia página de error lo dice ("for automated or high-volume use, run a
> local Overpass API instance"). Rotar entre varios espejos (arriba) baja
> mucho las fallas fuera de Chetumal, pero no las elimina: si **todos** los
> espejos están saturados a la vez, ese chunk queda sin calles hasta que un
> reintento tenga éxito (el juego no se rompe, sigue funcionando con lo ya
> cargado). Para un uso serio y confiable en todo el mundo, lo correcto a
> futuro es correr un Overpass propio (self-hosted) en vez de depender de
> los públicos.
>
> Además, la proyección lat/lon → metros (`src/geo/projection.ts`) sigue
> siendo un plano tangente simple centrado en Chetumal: es precisa cerca de
> ahí, pero a cientos/miles de km de distancia empieza a distorsionarse
> (calles desalineadas). Arreglarlo del todo (p. ej. reproyectando por
> región) es trabajo futuro, no parte de este cambio.

### El minimapa: teselas de mapa real, no dibujado a mano

El minimapa (`src/ui/MiniMap.ts`) **no** usa Overpass ni las calles/agua de
los chunks del mundo 3D: de fondo dibuja teselas de mapa ya renderizadas
(estilo Google Maps/Mapbox) del propio [OpenStreetMap](https://www.openstreetmap.org/)
(`tile.openstreetmap.org`, gratis, sin API key), con la proyección de
Mercator estándar (`src/geo/webMercator.ts`) que usan todos esos servicios.
Por eso se ve el mapa real completo a cualquier zoom, incluso a escala de
país o de región, sin tener que pedirle nada a Overpass ni guardar nada en
caché propia: las teselas ya existen, pre-renderizadas, para todo el
planeta. Un clic en el minimapa expandido convierte el pixel al lat/lon
real (inversa de la proyección Mercator) y de ahí a metros locales (la
misma proyección de `projection.ts` que usa el resto del juego) para
teletransportar al jugador — el mundo 3D entonces carga esos chunks ahí
normalmente, por Overpass, como cualquier otro lugar.

> **Limitación conocida**: igual que con Overpass, el tile server público
> de OpenStreetMap no está pensado para tráfico alto y sostenido de una
> app; para un uso serio y constante, lo correcto a futuro es correr un
> tile server propio (o pagar un proveedor) en vez de depender del
> público.

## Rendimiento

Con miles de edificios y vías reales, dibujar una malla por cada uno sería
muy lento. Por eso, al cargar cada chunk (`world/BuildingBuilder.ts`,
`RoadBuilder.ts`, `TerrainWater.ts`), todas sus geometrías se funden en una
sola malla por tipo (edificios con color por vértice, avenidas, calles,
agua), reduciendo cientos de llamadas de dibujo a unas pocas por chunk. La
sombra del sol también sigue al jugador con un mapa de sombras chico
(en vez de uno grande y fijo cubriendo todo el mapa), y usa `PCFShadowMap`
en vez de la variante "soft", más cara.

## Estructura del proyecto

```
src/
├── main.ts              # Punto de entrada
├── styles/main.css       # Estilos del canvas, HUD, minimapa y panel de construcción
├── core/                 # Motor, input (teclado/mouse), configuración y orquestador (Game)
├── geo/                  # Proyección lat/lon → metros y parseo del GeoJSON
├── world/                # Construcción visual del mundo, chunks, colisiones AABB y BuildManager
├── entities/             # Personaje, cámara de seguimiento y jugadores remotos (LAN)
├── network/              # Cliente WebSocket del multijugador
└── ui/                   # HUD y minimapa

server/
├── index.mjs             # Servidor WebSocket de relay (posiciones y bloques) para la LAN
└── osmProxy.mjs          # Proxy + caché en disco del mapa real (OpenStreetMap/Overpass) en vivo
```

## Estado actual

Movimiento y salto del personaje por el mapa real, en vivo y sin límite
fijo (ver arriba), con colisiones simples contra bloques construidos,
cámara orientable con el mouse (clic derecho) con tres modos (1ra/2da/3ra
persona, tecla `C`), minimapa expandible con zoom y teletransporte, modo
construcción (formas y colores, tecla `B`) y multijugador por LAN (ver
posición y construcciones de otros jugadores en la misma red). No incluye
pantalla de inicio, menús ni NPCs; esas mecánicas se agregarán en
iteraciones futuras sobre esta misma arquitectura.
