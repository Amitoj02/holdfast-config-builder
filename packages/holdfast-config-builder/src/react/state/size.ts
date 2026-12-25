import { useCallback, useReducer, useRef, type RefCallback } from "react";

import type { Size } from "./snapshot";
import type { EditorStore } from "./store";

/** The style sheet has the same widths. */
const MEDIUM = 660;
const ROOMY = 980;
const WIDE = 1080;

function sizeFor(width: number): Size {
  if (width < MEDIUM) return "narrow";
  return width < WIDE ? "medium" : "wide";
}

/** Tells the store how much room the editor has. The width of the window says nothing about that. */
export function useSize(store: EditorStore): RefCallback<Element> {
  const observer = useRef<ResizeObserver | null>(null);
  const [, drawAgain] = useReducer((count: number) => count + 1, 0);
  return useCallback(
    (element: Element | null) => {
      observer.current?.disconnect();
      observer.current = null;
      if (!element) return;
      const update = (width: number) => {
        // An editor that is hidden has no width.
        if (width === 0) return;
        const size = sizeFor(width);
        const isRoomy = width >= ROOMY;
        const now = store.get();
        if (size !== now.size || isRoomy !== now.isRoomy) store.set({ size, isRoomy });
      };
      observer.current = new ResizeObserver(([entry]) => {
        if (entry) update(Math.round(entry.contentRect.width));
      });
      observer.current.observe(element);
      update(element.clientWidth);
      // Nobody listens to the store before the first picture, which would show the wrong layout.
      drawAgain();
    },
    [store],
  );
}
