import { useEffect, useRef } from "react";

import type { Slot } from "../props";

/** A part that the page around the editor fills, with React or by itself. It keeps the page's look. */
export function PageSlot({ content }: { content: Slot }) {
  const ref = useRef<HTMLDivElement>(null);
  const fill = typeof content === "function" ? content : null;
  useEffect(() => {
    const element = ref.current;
    if (!fill || !element) return;
    const cleanUp = fill(element);
    return () => {
      cleanUp?.();
      element.replaceChildren();
    };
  }, [fill]);
  if (content === undefined || content === null || content === false) return null;
  // React must not own what a function has put there.
  return (
    <div className="hcb-slot" ref={ref} key={fill ? "page" : "react"}>
      {typeof content === "function" ? null : content}
    </div>
  );
}
