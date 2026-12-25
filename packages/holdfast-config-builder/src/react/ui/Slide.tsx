import { Component, type ReactNode, type RefObject } from "react";

import { prefersLessMotion } from "./keys";

interface SlideProps {
  /** The element with the entries. Each one has its id in `data-flip`. */
  within: RefObject<HTMLElement | null>;
  /** The ids in their order. Entries slide to their new place when this changes. */
  order: string;
  /** What the entries belong to. When this changes, they are other entries and nothing slides. */
  of?: unknown;
  children: ReactNode;
}

type Places = ReadonlyMap<string, DOMRect>;

const EASING = "cubic-bezier(.2,.7,.2,1)";

/**
 * Shows where the entries of a list went when they were moved, swapped or taken out. A new entry
 * comes in from above when it has `data-flip-in`. This is a class because only a class can measure
 * the page right before React changes it.
 */
export class Slide extends Component<SlideProps> {
  override getSnapshotBeforeUpdate(before: SlideProps): Places | null {
    if (before.order === this.props.order || before.of !== this.props.of) return null;
    if (prefersLessMotion()) return null;
    return new Map(this.entries().map((entry) => [idOf(entry), entry.getBoundingClientRect()]));
  }

  override componentDidUpdate(_props: SlideProps, _state: unknown, places: Places | null) {
    if (!places) return;
    const entries = this.entries();
    // One that was dragged starts where the pointer left it. From here on its place in the list counts.
    for (const entry of entries) entry.style.transform = "";
    for (const entry of entries) {
      const from = places.get(idOf(entry));
      const to = entry.getBoundingClientRect();
      if (to.width === 0) continue;
      if (from) {
        const x = from.left - to.left;
        const y = from.top - to.top;
        if (Math.abs(x) + Math.abs(y) <= 1) continue;
        entry.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], {
          duration: 300,
          easing: EASING,
        });
      } else if (entry.dataset["flipIn"] !== undefined) {
        entry.animate(
          [
            { opacity: 0, transform: "translateY(-14px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 280, easing: EASING },
        );
      }
    }
  }

  override render() {
    return this.props.children;
  }

  private entries(): HTMLElement[] {
    return [...(this.props.within.current?.querySelectorAll<HTMLElement>("[data-flip]") ?? [])];
  }
}

const idOf = (entry: HTMLElement) => entry.dataset["flip"] ?? "";
