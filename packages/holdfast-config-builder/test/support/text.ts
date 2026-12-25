/** Lines and values, read without the core, so that a mistake there can't hide itself. */
import { matchLines } from "../../src/core/diff";

export interface Written {
  readonly text: string;
  readonly ending: string;
}

/** A line with its place, counted from 0. */
export interface WrittenAt extends Written {
  readonly at: number;
}

export interface Difference {
  readonly gone: readonly WrittenAt[];
  readonly fresh: readonly WrittenAt[];
}

export function splitLines(text: string): readonly Written[] {
  const lines: Written[] = [];
  let start = 0;
  for (let at = 0; at < text.length; at++) {
    if (text[at] !== "\r" && text[at] !== "\n") continue;
    const end = text[at] === "\r" && text[at + 1] === "\n" ? at + 2 : at + 1;
    lines.push({ text: text.slice(start, at), ending: text.slice(at, end) });
    start = end;
    at = end - 1;
  }
  if (start < text.length) lines.push({ text: text.slice(start), ending: "" });
  return lines;
}

/** The parts of a line that sets something. Together they are the line again. */
export interface Parts {
  readonly lead: string;
  readonly key: string;
  readonly gap: string;
  readonly value: string;
  readonly rest: string;
}

export function partsOf(text: string): Parts {
  const [, lead = "", key = "", gap = "", value = "", rest = ""] =
    /^([ \t]*)([^ \t]*)([ \t]*)(.*?)([ \t]*)$/s.exec(text) ?? [];
  return { lead, key, gap, value, rest };
}

/** The setting of a line in small letters, also of one that is switched off. */
export function settingIn(text: string): string {
  return partsOf(text.replace(/^[ \t]*(?:#|\/\/)[#/ \t]*/, "")).key.toLowerCase();
}

/** A byte order mark belongs to the file and not to its first line. */
export function withoutMark(text: string): string {
  return text.startsWith("\uFEFF") ? text.slice(1) : text;
}

/**
 * The lines that only one of two texts has. All others are the same in both, with their endings and
 * in the same order. A last line that got or lost its ending doesn't count, if lines came or went
 * behind it.
 */
export function differenceOf(before: string, after: string): Difference {
  if (before === after) return { gone: [], fresh: [] };
  const [old, now] = [before, after].map((text) => splitLines(withoutMark(text))) as [
    readonly Written[],
    readonly Written[],
  ];
  const whole = (lines: readonly Written[]) => lines.map(({ text, ending }) => text + ending);
  const [oldLines, nowLines] = [whole(old), whole(now)];

  const matches = matchLines(oldLines, nowLines);
  const found = new Set<number>();
  let last = -1;
  for (const [at, match] of matches.entries()) {
    if (match === null) continue;
    if (match <= last || oldLines[match] !== nowLines[at]) throw new Error("A line is not found.");
    found.add(match);
    last = match;
  }
  let gone = old.map((line, at) => ({ ...line, at })).filter(({ at }) => !found.has(at));
  let fresh = now.map((line, at) => ({ ...line, at })).filter(({ at }) => matches[at] === null);

  const isEnd = (one: Written, other: Written) =>
    one.text === other.text && (one.ending === "") !== (other.ending === "");
  const end = gone.find((line) => fresh.some((other) => isEnd(line, other)));
  const other = end && fresh.find((line) => isEnd(line, end));
  const isBehind = ({ at }: Written & { at: number }, lines: readonly { at: number }[]) =>
    lines.some((line) => line.at > at);
  if (end && other && (isBehind(end, gone) || isBehind(other, fresh))) {
    gone = gone.filter((line) => line !== end);
    fresh = fresh.filter((line) => line !== other);
  }
  return { gone, fresh };
}

/** Text in the letter case of what it replaces. */
export function inManner(old: string, next: string): string {
  const letters = old.replace(/[^A-Za-z]/g, "");
  if (letters === "") return next;
  if (!/[A-Z]/.test(letters)) return next.toLowerCase();
  if (letters.length > 1 && !/[a-z]/.test(letters)) return next.toUpperCase();
  return /^[A-Z][a-z]+$/.test(letters) ? next[0]!.toUpperCase() + next.slice(1) : next;
}
