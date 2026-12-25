import type { KeyboardEvent } from "react";

import type { Actions } from "./actions";
import type { EditorStore } from "./store";

/** The keys of the whole editor. They only reach it while the focus is inside. */
export function pressKey(event: KeyboardEvent, store: EditorStore, actions: Actions): void {
  const { dialog, configView } = store.get();
  if (dialog || event.defaultPrevented || event.altKey) return;
  const key = event.key.toLowerCase();
  const isCommand = event.ctrlKey || event.metaKey;
  const typing = typingIn(event.target as Element);

  if (isCommand && (key === "z" || key === "y")) {
    // A text box has its own history.
    if (typing === "text") return;
    if (key === "y" || event.shiftKey) actions.redo();
    else actions.undo();
  } else if ((isCommand && key === "k") || (key === "/" && !isCommand && typing === null)) {
    // A setting or a map from there would take the place of the text that somebody types.
    if (configView.text === null) actions.openDialog({ type: "find" });
  } else if (key === "escape" && configView.isOpen && configView.text === null) {
    actions.closeConfigView();
  } else {
    return;
  }
  event.preventDefault();
}

/** What a key press would write into. */
function typingIn(element: Element): "text" | "number" | null {
  if (element.tagName === "TEXTAREA") return "text";
  if (element.tagName === "SELECT") return "number";
  if (!(element instanceof HTMLInputElement)) return null;
  if (element.inputMode === "numeric" || element.type === "number") return "number";
  return /^(?:text|search|password|email|url|tel)$/.test(element.type) ? "text" : null;
}
