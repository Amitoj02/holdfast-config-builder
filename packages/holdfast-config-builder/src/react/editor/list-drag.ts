import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { flushSync } from "react-dom";

import { useActions } from "../state/context";
import { focusRow, pinnedHeight, scrollerOf } from "./list-rows";

/** Near the top and the bottom of the list it scrolls by itself. In pixels. */
const TOP_EDGE = 30;
const BOTTOM_EDGE = 70;
/** In pixels per millisecond. */
const SCROLL_SPEED = 0.42;
/** How far a row can be dragged past the middle of the first and the last one. */
const PAST_THE_END = 8;
/** The keys go on from the row, but the outline is for people who came to it with a key. */
const UNSEEN: FocusOptions = { focusVisible: false };

/** The places are counted from 0. */
export interface Drag {
  readonly from: number;
  readonly to: number;
}

/** The place that a round has while another one is held over the list. */
export function placeDuring(drag: Drag | null, index: number): number {
  if (!drag) return index;
  const { from, to } = drag;
  if (index === from) return to;
  if (index > from && index <= to) return index - 1;
  if (index < from && index >= to) return index + 1;
  return index;
}

/**
 * Dragging a row by its grip, with a mouse, a finger or a pen. The rows only move on the screen until
 * the row is let go. With a keyboard, "Move up" and "Move down" do the same.
 */
export function useDrag() {
  const { moveRound } = useActions();
  const [drag, setDrag] = useState<Drag | null>(null);
  const stopListening = useRef<(() => void) | null>(null);
  useEffect(() => () => stopListening.current?.(), []);

  const start = useCallback(
    (event: ReactPointerEvent<HTMLElement>, round: string) => {
      const row = event.currentTarget.closest("li");
      if (event.button !== 0 || !row || stopListening.current) return;
      event.preventDefault();
      focusRow(row, UNSEEN);

      const { pointerId } = event;
      const scroller = scrollerOf(row);
      const rows = [...row.parentElement!.children] as HTMLElement[];
      const middles = rows.map(({ offsetTop, offsetHeight }) => offsetTop + offsetHeight / 2);
      const from = rows.indexOf(row);
      const middle = middles[from]!;
      const height = row.offsetHeight;
      const startsAt = event.clientY + scroller.scrollTop;
      const least = middles[0]! - middle - PAST_THE_END;
      const most = middles.at(-1)! - middle + PAST_THE_END;
      let y = event.clientY;
      let to = from;

      const draw = () => {
        const by = Math.min(most, Math.max(least, y + scroller.scrollTop - startsAt));
        let next = from;
        rows.forEach((other, index) => {
          if (index === from) return;
          const isBelow = index > from;
          const isPassed = isBelow ? middle + by > middles[index]! : middle + by < middles[index]!;
          if (isPassed) next = isBelow ? Math.max(next, index) : Math.min(next, index);
          shift(other, isPassed ? (isBelow ? -height : height) : 0);
        });
        shift(row, by);
        if (next !== to) setDrag({ from, to: next });
        to = next;
      };

      let frame = 0;
      let before: number | undefined;
      const follow = (now: number) => {
        const { top, bottom } = scroller.getBoundingClientRect();
        const isAtTop = y < top + pinnedHeight(scroller) + TOP_EDGE;
        const direction = isAtTop ? -1 : y > bottom - BOTTOM_EDGE ? 1 : 0;
        scroller.scrollTop += direction * SCROLL_SPEED * (now - (before ?? now));
        before = now;
        draw();
        frame = requestAnimationFrame(follow);
      };

      const end = (isDropped: boolean) => {
        stopListening.current?.();
        if (isDropped) draw();
        // At once, so that the rows slide from where they are now.
        flushSync(() => {
          setDrag(null);
          if (isDropped && to !== from && row.isConnected) moveRound(round, to + 1);
        });
        for (const other of rows) other.style.transform = "";
        focusRow(row, UNSEEN);
      };

      const listeners = new AbortController();
      const { signal } = listeners;
      const isIt = (event: PointerEvent) => event.pointerId === pointerId;
      const listen = (name: "pointermove" | "pointerup" | "pointercancel", act: () => void) =>
        addEventListener(
          name,
          (event) => {
            if (!isIt(event)) return;
            y = event.clientY;
            act();
          },
          { signal },
        );
      listen("pointermove", () => {});
      listen("pointerup", () => end(true));
      listen("pointercancel", () => end(false));
      addEventListener(
        "keydown",
        (event) => {
          // As long as a row is held, no key can do something else to the list.
          event.stopPropagation();
          if (event.key === "Escape") end(false);
        },
        { capture: true, signal },
      );
      stopListening.current = () => {
        listeners.abort();
        cancelAnimationFrame(frame);
        stopListening.current = null;
      };
      setDrag({ from, to });
      frame = requestAnimationFrame(follow);
    },
    [moveRound],
  );

  return { drag, start };
}

function shift({ style }: HTMLElement, by: number): void {
  const transform = by === 0 ? "" : `translateY(${by}px)`;
  if (style.transform !== transform) style.transform = transform;
}
