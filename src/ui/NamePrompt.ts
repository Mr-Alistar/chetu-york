// src/ui/NamePrompt.ts

/**
 * Pantalla inicial que pide un nombre de usuario antes de entrar al juego;
 * ese nombre se muestra sobre la cápsula del jugador y se comparte con los
 * demás conectados por LAN. Si se deja vacío, se asigna uno genérico.
 */
export function showNamePrompt(container: HTMLElement): Promise<string> {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.className = "name-prompt";

    const box = document.createElement("form");
    box.className = "name-prompt__box";

    const title = document.createElement("h1");
    title.className = "name-prompt__title";
    title.textContent = "Chetumal 3D";

    const label = document.createElement("label");
    label.className = "name-prompt__label";
    label.textContent = "¿Cómo te llamas?";
    label.htmlFor = "name-prompt-input";

    const input = document.createElement("input");
    input.id = "name-prompt-input";
    input.type = "text";
    input.maxLength = 16;
    input.placeholder = "Tu nombre";
    input.autocomplete = "off";

    const button = document.createElement("button");
    button.type = "submit";
    button.className = "name-prompt__button";
    button.textContent = "Jugar";

    box.append(title, label, input, button);
    overlay.append(box);
    container.appendChild(overlay);

    box.addEventListener("submit", (event) => {
      event.preventDefault();
      const typed = input.value.trim().slice(0, 16);
      const name = typed || `Jugador${Math.floor(Math.random() * 1000)}`;
      container.removeChild(overlay);
      resolve(name);
    });

    requestAnimationFrame(() => input.focus());
  });
}
