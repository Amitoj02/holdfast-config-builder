import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { cx } from "./cx";

/** How long the pointer has to rest on something, in milliseconds. */
const DELAY = 500;
const EDGE = 6;

/**
 * Shows the text of `data-tip` next to whatever has it, for the pointer and for the keyboard.
 * There is one for the whole editor, in its layer. A touch screen shows none, so a tip never says
 * anything that can't be found another way.
 */
export function Tooltip() {
  const box = useRef<HTMLDivElement>(null);
  const spot = useRef<HTMLSpanElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const id = useId();
  const text = target?.dataset["tip"];

  useEffect(() => {
    const root = spot.current?.closest<HTMLElement>(".hcb");
    if (!root) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const find = (event: Event) =>
      event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tip]") : null;
    const hide = () => {
      clearTimeout(timer);
      setTarget(null);
    };
    const point = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const next = find(event);
      clearTimeout(timer);
      setTarget((shown) => (shown === next ? shown : null));
      if (next) timer = setTimeout(() => setTarget(next), DELAY);
    };
    const focus = (event: FocusEvent) => {
      const next = find(event);
      if (next?.matches(":focus-visible")) setTarget(next);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter" || event.key === " ") hide();
    };
    root.addEventListener("pointerover", point);
    root.addEventListener("pointerleave", hide);
    root.addEventListener("focusin", focus);
    root.addEventListener("focusout", hide);
    root.addEventListener("pointerdown", hide, true);
    root.addEventListener("keydown", key, true);
    root.addEventListener("scroll", hide, true);
    return () => {
      clearTimeout(timer);
      root.removeEventListener("pointerover", point);
      root.removeEventListener("pointerleave", hide);
      root.removeEventListener("focusin", focus);
      root.removeEventListener("focusout", hide);
      root.removeEventListener("pointerdown", hide, true);
      root.removeEventListener("keydown", key, true);
      root.removeEventListener("scroll", hide, true);
    };
  }, []);

  useLayoutEffect(() => {
    const root = target?.closest(".hcb");
    if (!target || !root || !box.current) return;
    const area = root.getBoundingClientRect();
    const from = target.getBoundingClientRect();
    const { offsetWidth, offsetHeight, style } = box.current;
    const below = from.bottom - area.top + EDGE;
    const isAbove = below + offsetHeight + EDGE > area.height;
    const left = from.left - area.left + (from.width - offsetWidth) / 2;
    style.top = `${isAbove ? from.top - area.top - offsetHeight - EDGE : below}px`;
    style.left = `${Math.max(EDGE, Math.min(area.width - offsetWidth - EDGE, left))}px`;
    // Screen readers only need it when it says more than the name of the button.
    if (target.hasAttribute("aria-describedby")) return;
    if (text === (target.ariaLabel ?? target.textContent.trim())) return;
    target.setAttribute("aria-describedby", id);
    return () => target.removeAttribute("aria-describedby");
  }, [target, text, id]);

  return (
    <span ref={spot}>
      {target?.isConnected && text && (
        <div ref={box} id={id} role="tooltip" className={cx("tooltip")}>
          {text}
        </div>
      )}
    </span>
  );
}
