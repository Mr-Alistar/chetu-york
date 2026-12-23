# Chetumal 3D

Base modular de un juego 3D en navegador ambientado en Chetumal, Quintana
Roo, construida con Vite + TypeScript + Three.js en estilo low-poly. El
suelo es el mapa **real** de OpenStreetMap (atribución ODbL visible en el
HUD), texturizado con teselas ya renderizadas (igual que Google Maps),
cargado en **chunks** de 300 x 300 m según el jugador camina: el mundo no
tiene límite fijo, y cada chunk se arma con teselas reales para cualquier
parte del mundo, no solo Chetumal — ver "De dónde sale el mapa" más abajo
para los detalles.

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
  el panel de abajo (o `1`-`3`): espada (cuerpo a cuerpo, con su propia
  animación de golpe, clic para pegarle a quien esté cerca y de frente),
  pistola y francotirador (con retroceso y destello al disparar; clic para
  disparar siempre hacia donde apunta la cruz, al centro de la pantalla,
  sin importar la posición del mouse; con el francotirador, clic derecho
  sostenido hace zoom para apuntar mejor). El arma equipada, y el golpe o
  disparo, también se ven en los demás jugadores conectados por LAN.
  Construcción y combate son excluyentes: activar uno desactiva el otro.
- Botón **PvP** (abajo a la izquierda): mientras no lo actives, nadie
  puede hacerte daño (ni con espada ni disparos), sin importar que estés
  en modo combate o no. Con el PvP activado se ve una barra de vida sobre
  tu nombre (y sobre el de cualquier otro jugador que también lo tenga
  activado); al llegar a 0 mueres y reapareces a los pocos segundos.
- Botón **💬 Chat** (abajo a la derecha, o tecla `Enter`): abre el chat,
  con dos pestañas:
  - **Global**: un mensaje de texto para todos los conectados por LAN.
  - **Grupo**: buscá por nombre a quien esté conectado e invitalo (no
    hace falta que acepte un desconocido: la invitación le aparece con
    botones Aceptar/Rechazar). Ya en un grupo, hay un chat aparte solo
    para sus integrantes, un botón **📍** para compartir tu posición
    actual como un mensaje con un enlace cliqueable ("Ir a X, Z") que
    teletransporta a quien le hace clic, y a todos los del grupo se los
    ve marcados (con su nombre) en el minimapa, aunque estén lejos.
  `Escape` cierra el chat; mientras se escribe ahí, ninguna tecla del
  juego (WASD, `B`, `G`, etc.) hace nada.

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

## De dónde sale el mapa: teselas reales, no datos vectoriales

