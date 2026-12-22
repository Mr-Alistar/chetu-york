// src/main.ts
import { Game } from "./core/Game";

const container = document.getElementById("app");
if (!container) {
  throw new Error("No se encontró el elemento #app en el DOM.");
}

const game = new Game(container);
game.start().catch((error: unknown) => {
  console.error("No se pudo iniciar el juego:", error);
});
