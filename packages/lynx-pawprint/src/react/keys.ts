export type KeyAction = "next" | "prev" | "dismiss";

/**
 * Maps a key press to a tour action. keyCode 229 is a key an input method is still composing,
 * so it never moves the tour.
 */
export function keyAction(key: string, keyCode?: number): KeyAction | null {
  if (keyCode === 229) return null;

  switch (key) {
    case "Escape":
      return "dismiss";
    case "ArrowRight":
    case "Enter":
      return "next";
    case "ArrowLeft":
      return "prev";
    default:
      return null;
  }
}
