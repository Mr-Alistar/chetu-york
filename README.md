# Chetumal 3D

Base modular de un juego 3D en navegador ambientado en Chetumal, Quintana
Roo, construida con Vite + TypeScript + Three.js en estilo low-poly. El mapa
es el centro urbano **real** de Chetumal (calles, edificios y la costa de la
Bahía de Chetumal), exportado de OpenStreetMap vía Overpass (Google Maps no
ofrece una exportación abierta de datos vectoriales; OSM es la fuente libre
equivalente para este tipo de proyecto, con atribución ODbL visible en el
HUD). El área cubierta es de 6 km x 6 km alrededor del Boulevard Bahía,
cargada en **chunks**: el juego solo mantiene en memoria y en escena los
chunks cercanos al jugador, y va cargando/descargando más conforme camina.

## Requisitos

- Node.js 18 o superior.

## Comandos

```bash
npm install
npm run dev
```

Abre la URL que indique Vite (por defecto `http://localhost:5173`). El juego
entra directamente a la escena:

- `W, A, S, D` o las flechas direccionales: mover al personaje.
- Clic derecho + arrastrar el mouse: orientar la cámara; el personaje
  camina y mira hacia donde apunta la cámara (el clic izquierdo queda libre
  para futuras interacciones).
- Espacio: saltar.
- `C`: cicla la cámara entre tercera persona (detrás, la de siempre),
  primera persona (desde los ojos) y "segunda persona" (desde el frente,
  mirando al personaje de cara).
- Clic en el minimapa (esquina superior derecha): lo expande al centro de
  la pantalla, donde se puede arrastrar para explorar lo ya cargado
  (rueda del mouse: zoom); clic afuera lo cierra, clic adentro teletransporta
  al jugador a ese punto.

Otros comandos disponibles:

```bash
npm run build    # compila TypeScript y genera el build de producción
npm run preview  # sirve el build de producción generado por "build"
```

## De dónde salen los datos del mapa y cómo se cargan por chunks

`public/data/chetumal/` contiene el mapa real, pre-partido en chunks
estáticos de 300 x 300 m (`chunks/{cx}_{cz}.geojson`) más un
`manifest.json` con la lista de chunks disponibles. Los datos se generaron
con una consulta real a la [Overpass API](https://overpass-api.de/) sobre
OpenStreetMap, recortada a 6 km x 6 km alrededor del Boulevard Bahía
(`lat: 18.4935, lon: -88.2999`, configurado en `src/core/config.ts`):

- **Calles/avenidas**: todas las vías (`way["highway"]`) reales del área,
  con su `name` cuando OSM lo trae (se muestra en el minimapa expandido).
- **Edificios**: todos los polígonos (`way["building"]`) reales; los que no
  traen `height` ni `building:levels` en OSM usan la altura de respaldo
  determinística (hash del id) descrita en `BuildingBuilder.ts`.
- **Agua**: el lado "agua" de la costa real de la Bahía de Chetumal se
  clasifica en una cuadrícula fina (75 m) comparando cada celda contra el
  punto de costa más cercano, en vez de trazar un polígono siguiendo la
  curva exacta (que se autointerseca fácilmente en una costa larga y
  serpenteante); por eso el agua se ve "en bloques", acorde al estilo
  low-poly.

En el navegador, `src/world/ChunkManager.ts` carga el manifest una vez y
luego, cada cuadro, calcula en qué chunk está el jugador y pide (fetch) los
chunks dentro de un radio configurable (`CHUNK_CONFIG.loadRadiusChunks` en
`src/core/config.ts`), liberando (dispose de geometrías/materiales) los que
quedaron fuera de ese radio más un margen. Así el juego puede recorrer todo
el mapa sin tener los ~12 000 edificios reales en memoria a la vez.

### Regenerar o ampliar el área real

El script que genera `public/data/chetumal/` no forma parte del build (se
corrió una sola vez para producir los archivos estáticos). Para repetirlo o
ampliar el área:

1. Descarga datos de [Overpass API](https://overpass-api.de/) (o algún
   espejo, p. ej. `overpass.openstreetmap.fr`) para el bounding box deseado,
   pidiendo `way["highway"]`, `way["building"]` y, para la costa,
   `way["natural"="coastline"]`.
2. Escribe un script (Node) que: proyecte lat/lon a metros locales con el
   mismo origen de `src/core/config.ts`, asigne cada feature al/los chunk(s)
   de 300 x 300 m que toca, y escriba un `.geojson` por chunk más el
   `manifest.json` con la lista `[cx, cz]` de los chunks escritos.
3. Reemplaza el contenido de `public/data/chetumal/` y corre `npm run dev`.

> Si cambias el tamaño del área jugable, ajusta `MAP_HALF_EXTENT_M` en
> `src/core/config.ts` (controla el límite de colisión y el plano de suelo).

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
├── styles/main.css       # Estilos del canvas, HUD y minimapa
├── core/                 # Motor, input (teclado/mouse), configuración y orquestador (Game)
├── geo/                  # Proyección lat/lon → metros y parseo del GeoJSON
├── world/                # Construcción visual del mundo, chunks y colisiones AABB
├── entities/             # Personaje y cámara de seguimiento
└── ui/                   # HUD y minimapa
```

## Estado actual

Movimiento y salto del personaje por el mapa real de Chetumal (cargado por
chunks), con colisiones simples contra edificios y límites del mundo,
cámara orientable con el mouse (clic derecho) con tres modos (1ra/2da/3ra
persona, tecla `C`) y minimapa expandible con zoom y teletransporte. No
incluye pantalla de inicio, menús, misiones ni NPCs; esas mecánicas se
agregarán en iteraciones futuras sobre esta misma arquitectura.
