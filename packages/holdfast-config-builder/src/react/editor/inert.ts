import { version } from "react";

/** React 18 only writes `inert` when it is text, and later versions only when it is `true`. */
const ON = (version.startsWith("18.") ? "" : true) as boolean;

/** Takes a part out of reach of the pointer, the keys and screen readers while it is covered. */
export function inert(isCovered: boolean): { inert?: boolean } {
  return isCovered ? { inert: ON } : {};
}
