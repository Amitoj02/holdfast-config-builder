import { createContext, useContext, useSyncExternalStore } from "react";

import { valueOf } from "../../core/read";
import type { Round } from "../../core/types";
import type { Actions } from "./actions";
import type { Snapshot } from "./snapshot";
import type { EditorStore, Host } from "./store";

export interface Editor {
  readonly store: EditorStore;
  readonly actions: Actions;
  /** What the page around the editor has set. */
  readonly host: Host;
}

export const EditorContext = createContext<Editor | null>(null);

function useContextValue(): Editor {
  const value = useContext(EditorContext);
  if (!value) throw new Error("This part of the editor needs an editor around it.");
  return value;
}

/**
 * What the editor shows now, or the part of it that `select` gives. With `select`, the component is
 * only drawn again when that part is another one, so it must not make a new object each time.
 */
export function useEditor(): Snapshot;
export function useEditor<T>(select: (state: Snapshot) => T): T;
export function useEditor(select: (state: Snapshot) => unknown = (state) => state): unknown {
  const { store } = useContextValue();
  const read = () => select(store.get());
  return useSyncExternalStore(store.subscribe, read, read);
}

/** Everything that people can do. It is the same object for as long as the editor is there. */
export function useActions(): Actions {
  return useContextValue().actions;
}

export function useHost(): Host {
  return useContextValue().host;
}

/** Gives the picture of a round's map. There is none when nobody can tell which map it is. */
export function useRoundImage() {
  const { mapImage } = useHost();
  return ({ values }: Round, size: "small" | "large" = "small"): string | undefined => {
    const map = valueOf(values.map_name);
    return map === undefined ? undefined : mapImage?.(map, size);
  };
}

/** For handlers that need the newest state, and for measuring before React draws. */
export function useStore(): EditorStore {
  return useContextValue().store;
}
