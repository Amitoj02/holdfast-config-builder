import { useEffect, useRef, type RefObject } from "react";

import { FOCUSABLE, prefersLessMotion } from "../ui";
import type { Snapshot } from "./snapshot";

/** What is selected in the list, unless something covers the list. */
const SELECTED = "[aria-current]:not([inert] *)";

/** How long the light around a control stays, in milliseconds. */
const LIGHT_TIME = 2_200;

/**
 * Takes the focus when what had it is gone or covered, such as a row that was removed. The keys of
 * the editor only work while the focus is inside, and Ctrl+Z is most wanted right after that. When
 * it is gone, the next Tab goes on at the selected round and not at the top of the editor.
 */
export function useKeepFocus(root: RefObject<HTMLElement | null>): void {
  const isInside = useRef(false);
  useEffect(() => {
    const look = ({ target }: Event) => {
      isInside.current = root.current?.contains(target as Node) ?? false;
    };
    document.addEventListener("focusin", look);
    document.addEventListener("pointerdown", look, true);
    return () => {
      document.removeEventListener("focusin", look);
      document.removeEventListener("pointerdown", look, true);
    };
  }, [root]);
  useEffect(() => {
    const active = document.activeElement;
    if (!isInside.current || !isLost(active)) return;
    const isGone = active === null || active === document.body;
    const selected = isGone && root.current?.querySelector<HTMLElement>(SELECTED);
    (selected || root.current)?.focus({ preventScroll: true });
  });
}

/** The browser only drops the focus of a button that is disabled or covered a moment later. */
const isLost = (active: Element | null) =>
  active === null || active === document.body || active.matches(":disabled, [inert] *");

/** Scrolls to the control that "Show me" leads to, moves the focus there and lights it up. */
export function useJump(pane: RefObject<HTMLElement | null>, jump: Snapshot["jump"]): void {
  useEffect(() => {
    if (!jump) return;
    const row = pane.current?.querySelector<HTMLElement>(`[data-field="${jump.target}"]`);
    if (!row) return;
    row.scrollIntoView({ block: "center", behavior: prefersLessMotion() ? "auto" : "smooth" });
    const control =
      row.querySelector<HTMLElement>("input:not(:disabled):not([type=checkbox])") ??
      row.querySelector<HTMLElement>(FOCUSABLE);
    // A row that can't be edited has nothing to focus, so the row itself takes it.
    if (!control) row.tabIndex = -1;
    (control ?? row).focus({ preventScroll: true });
    if (jump.isQuiet) return;
    row.classList.add("hcb-here");
    const timer = setTimeout(() => row.classList.remove("hcb-here"), LIGHT_TIME);
    return () => {
      clearTimeout(timer);
      row.classList.remove("hcb-here");
    };
  }, [pane, jump]);
}
