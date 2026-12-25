import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { cx } from "./cx";
import { isTouchScreen } from "./keys";

/** What the Tab key can reach. */
export const FOCUSABLE = [
  "button:not(:disabled)",
  "input:not(:disabled)",
  "select",
  "textarea",
  "a[href]",
  "[tabindex='0']",
]
  .map((selector) => `${selector}:not([tabindex='-1'])`)
  .join(",");

/** Below this width of the editor it comes up from below, over the whole width. */
const SHEET_BELOW = 560;
/** The room to the edges of the editor, and to the button that opened it. */
const EDGE = 8;
const GAP = 6;
const LOWEST = 140;

interface PopoverProps {
  /** The button that opened it. It gets the focus back. */
  anchor: HTMLElement;
  onClose(): void;
  width?: number;
  /** Its right side is where the button ends. */
  isAtEnd?: boolean;
  children: ReactNode;
}

/**
 * A small panel next to a button. It is drawn in the layer of the editor, so that no scrolling pane
 * cuts it off, and it keeps the editor's colors and size.
 */
export function Popover({ anchor, onClose, width, isAtEnd, children }: PopoverProps) {
  const box = useRef<HTMLDivElement>(null);
  const [isSheet, setIsSheet] = useState(false);
  const root = anchor.closest<HTMLElement>(".hcb");
  const layer = root?.querySelector<HTMLElement>(":scope > .hcb-layer");

  const place = () => {
    if (!box.current || !root) return;
    const { style } = box.current;
    const area = root.getBoundingClientRect();
    const isNarrow = area.width < SHEET_BELOW;
    setIsSheet(isNarrow);
    if (isNarrow) {
      style.cssText = "";
      return;
    }
    const from = anchor.getBoundingClientRect();
    const room = area.width - 2 * EDGE;
    // The width comes first, because it decides how high the text is.
    style.width = width ? `${Math.min(room, width)}px` : "";
    style.minWidth = `${Math.min(room, from.width)}px`;
    const wide = box.current.offsetWidth;
    const high = box.current.scrollHeight + 2;
    const below = area.bottom - from.bottom - GAP - EDGE;
    const above = from.top - area.top - GAP - EDGE;
    const isAbove = high > below && above > below;
    const height = Math.min(high, Math.max(LOWEST, isAbove ? above : below));
    const left = isAtEnd ? from.right - area.left - wide : from.left - area.left;
    style.maxHeight = `${height}px`;
    style.top = `${isAbove ? from.top - area.top - height - GAP : from.bottom - area.top + GAP}px`;
    style.left = `${Math.max(EDGE, Math.min(area.width - wide - EDGE, left))}px`;
  };
  // A key also opens it when somebody has scrolled away from the button.
  useLayoutEffect(() => {
    anchor.scrollIntoView({ block: "nearest" });
  }, [anchor]);
  // Its content can change while it is open, and with it the size.
  useLayoutEffect(place);

  const latest = useRef({ place, onClose });
  useLayoutEffect(() => {
    latest.current = { place, onClose };
  });
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || !root) return;
    const chosen = element.querySelector<HTMLElement>("[aria-selected='true']");
    const first = isTouchScreen() ? null : element.querySelector<HTMLElement>("[data-first]");
    if (chosen) element.scrollTop = chosen.offsetTop - element.clientHeight / 2;
    // The Tab key leaves a menu, so its entries are not among what it can reach.
    const entry = element.querySelector<HTMLElement>(`${FOCUSABLE},[role=menuitem]:not(:disabled)`);
    (first ?? chosen ?? entry ?? element).focus({ preventScroll: true });

    const closeOutside = (event: PointerEvent) => {
      const path = event.composedPath();
      if (!path.includes(element) && !path.includes(anchor)) latest.current.onClose();
    };
    const follow = (event: Event) => {
      if (event.target !== element) latest.current.place();
    };
    document.addEventListener("pointerdown", closeOutside, true);
    root.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      root.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [anchor, root]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      // A dialog around it stays open.
      event.stopPropagation();
      event.preventDefault();
      onClose();
      anchor.focus({ preventScroll: true });
    }
    if (event.key === "Tab") {
      const stops = event.currentTarget.querySelectorAll(FOCUSABLE);
      const last = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (stops.length > 0 && document.activeElement !== last) return;
      // The layer is the last thing in the editor. From the button, the browser goes on in order.
      if (event.shiftKey) event.preventDefault();
      onClose();
      anchor.focus({ preventScroll: true });
    }
  };

  if (!layer) return null;
  return createPortal(
    // React hands events on to the component that opened it, where a click has another meaning.
    <div className={cx("portal")} onClick={(event) => event.stopPropagation()}>
      <div className={cx("veil", isSheet && "on")} onClick={onClose} />
      <div ref={box} className={cx("pop", isSheet && "sheet")} tabIndex={-1} onKeyDown={onKeyDown}>
        {children}
      </div>
    </div>,
    layer,
  );
}
