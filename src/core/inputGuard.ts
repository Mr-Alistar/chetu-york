// src/core/inputGuard.ts

/**
 * `true` mientras el foco está en un campo de texto (p. ej. el chat): los
 * atajos de teclado del juego (WASD, B, G, 1-5, etc.) se ignoran mientras
 * tanto, para poder escribir "w" o "1" sin que el personaje se mueva o
 * cambie de forma/arma.
 */
export function isTypingInField(): boolean {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement)) {
    return false;
  }
  return element.tagName === "INPUT" || element.tagName === "TEXTAREA" || element.isContentEditable;
}
