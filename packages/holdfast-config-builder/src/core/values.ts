/** What the lines of a round, or of the part for the whole server, say for every control. */
import { knownAs, SHIPS_PRESET, type NameKind } from "./data/game";
import { playableIn, PLAYER_RANGES, ROUND_FIELDS, SERVER_FIELDS, type FieldInfo } from "./fields";
import { placeOf, withoutRepeats } from "./lines";
import { secretStateOf } from "./secrets";
import type {
  ClassLimit,
  Field,
  PlacedLine,
  PlayerRange,
  PlayerRanges,
  RoundValues,
  SecretState,
  ServerValues,
  ShipLine,
  Value,
  ValuesOf,
} from "./types";

export interface Part {
  /** The name of the main file. */
  readonly entry: string;
  /** With shared files put in their place. */
  readonly lines: Lines;
  /** Shared files that it imports and that aren't there. */
  readonly missing: readonly string[];
}

type Lines = readonly PlacedLine[];

/** A part with its lines by the name of their setting. A `#` stands before the name of one that is off. */
interface Source extends Part {
  readonly byName: ReadonlyMap<string, Lines>;
}

export function roundValues(part: Part): ValuesOf<RoundValues> {
  return readFields(ROUND_FIELDS, part) as ValuesOf<RoundValues>;
}

export function serverValues(part: Part): ValuesOf<ServerValues> {
  return readFields(SERVER_FIELDS, part) as ValuesOf<ServerValues>;
}

function readFields(fields: readonly FieldInfo[], part: Part): Record<string, Value<unknown>> {
  const byName = new Map<string, PlacedLine[]>();
  for (const line of part.lines) {
    const { kind, key, isOff } = line.content;
    if (kind !== "setting" && !isOff) continue;
    const name = (isOff ? "#" : "") + key.toLowerCase();
    const same = byName.get(name);
    if (same) same.push(line);
    else byName.set(name, [line]);
  }
  const source = { ...part, byName };
  return Object.fromEntries(fields.map((info) => [info.id, readField(source, info)]));
}

function readField(source: Source, { id, kind }: FieldInfo): Value<unknown> {
  const lines = linesWith(source, id);
  switch (kind) {
    case "number":
      return readOne(source, lines, wholeNumber);
    case "switch":
      return readOne(source, lines, trueOrFalse);
    case "choice":
      return readOne(source, lines, (value) => choiceOf(id, value));
    case "text":
      return readOne(source, lines, (value) => value);
    case "secret":
      return readSecret(source, id);
    case "population":
      return readPopulation(source);
    case "ships":
      return readShips(source);
    case "limits":
      return readLimits(source);
  }
}

function linesWith(source: Source, name: string): Lines {
  return source.byName.get(name) ?? [];
}

/** The lines of a list. One in a file that is read twice is still one line that people can change. */
function entriesWith(source: Source, name: string): Lines {
  return withoutRepeats(linesWith(source, name));
}

// ── The states of a value ──

/** With more than one line, `raw` has all of them, and one from a shared file makes the value shared. */
function set<T>({ entry }: Source, value: T, lines: Lines): Value<T> {
  return {
    state: "set",
    value,
    raw: lines.map(({ content }) => content.value).join("\n"),
    places: lines.map(placeOf),
    shared: lines.find(({ file }) => file !== entry)?.file ?? null,
  };
}

function unset({ missing }: Source): Value<never> {
  return missing.length > 0 ? { state: "unknown", missing } : { state: "unset" };
}

function unclear(reason: "twice" | "tail" | "unreadable", lines: Lines): Value<never> {
  return {
    state: "unclear",
    reason,
    raws: lines.map(({ content }) => content.text.slice(content.valueAt).trimEnd()),
    places: lines.map(placeOf),
  };
}

/** A setting that takes one value. `read` gives undefined for a value that nobody can read. */
function readOne<T>(
  source: Source,
  lines: Lines,
  read: (value: string) => T | undefined,
): Value<T> {
  const [line] = lines;
  if (line === undefined) return unset(source);
  if (lines.length > 1) return unclear("twice", lines);
  if (line.content.tail !== "") return unclear("tail", lines);
  const value = read(line.content.value);
  return value === undefined ? unclear("unreadable", lines) : set(source, value, lines);
}

/** A setting that has a line for each entry of a list. */
function readList<T>(
  source: Source,
  lines: Lines,
  read: (line: PlacedLine) => T | undefined,
): Value<readonly T[]> {
  if (lines.length === 0) return unset(source);
  const tails = lines.filter(({ content }) => content.tail !== "");
  if (tails.length > 0) return unclear("tail", tails);
  const entries = lines.map((line) => read(line));
  const unread = lines.filter((_, index) => entries[index] === undefined);
  if (unread.length > 0) return unclear("unreadable", unread);
  return set(
    source,
    entries.filter((entry) => entry !== undefined),
    lines,
  );
}

// ── Values ──

