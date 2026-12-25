/** One edit that a person can make, with what has to come out of it. */
import { ROUND_FIELDS, SERVER_FIELDS, type FieldInfo } from "../../../src/core/fields";
import { sharedFileOf } from "../../../src/core/read";
import { coverSecrets } from "../../../src/core/secrets";
import type {
  Config,
  Doc,
  EditResult,
  Field,
  Place,
  Round,
  RoundField,
  SharedChoice,
  Value,
} from "../../../src/core/types";
import { nounOf, say } from "../../../src/core/words";
import { partsOf, type Difference } from "../text";

/** Whether nobody had to be asked, or what the person chose for a shared file. */
export type How = "alone" | SharedChoice;

/** A config before and after an edit. */
export interface Done {
  readonly before: Config;
  readonly after: Config;
  readonly how: How;
  /** The lines that are different, without those that follow every edit, such as `# Round 2: ...`. */
  readonly difference: Difference;
  readonly label: string;
  /** The ids of the rounds that the editor lights up. */
  readonly touched: readonly string[];
}

export interface Attempt {
  /** What is edited, by a name that never holds a value: `friendly_fire`, `move`. */
  readonly control: string;
  /** The id of the round, or null for the whole server. */
  readonly round: string | null;
  readonly run: (doc: Doc, shared?: SharedChoice) => EditResult;
  readonly expects: "done" | "same" | "refused" | "done or same" | "done or refused";
  /** The shared file that the person has to be asked about, if there is one. */
  readonly asks?: string | null;
  /** Settings whose lines may come, go or change. */
  readonly settings: readonly string[];
  /** Controls that may say something else afterwards. */
  readonly fields: readonly Field[];
  /** The name of the undo step. It gets `in round 2 only` and `round 2`. */
  readonly label?: (where: string, who: string) => string;
  /** How the change summary tells it, without the shared files and without a period. */
  readonly says?: (done: Done) => string;
  /** The names of the checks that fail. Reports print them, so they hold no value either. */
  readonly check?: (done: Done) => readonly string[];
  /** Goes back by hand to the same bytes. Missing where that isn't possible. */
  readonly back?: (doc: Doc, shared?: SharedChoice) => EditResult;
  /** It moves, adds or removes whole rounds. */
  readonly isAboutRounds?: boolean;
}

export type Checks = readonly (readonly [name: string, isRight: boolean])[];

export function failing(checks: Checks): readonly string[] {
  return checks.filter(([, isRight]) => !isRight).map(([name]) => name);
}

// ── Values ──

const INFO = new Map<Field, FieldInfo>([...ROUND_FIELDS, ...SERVER_FIELDS].map((f) => [f.id, f]));

export function settingsOf(fields: readonly Field[]): readonly string[] {
  return fields.flatMap((field) => INFO.get(field)!.settings);
}

export function roundOf(config: Config, id: string | null): Round {
  return config.rounds.find((round) => round.id === id)!;
}

/** What a round says, or the part for the whole server without one. */
export function valueIn(config: Config, round: string | null, field: Field): Value<unknown> {
  const values: object = round === null ? config.server : roundOf(config, round).values;
  return (values as Readonly<Record<Field, Value<unknown>>>)[field];
}

const contents = new WeakMap<Value<unknown>, string>();

/** What a value says, for comparing. Where its lines stand doesn't count. */
export function contentOf(value: Value<unknown>, hasFile = true): string {
  let content = contents.get(value);
  if (content === undefined) {
    content = JSON.stringify(value, (key, part) =>
      key === "place" || key === "places" ? undefined : part,
    );
    contents.set(value, content);
  }
  return hasFile ? content : content.replaceAll(/"shared":(?:null|"[^"]*"),?/g, "");
}

export function isLocked({ state }: Value<unknown>): boolean {
  return state === "unknown" || state === "unclear";
}

/** A setting without a line. A shared file that isn't there may still have one. */
export function hasNoLine(config: Config, round: string, field: RoundField): boolean {
  const { imports, values } = roundOf(config, round);
  const isMissing = imports.some((path) => sharedFileOf(config.doc.files, path) === undefined);
  return values[field].state === (isMissing ? "unknown" : "unset");
}

export function sharedIn(value: Value<unknown>): string | null {
  return value.state === "set" ? value.shared : null;
}

/** The first of some lines that isn't in the main file. */
export function sharedPlace(config: Config, places: readonly (Place | null)[]): string | null {
  return places.find((place) => place && place.file !== config.doc.files.entry)?.file ?? null;
}

export function wordsFor(config: Config, field: Field, value: unknown): string {
  return say(field as RoundField, value as never, config);
}

/** `Friendly fire turned on`, `Respawn changed from not set to every 10 seconds`. */
export function changeOf({ before, after }: Done, round: string | null, field: Field): string {
  const [from, to] = [before, after].map((config) => {
    const value = valueIn(config, round, field);
    if (value.state === "set") return wordsFor(config, field, value.value);
    return value.state === "unknown" ? "unknown" : "not set";
  });
  const noun = nounOf(field);
  const isTurned = (from === "off" && to === "on") || (from === "on" && to === "off");
  const text = isTurned ? `${noun} turned ${to}` : `${noun} changed from ${from} to ${to}`;
  const covered = [before, after].reduce((text, { doc }) => coverSecrets(text, doc.files), text);
  return covered.charAt(0).toUpperCase() + covered.slice(1);
}

// ── Lines ──

/** Only the value on one line is another one. The blanks and the line ending are the same. */
export function isReplaced({ gone, fresh }: Difference, valueFor: (old: string) => string) {
  const [old] = gone;
  const [now] = fresh;
  if (gone.length !== 1 || fresh.length !== 1 || !old || !now) return false;
  const { lead, key, gap, value, rest } = partsOf(old.text);
  const text = lead + key + (gap || " ") + valueFor(value) + rest;
  return now.text === text && now.ending === old.ending && now.at === old.at;
}

/** These lines are new, in this order, and no other line is different. */
export function isAdded({ gone, fresh }: Difference, lines: readonly string[]): boolean {
  const texts = fresh.map(({ text }) => text.trimStart());
  return gone.length === 0 && texts.join("\n") === lines.join("\n");
}
