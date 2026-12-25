/** What all edits of single settings have in common. */
import { ROUND_FIELDS, SERVER_FIELDS } from "../fields";
import { readConfig } from "../read";
import { coverOf } from "../secrets";
import type { Config, Doc, EditResult, Field, Place, Round, SharedChoice, Value } from "../types";
import { choiceOf } from "../values";
import { nounOf, sayCovered } from "../words";
import { changeLines, newLines, resultOf, sharedOr, spelledLike, type LineChange } from "./text";

export const SAME: EditResult = { kind: "same" };
export const refused = (why: string): EditResult => ({ kind: "refused", why });

/** The lines that an edit changes. It is asked again when a round gets its own copy of a shared file. */
type Work = (config: Config) => readonly LineChange[];

export function changeRound(
  doc: Doc,
  id: string,
  shared: SharedChoice | undefined,
  work: (round: Round, config: Config) => readonly LineChange[],
  label: (where: string, who: string) => string,
): EditResult {
  return change(doc, id, shared, (config) => work(roundOf(config, id), config), label);
}

export function change(
  doc: Doc,
  round: string | null,
  shared: SharedChoice | undefined,
  work: Work,
  label: (where: string, who: string) => string,
): EditResult {
  const files = work(readConfig(doc)).map(fileOf);
  return sharedOr(doc, round, files, shared, (doc, where, who) => {
    const next = changeLines(doc, work(readConfig(doc)));
    return resultOf(doc, next, label(where, who), round === null ? [] : [round]);
  });
}

function fileOf(change: LineChange): string {
  return change.kind === "insert" ? change.file : change.at.file;
}

export function roundOf(config: Config, id: string): Round {
  const round = config.rounds.find((round) => round.id === id);
  if (round === undefined) throw new Error("This config doesn't have that round.");
  return round;
}

export const KIND_OF = new Map(
  [...ROUND_FIELDS, ...SERVER_FIELDS].map(({ id, kind }) => [id, kind]),
);

/** Puts a value on the line that has the setting, or on a new line. */
export function setValue(
  config: Config,
  round: Round | null,
  field: Field,
  current: Value<unknown>,
  next: string | number | boolean,
): readonly LineChange[] {
  const text = String(next);
  if (current.state !== "set") return [newLines(config, round, field, [`${field} ${text}`])];
  const [at] = current.places;
  if (at === undefined || current.value === next) return [];
  return [{ kind: "value", at, value: inMannerOf(current, field, text) }];
}

/** A name or a switch, spelled in the manner of the one that it replaces. */
function inMannerOf(
  { value, raw }: Extract<Value<unknown>, { state: "set" }>,
  field: Field,
  text: string,
): string {
  const kind = KIND_OF.get(field);
  // Only a known name in another spelling shows how the file writes its names.
  if ((kind !== "choice" && kind !== "switch") || raw === String(value)) return text;
  const respelled = spelledLike(raw, text);
  // A name that nobody knows would be another one in other letters.
  return kind === "switch" || choiceOf(field, respelled) === text ? respelled : text;
}

/** What people type, as the file can hold it. */
export function trimmed<T>(value: T): T | string {
  if (typeof value !== "string") return value;
  // Without a pattern for the end, which would be slow for a long row of blanks inside.
  let end = value.length;
  while (/[ \t]/.test(value.charAt(end - 1))) end--;
  return value.slice(0, end).replace(/^[ \t]+/, "");
}

export function whyNot(value: string | number | boolean): string | null {
  if (typeof value === "number" && !Number.isSafeInteger(value)) return "Type a whole number.";
  if (typeof value === "string" && /[\r\n]/.test(value)) return "This has to fit on one line.";
  return null;
}

/** What is done, for the undo button: `turn on friendly fire`, `set round time to 25 minutes`. */
export function doing(config: Config, field: Field, value: unknown): string {
  // People may type a password into the name of the server, or use one as the name of a map.
  const words = sayCovered(field, value, config, coverOf(config));
  return KIND_OF.get(field) === "switch" && /^(?:on|off)$/.test(words)
    ? `turn ${words} ${nounOf(field)}`
    : `set ${nounOf(field)} to ${words}`;
}

export function removeLines(places: readonly Place[]): readonly LineChange[] {
  return places.map((at) => ({ kind: "remove", at }));
}
