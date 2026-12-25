/** Where the rows of the list are, and which one has the focus. */
import { flushSync } from "react-dom";

import { cx, prefersLessMotion } from "../ui";

/** How much stays free around a row that is scrolled to, in pixels. */
const SPACE = 6;
/** Sliding over more than this takes longer than anybody wants to watch. */
const FAR = 900;

const find = (within: Element, name: string) =>
  within.querySelector<HTMLElement>(`.${cx(name)}`) ?? undefined;

/** What the list scrolls in. */
export function scrollerOf(row: HTMLElement): HTMLElement {
  return row.closest<HTMLElement>(`.${cx("scroll")}`)!;
}

/** The height of what stays at the top. With little room it is only the scale, and the rest scrolls. */
export function pinnedHeight(scroller: HTMLElement): number {
  return find(scroller, "top")?.offsetHeight || (find(scroller, "scale")?.offsetHeight ?? 0);
}

/** The height of what lies over the end of the list: "Add map", or a message in front of it. */
function coveredHeight(scroller: HTMLElement): number {
  const button = find(scroller, "addw")?.offsetHeight ?? 0;
  const editor = scroller.closest(".hcb")!;
  const message = find(editor, "toast");
  if (!message) return button;
  const { left, top } = editor.getBoundingClientRect();
  const list = scroller.getBoundingClientRect();
  // The place in the page would be wrong here while the message comes in.
  const isBeside = message.offsetLeft - message.offsetWidth / 2 >= list.right - left;
  return isBeside ? button : Math.max(button, list.bottom - top - message.offsetTop);
}

/** Scrolls no more than it takes to see the whole row, and those up to `last` if there is room. */
export function reveal(row: HTMLElement, last = row): void {
  const scroller = scrollerOf(row);
  // The place in the page would be wrong here while the row slides.
  const list = row.parentElement!.offsetTop;
  const top = list + row.offsetTop;
  const bottom = list + last.offsetTop + last.offsetHeight;
  const start = scroller.scrollTop + pinnedHeight(scroller) + SPACE;
  const end = scroller.scrollTop + scroller.clientHeight - coveredHeight(scroller) - SPACE;
  const by = top < start ? top - start : Math.max(0, Math.min(top - start, bottom - end));
  if (by === 0) return;
  const isInstant = prefersLessMotion() || Math.abs(by) > FAR;
  scroller.scrollBy({ top: by, behavior: isInstant ? "auto" : "smooth" });
}

export function focusRow(row: HTMLElement, options?: FocusOptions): void {
  find(row, "hit")?.focus({ preventScroll: true, ...options });
}

/** Moves a row. The browser takes the focus from a row that is put somewhere else, so it comes back. */
export function moveWithFocus(row: HTMLElement, move: () => void): void {
  const active = document.activeElement;
  flushSync(move);
  if (active instanceof HTMLElement && row.contains(active) && !active.matches(":disabled")) {
    active.focus({ preventScroll: true });
  } else {
    focusRow(row);
  }
  reveal(row);
}

/** Removes a row and goes on with the one that takes its place. */
export function removeWithFocus(row: HTMLElement, remove: () => void): void {
  const next = row.nextElementSibling ?? row.previousElementSibling;
  flushSync(remove);
  if (!row.isConnected && next instanceof HTMLElement) focusRow(next);
}
