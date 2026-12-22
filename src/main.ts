// src/main.ts
import { Game } from "./core/Game";
import { showNamePrompt } from "./ui/NamePrompt";

const container = document.getElementById("app");
if (!container) {
  throw new Error("No se encontró el elemento #app en el DOM.");
}

showNamePrompt(container).then((playerName) => {
  const game = new Game(container);
  game.start(playerName).catch((error: unknown) => {
    console.error("No se pudo iniciar el juego:", error);
  });
});