const BROADCAST_MODES = ["Standard", "Competitive"];
/** The settings that take the name of something in the game. */
export const NAME_KINDS: Partial<Record<Field, NameKind>> = {
  map_name: "map",
  game_mode: "mode",
  faction_attacking: "side",
  faction_defending: "side",
  server_region: "region",
};

function wholeNumber(value: string): number | undefined {
  const number = /^-?\d+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(number) ? number : undefined;
}

function trueOrFalse(value: string): boolean | undefined {
  const word = value.toLowerCase();
  return word === "true" || word === "false" ? word === "true" : undefined;
}

/** The value of a setting that is a name, or undefined without one. */
export function choiceOf(field: Field, value: string): string | undefined {
  if (value === "") return undefined;
  const kind = NAME_KINDS[field];
  if (kind) return spelled(kind, value);
  return BROADCAST_MODES.find((mode) => mode.toLowerCase() === value.toLowerCase()) ?? value;
}

/** The registry's spelling of a name, or the name as it is when the registry doesn't have it. */
function spelled(kind: NameKind, name: string): string {
  return knownAs(kind, name)?.id ?? name;
}

function readSecret(source: Source, name: string): Value<SecretState> {
  const lines = linesWith(source, name);
  const off = linesWith(source, `#${name}`);
  const value: Value<SecretState> =
    lines.length === 0 && off.length > 0 && source.missing.length === 0
      ? set(source, "off", off)
      : readOne(source, lines, () => secretStateOf(lines[0]!.content) ?? undefined);

  if (value.state === "set") return { ...value, raw: "" };
  if (value.state === "unclear") return { ...value, raws: value.raws.map(() => "") };
  return value;
}

function readPopulation(source: Source): Value<PlayerRanges> {
  const ranges: Partial<Record<PlayerRange, boolean>> = {};
  const lines: PlacedLine[] = [];
  for (const range of PLAYER_RANGES) {
    const found = linesWith(source, playableIn(range));
    const value = readOne(source, found, trueOrFalse);
    if (value.state === "unclear") return value;
    if (value.state !== "set") continue;
    ranges[range] = value.value;
    lines.push(...found);
  }
  return lines.length > 0 ? set(source, ranges, lines) : unset(source);
}

function readShips(source: Source): Value<readonly ShipLine[]> {
  const presets = linesWith(source, "ships_preset");
  // Nobody has documented which ships any other preset brings.
  const preset = readOne(
    source,
    presets,
    (value) => wholeNumber(value) === SHIPS_PRESET || undefined,
  );
  if (preset.state === "unclear") return preset;

  const lines = entriesWith(source, "ships_spawn");
  const ships = readList(source, lines, readShip);
  if (ships.state === "unclear" || presets.length === 0) return ships;
  return set(source, ships.state === "set" ? ships.value : [], [...presets, ...lines]);
}

function readShip(line: PlacedLine): ShipLine | undefined {
  const [ship = "", amount = "", side = "", paint, ...more] = line.content.value.split(/[ \t]+/);
  const count = wholeNumber(amount);
  const color = paint === undefined ? null : wholeNumber(paint);
  const isUsual = side !== "" && more.length === 0;
  if (!isUsual || count === undefined || color === undefined) return undefined;
  const names = { ship: spelled("ship", ship), side: spelled("side", side) };
  return { ...names, count, color, place: placeOf(line) };
}

function readLimits(source: Source): Value<readonly ClassLimit[]> {
  const users = usersOf(source.lines);
  return readList(source, entriesWith(source, "spawn_override"), (line) => {
    const [point = "", type = "", amount = "", ...more] = line.content.value.split(/[ \t]+/);
    const count = wholeNumber(amount);
    if (count === undefined || more.length > 0) return undefined;
    const usedBy = users.get(point) ?? null;
    return { point, class: spelled("class", type), count, usedBy, place: placeOf(line) };
  });
}

/** Who uses which spawn point, as far as the comments right above its limits say it. */
function usersOf(lines: Lines): ReadonlyMap<string, ClassLimit["usedBy"]> {
  const users = new Map<string, ClassLimit["usedBy"]>();
  let comments = "";
  for (const { content } of lines) {
    if (content.kind === "comment") {
      comments += `${content.text}\n`;
      continue;
    }
    if (comments !== "" && content.key.toLowerCase() === "spawn_override") {
      const [point = ""] = content.value.split(/[ \t]+/);
      const user = userIn(comments, point);
      const isDisputed = users.has(point) && users.get(point) !== user;
      if (user) users.set(point, isDisputed ? null : user);
    }
    comments = "";
  }
  return users;
}

function userIn(comments: string, point: string): ClassLimit["usedBy"] {
  const named = /\bspawn (\w+):/i.exec(comments)?.[1];
  if (named !== undefined && named !== point) return null;
  const [attackers, defenders] = [/\battackers\b/i.test(comments), /\bdefenders\b/i.test(comments)];
  if (attackers === defenders) return null;
  return attackers ? "attackers" : "defenders";
}
