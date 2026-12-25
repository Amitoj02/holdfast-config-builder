import { createContext, useContext, useEffect } from "react";

/** Keeps a function that writes what waits in a box, and gives one that forgets it again. */
type Wait = (write: () => void) => () => void;

/** The page can ask for what waits in a box before somebody leaves the box. */
export const WaitingContext = createContext<Wait>(() => () => {});

/** `write` is for what is typed in a box and only written when the box is left, or null. */
export function useWaiting(write: (() => void) | null): void {
  const wait = useContext(WaitingContext);
  useEffect(() => (write ? wait(write) : undefined));
}