Versiones anteriores de este proyecto le pedían a la [Overpass
API](https://overpass-api.de/) (el motor de consultas de OpenStreetMap)
las calles y el agua de cada chunk como datos vectoriales, para dibujarlos
a mano como mallas 3D. Esa API es para uso humano/de navegador ocasional,
no para las consultas sostenidas y repetidas que pide un juego — por más
que se agregaran espejos, colas, reintentos y caché, sufría cortes,
saturación y, en zonas densas nunca visitadas, demoras de minutos. Se
abandonó por completo.

Ahora **tanto el mundo 3D como el minimapa** usan lo mismo: teselas de
mapa ya renderizadas (estilo Google Maps), del propio
[OpenStreetMap](https://www.openstreetmap.org/) (`tile.openstreetmap.org`,
gratis, sin API key, con la proyección de Mercator estándar que usan todos
esos servicios, ver `src/geo/webMercator.ts`). Una tesela ya es la
imagen final (calles, agua, nombres, todo); no hace falta pedirle nada a
Overpass ni mantener una caché propia en el servidor, porque las teselas
ya existen, pre-renderizadas, para todo el planeta:

- **Minimapa** (`src/ui/MiniMap.ts`): dibuja las teselas que caen dentro
  de la vista actual directo en el canvas 2D. Por eso se ve el mapa real
  completo a cualquier zoom, incluso a escala de país. Un clic en el
  minimapa expandido convierte el pixel en lat/lon real (inversa de la
  proyección Mercator) y de ahí a metros locales (`src/geo/projection.ts`,
  la misma proyección que usa el resto del juego) para teletransportar al
  jugador ahí.
- **Mundo 3D** (`src/world/ChunkTexture.ts` + `ChunkManager.ts`): cada
  chunk de 300 x 300 m compone en un canvas las teselas que lo cubren (1 a
  4, según el zoom) y las usa como textura de un plano: el "suelo" de cada
  chunk es, literalmente, el mapa real visto desde arriba. El plano lleva
  filtrado anisotrópico (`texture.anisotropy`) para que no se vea borroso
  al mirarlo en ángulo rasante (como mirar una calle hacia el horizonte,
  en vez de desde arriba), y siempre se elige una tesela de más detalle
  del necesario para achicarla (nunca una de menos detalle para
  agrandarla, que se ve borroso).

Esto ya no depende de Overpass para nada visual: cargar una zona nueva, en
cualquier parte del mundo, es tan rápido y confiable como ya lo era el
minimapa. El servidor (`server/index.mjs`) quedó solo como relay de
WebSocket para el multijugador LAN, sin ninguna ruta HTTP de mapa.

> **Limitaciones conocidas**: (1) el tile server público de OpenStreetMap
> tampoco está pensado para tráfico alto y sostenido de una app; para un
> uso serio y constante, lo correcto a futuro es correr un tile server
> propio o pagar un proveedor (MapTiler, Mapbox) en vez de depender del
> público — mismo tipo de límite que Overpass, pero mucho más liviano
> (una imagen ya lista pesa y cuesta menos que una consulta compleja).
> (2) Una tesela raster tiene un techo de nitidez real: de cerca, sobre
> todo mirando casi al ras del suelo, se nota algo de borrosidad que ni el
> filtrado anisotrópico ni más resolución eliminan del todo — ahí sí hay
> un techo. Para una nitidez perfecta a cualquier distancia, lo correcto
> es pasar a **teselas vectoriales** (MVT) de un proveedor con cuenta
> gratis (MapTiler, por ejemplo) y volver a dibujar las calles como líneas
> (como antes, pero alimentadas por teselas ya hechas en vez de Overpass
> en vivo): queda como posible paso futuro, no hecho todavía porque pide
> una cuenta/clave externa.
> (3) la proyección lat/lon → metros (`src/geo/projection.ts`) sigue
> siendo un plano tangente simple centrado en Chetumal: es precisa cerca de
> ahí, pero a cientos/miles de km de distancia empieza a distorsionarse
> (el punto exacto de teletransporte se desvía un poco). Arreglarlo del
> todo (p. ej. reproyectando por región) es trabajo futuro.

## Rendimiento

Cada chunk es un solo plano con una sola textura (en vez de cientos de
mallas de calles/edificios individuales), así que dibujar el mundo es
barato sin importar qué tan real o denso sea el área. La sombra del sol
también sigue al jugador con un mapa de sombras chico (en vez de uno
grande y fijo cubriendo todo el mapa), y usa `PCFShadowMap` en vez de la
variante "soft", más cara.

## Estructura del proyecto

```
src/
├── main.ts              # Punto de entrada
├── styles/main.css       # Estilos del canvas, HUD, minimapa y panel de construcción
├── core/                 # Motor, input (teclado/mouse), configuración y orquestador (Game)
├── geo/                  # Proyección lat/lon → metros y proyección Mercator de las teselas
├── world/                # Construcción visual del mundo, chunks (textura de mapa real), colisiones y BuildManager
├── entities/             # Personaje, cámara de seguimiento y jugadores remotos (LAN)
├── network/              # Cliente WebSocket del multijugador
└── ui/                   # HUD, minimapa y chat (global + grupos)

server/
└── index.mjs             # Servidor WebSocket de relay (posiciones y bloques) para la LAN
```

## Estado actual

Movimiento y salto del personaje por el mapa real, en vivo y sin límite
fijo (ver arriba), con colisiones simples contra bloques construidos,
cámara orientable con el mouse (clic derecho) con tres modos (1ra/2da/3ra
persona, tecla `C`), minimapa expandible con zoom y teletransporte, modo
construcción (formas y colores, tecla `B`) y multijugador por LAN (ver
posición y construcciones de otros jugadores en la misma red, chat global
y grupos con chat aparte, ubicación en el minimapa y teletransporte por
coordenadas compartidas). No incluye
pantalla de inicio, menús ni NPCs; esas mecánicas se agregarán en
iteraciones futuras sobre esta misma arquitectura.
