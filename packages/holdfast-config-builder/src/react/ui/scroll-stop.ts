import { useEffect, useState, type HTMLAttributes, type RefObject } from "react";

import { FOCUSABLE } from "./Popover";

type Attributes = HTMLAttributes<HTMLElement>;

/**
 * The keys only scroll what has the focus in it. A box that has to scroll is a stop for the Tab key
 * itself while nothing in it is one. Safari doesn't see to that, and other browsers give it no name.
 */
export function useScrollStop(
  box: RefObject<HTMLElement | null>,
  name: Pick<Attributes, "aria-label" | "aria-labelledby">,
): Attributes {
  const [isStop, setIsStop] = useState(false);
  // It starts again each time that the box is drawn, because there can be something else in it then.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const isTooLong = element.scrollHeight > element.clientHeight;
      setIsStop(isTooLong && element.querySelector(FOCUSABLE) === null);
    });
    observer.observe(element);
    return () => observer.disconnect();
  });
  // With -1 it doesn't lose the focus when it no longer has to scroll.
  return isStop ? { ...name, role: "region", tabIndex: 0 } : { tabIndex: -1 };
}
