import type { KeyboardEvent } from "react";

/** The entry that a key leads to in a row of entries, or null for every other key. */
export function entryForKey(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowUp":
      return index < 0 ? count - 1 : (index - 1 + count) % count;
    case "ArrowDown":
      return (index + 1) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** Ctrl+Z or Cmd+Z. With Shift it is the way back. */
export const isUndo = (event: KeyboardEvent) =>
  (event.ctrlKey || event.metaKey) &&
  !event.shiftKey &&
  !event.altKey &&
  event.key.toLowerCase() === "z";

/** Touch screens open their keyboard over half the page when a text box gets the focus. */
export const isTouchScreen = () => mediaMatches("(pointer: coarse)");

/**
 * What Enter does in a box whose text counts already. The next text replaces this one, and the focus
 * stays, because the keys of the editor need it. A touch screen puts its keyboard away instead.
 */
export function finishTyping(box: HTMLInputElement): void {
  if (isTouchScreen()) box.blur();
  else box.select();
}

export const prefersLessMotion = () => mediaMatches("(prefers-reduced-motion: reduce)");

/** Without a screen, as in a test, nothing matches. */
const mediaMatches = (query: string) =>
  typeof matchMedia === "function" && matchMedia(query).matches;
