import type { CSSProperties, ReactNode } from "react";

import { cx } from "./cx";
import { sizeStyle } from "./Icon";

// The flags are drawn on a field of 60 by 40, as they flew in the period.

const RED = "#c8313a";
const WHITE = "#f5f3ec";
const BLACK = "#17171a";

const field = (color: string, x: number, y: number, width: number, height: number) => (
  <rect x={x} y={y} width={width} height={height} fill={color} />
);

const FRENCH = (
  <>
    {field("#21468b", 0, 0, 20, 40)}
    {field(WHITE, 20, 0, 20, 40)}
    {field(RED, 40, 0, 20, 40)}
  </>
);

const BRITISH = (
  <>
    {field("#1f3470", 0, 0, 60, 40)}
    <path d="M0 0 60 40M60 0 0 40" stroke={WHITE} strokeWidth="8" />
    <path
      d="M-.75 1.12 29.25 21.12M60.75 38.88 30.75 18.88M.75 41.12 30.75 21.12M59.25-1.12 29.25 18.88"
      stroke={RED}
      strokeWidth="2.7"
    />
    <path d="M30 0v40M0 20h60" stroke={WHITE} strokeWidth="13" />
    <path d="M30 0v40M0 20h60" stroke={RED} strokeWidth="8" />
  </>
);

const WING =
  "M30 11C32 14 33 14 35 12L38 7 39 10 42 7V11L46 9 45 13H48L45 17 47 19 43 21 44 24 40 23V26L35 24 34 27 38 31 34 30 35 35 30 32Z";

const PRUSSIAN = (
  <>
    {field(WHITE, 0, 0, 60, 40)}
    <g fill={BLACK}>
      <path d={WING} />
      <path d={WING} transform="matrix(-1 0 0 1 60 0)" />
      <circle cx="30" cy="9.5" r="2.8" />
      <path d="M28.5 8 24 9.8 28.5 11z" />
    </g>
    <path d="M28 6.5 27.4 3.2 29 4.4 30 2.5 31 4.4 32.6 3.2 32 6.5z" fill="#d9a32f" />
  </>
);

const RUSSIAN = (
  <>
    {field(WHITE, 0, 0, 60, 14)}
    {field("#24499c", 0, 13.33, 60, 14)}
    {field(RED, 0, 26.66, 60, 13.34)}
  </>
);

const ITALIAN = (
  <>
    {field(RED, 0, 0, 60, 40)}
    <path d="M30 0 60 20 30 40 0 20z" fill={WHITE} />
    {field("#2f8a4a", 15, 10, 30, 20)}
  </>
);

const AUSTRIAN = (
  <>
    {field(BLACK, 0, 0, 60, 20)}
    {field("#f0bf2f", 0, 20, 60, 20)}
  </>
);

const GERMAN = (
  <>
    {field(BLACK, 0, 0, 60, 14)}
    {field(WHITE, 0, 13.33, 60, 14)}
    {field(RED, 0, 26.66, 60, 13.34)}
  </>
);

/** The alliances had no flag of their own, so each one shows two of its members side by side. */
const both = (left: ReactNode, right: ReactNode) => (
  <>
    <svg width="30" height="40" viewBox="15 0 30 40">
      {left}
    </svg>
    <svg x="30" width="30" height="40" viewBox="15 0 30 40">
      {right}
    </svg>
  </>
);

/** `coat`: the colors of the uniform, for the panel of the side. */
const SIDES: Readonly<Record<string, { flag: ReactNode; coat: readonly [string, string] }>> = {
  French: { flag: FRENCH, coat: ["#1d3158", "#2d4a80"] },
  British: { flag: BRITISH, coat: ["#5b211e", "#86332c"] },
  Prussian: { flag: PRUSSIAN, coat: ["#171f33", "#273556"] },
  Russian: { flag: RUSSIAN, coat: ["#17352b", "#25523f"] },
  Italian: { flag: ITALIAN, coat: ["#27512f", "#3b7447"] },
  Austrian: { flag: AUSTRIAN, coat: ["#54524a", "#77746a"] },
  Allied: { flag: both(BRITISH, FRENCH), coat: ["#47422a", "#6b643e"] },
  Central: { flag: both(GERMAN, AUSTRIAN), coat: ["#333c3a", "#50605b"] },
};

/** For a side that is not in the list, because a file may name any. */
const UNKNOWN_SIDE: (typeof SIDES)[string] = {
  flag: (
    <>
      {field("#4a555c", 0, 0, 60, 40)}
      <path d="M0 40 60 0" stroke="#6b777e" strokeWidth="5" />
    </>
  ),
  coat: ["#2c353b", "#414d55"],
};

const lookOf = (side: string) =>
  Object.hasOwn(SIDES, side) ? (SIDES[side] ?? UNKNOWN_SIDE) : UNKNOWN_SIDE;

/** The style for the panel of a side, `coat`. */
export function coatStyle(side: string): CSSProperties {
  const [from, to] = lookOf(side).coat;
  return { "--hcb-c0": from, "--hcb-c1": to } as CSSProperties;
}

/** The flag of a side, by its name in the file. `size` is the height of the space it sits in. */
export function Flag({ side, size = 18 }: { side: string; size?: number }) {
  const width = Math.round(size * (size > 30 ? 1.2 : 1.4));
  return (
    <svg
      className={cx("cock")}
      viewBox="0 0 60 40"
      preserveAspectRatio="none"
      style={sizeStyle(width, Math.round((width * 2) / 3))}
      aria-hidden="true"
      focusable="false"
    >
      {lookOf(side).flag}
    </svg>
  );
}
