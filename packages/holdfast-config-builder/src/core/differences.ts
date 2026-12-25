/** What is different between two states of one round, one shared file or the part for the server. */
import { matchLines } from "./diff";
import { commentOf, modesOf, sameModes, VOTING_MODES } from "./edit/text";
import {
  ROUND_FIELDS,
  SERVER_FIELDS,
  SHOWN_ROUND_FIELDS,
  SHOWN_SERVER_FIELDS,
  type FieldInfo,
} from "./fields";
import { isSetting } from "./lines";
import { sharedFileOf } from "./read";
import { coverOf, hasPlaceholder, SECRET_SETTINGS } from "./secrets";
import type {
  Change,
  ClassLimit,
  Config,
  Field,
  KeptLines,
  Line,
  PlacedLine,
  Round,
  ShipLine,
  Value,
} from "./types";
import { roundValues, serverValues } from "./values";
import {
  coveredName,
  keptLinesOf,
  list,
  nounOf,
  plural,
  sayCovered,
  serverKeptLinesOf,
  sideDoes,
  type Cover,
} from "./words";
import { pointIn, SERVER_DEFAULTS, titleComment } from "./write";

/** One difference as a part of a sentence. */
export interface Difference {
  readonly text: string;
  readonly field?: Change["field"];
}

export interface Part {
  readonly config: Config;
  readonly fields: readonly FieldInfo[];
  readonly values: Readonly<Record<string, Value<unknown>>>;
  /** The lines that stand here, without those of the shared files that are read here. */
  readonly own: readonly PlacedLine[];
  /** The shared files that are read here. */
  readonly reads: readonly string[];
  /** Sums up those of the lines that have no control. */
  readonly keptOf: (lines: readonly PlacedLine[]) => readonly KeptLines[];
  /** How a sentence calls it. */
  readonly itself: string;
  /**
   * The comment that the builder keeps in step with something that is told anyway: the round below it,
   * or the name of the config at the top of a file.
   */
  readonly comment?: string;
}

/** A summary is kept and sent to others, so what it repeats from either state is covered. */
export function coverBoth(before: Config, after: Config): Cover {
  return (text) => coverOf(after)(coverOf(before)(text));
}

export function roundPart(config: Config, round: Round): Part {
  return part(config, {
    fields: SHOWN_ROUND_FIELDS,
    values: round.values,
    own: linesIn(config, config.doc.files.entry, round.from, round.end + 1),
    keptOf: (lines) => keptLinesOf({ lines }, config),
    itself: "the round itself",
    comment: commentOf(round),
  });
}

export function serverPart(config: Config): Part {
  return part(config, {
    fields: SHOWN_SERVER_FIELDS,
    values: config.server,
    own: linesIn(config, config.doc.files.entry, 0, config.rounds[0]?.from),
    keptOf: (lines) => serverKept(config, lines),
    itself: "the main file",
    comment: titleComment(config.doc.name),
  });
}

/** Who a file is for. */
export type Readers = "rounds" | "server" | "both";

/** A file by itself, with the values that it sets for those who read it. */
export function filePart(config: Config, file: string, readers: Readers): Part {
  const own = linesIn(config, file);
  const lines = { entry: file, lines: own, missing: [] };
  const forRounds = {
    fields: SHOWN_ROUND_FIELDS,
    values: roundValues(lines),
    keptOf: (lines: readonly PlacedLine[]) => keptLinesOf({ lines }, config),
  };
  const forServer = {
    fields: SHOWN_SERVER_FIELDS,
    values: serverValues(lines),
    keptOf: (lines: readonly PlacedLine[]) => serverKept(config, lines),
  };
  const forBoth = {
    fields: [...SHOWN_SERVER_FIELDS, ...SHOWN_ROUND_FIELDS],
    values: { ...forServer.values, ...forRounds.values },
    keptOf: (lines: readonly PlacedLine[]) =>
      serverKept(
        config,
        lines.filter((line) => !isForRound(line)),
      ),
  };
  return part(config, {
    own,
    itself: file,
    ...{ rounds: forRounds, server: forServer, both: forBoth }[readers],
  });
}

/** Whether a line has a rule of a round. */
export function isForRound({ content }: PlacedLine): boolean {
  return (
    content.kind === "setting" &&
    ROUND_FIELDS.some(({ settings }) => settings.includes(content.key.toLowerCase()))
  );
}

function part(config: Config, rest: Omit<Part, "config" | "reads">): Part {
  const { files } = config.doc;
  const paths = rest.own.flatMap(({ content }) =>
    content.kind === "import" ? [content.value] : [],
  );
  return { config, ...rest, reads: paths.map((path) => sharedFileOf(files, path)?.name ?? path) };
}

export function linesIn(
  config: Config,
  file: string,
  from = 0,
  until?: number,
): readonly PlacedLine[] {
  const lines = config.lines.get(file) ?? [];
  return lines.slice(from, until).map((content, at) => ({ file, line: from + at, content }));
}

const isModes = ({ content }: PlacedLine) => isSetting(content, VOTING_MODES);

/** The editor doesn't show the list of modes as long as it fits the rounds, but it is a line too. */
function serverKept(config: Config, lines: readonly PlacedLine[]): readonly KeptLines[] {
  const serverLines = lines.filter((line) => !isModes(line));
  const places = lines.filter(isModes);
  const kept = serverKeptLinesOf({ ...config, serverLines, lines: new Map() });
  if (places.length === 0) return kept;
  const modes = { id: "voting-modes", kind: "rule", label: "modes in the vote", places } as const;
  return [...kept, { ...modes, shared: null, isUnknown: false, isMisplaced: false, code: [] }];
}

/** Everything that is different here, except blank lines, spaces and line endings. */
export function differencesOf(was: Part, is: Part): readonly Difference[] {
  const values = valueDifferences(was, is);
  const isSteady = hasSteadyModes(was, is, values);
  const [before, after] = isSteady ? [withoutModes(was), withoutModes(is)] : [was, is];
  if (textsOf(before.own).join("\n") === textsOf(after.own).join("\n")) return values;
  const differences = [
    ...values,
    ...sourceDifferences(before, after),
    ...keptDifferences(before, after),
    ...commentDifferences(before, after, values),
    ...orderDifferences(before, after),
  ];
  return differences.length > 0 ? differences : otherDifferences(before, after);
}

/** Whether the list of modes for the vote only follows the switch or the rounds, which are told. */
function hasSteadyModes(before: Part, after: Part, values: readonly Difference[]): boolean {
  const [old, now] = [before, after].map(({ own }) => own.filter(isModes)) as [
    PlacedLine[],
    PlacedLine[],
  ];
  const [was, is] = [modesOf(before.config), modesOf(after.config)];
  const isFor = (lines: readonly PlacedLine[], modes: string | undefined) =>
    lines.every(({ content }) => sameModes(content.value, modes));
  const isToldHere = values.some(({ field }) => field === "map_voting_enabled");
  return (
    isFor(old, was) && isFor(now, is) && (isToldHere || (old.length === now.length && was !== is))
  );
}

function withoutModes(part: Part): Part {
  return { ...part, own: part.own.filter((line) => !isModes(line)) };
}

// ── Values ──

type ValueChange =
  | { readonly kind: "swap"; readonly field: Field; readonly attacker: string }
  | {
      readonly kind: "together";
      readonly field: Field;
      readonly words: string;
      readonly isAdded: boolean;
    }
  | { readonly kind: "value"; readonly field: Field };

const VOTING_RULES = idsOf(SERVER_FIELDS, "next").filter((field) =>
  /^map_voting_(?!enabled)/.test(field),
);

/** Rules that come and go together, mostly with the mode. */
const TOGETHER: readonly { readonly words: string; readonly fields: readonly Field[] }[] = [
  { words: "ticket rules", fields: idsOf(ROUND_FIELDS, "conquest") },
  { words: "arena rules", fields: idsOf(ROUND_FIELDS, "arena") },
  { words: "sapper supplies", fields: idsOf(ROUND_FIELDS, "sappers") },
  { words: "voting rules", fields: VOTING_RULES },
];

function idsOf(fields: readonly FieldInfo[], group: FieldInfo["group"]): readonly Field[] {
  return fields.filter((info) => info.group === group).map(({ id }) => id);
}

/** The settings whose value is another one, as far as `counts` wants them. */
function valueChanges(
  before: Part,
  after: Part,
  counts: (field: Field) => boolean = () => true,
): readonly ValueChange[] {
  const changes: ValueChange[] = [];
  const left = new Set(
    after.fields
      .map(({ id }) => id)
      .filter((id) => identityOf(before, id) !== identityOf(after, id) && counts(id)),
  );
  const [attacker, defender] = ["faction_attacking", "faction_defending"] as const;
  const side = after.values[attacker];
  const isSwapped =
    left.has(attacker) &&
    side?.state === "set" &&
    after.values[defender]?.state === "set" &&
    identityOf(before, attacker) === identityOf(after, defender) &&
    identityOf(before, defender) === identityOf(after, attacker);

  if (isSwapped) {
    changes.push({ kind: "swap", field: attacker, attacker: String(side.value) });
    for (const field of [attacker, defender]) left.delete(field);
  }
  // A vote starts with its usual rules. The switch tells that already, so only others are news.
  const vote = after.values.map_voting_enabled;
  const isVoteNew = left.has("map_voting_enabled") && vote?.state === "set" && vote.value === true;
  if (isVoteNew) {
    for (const field of VOTING_RULES) if (isUsualNow(before, after, field)) left.delete(field);
  }

  for (const field of left) {
    const group = TOGETHER.find(({ fields }) => fields.includes(field));
    if (group && !(isVoteNew && group.fields === VOTING_RULES)) {
      const { words, fields } = group;
      const states = (part: Part) => fields.map((id) => part.values[id]?.state);
      const isNone = (part: Part) => states(part).every((state) => state === "unset");
      const isSome = (part: Part) => states(part).filter((state) => state === "set").length > 1;
      const isAdded = isNone(before) && isSome(after);
      if (isAdded || (isSome(before) && isNone(after))) {
        changes.push({ kind: "together", field, words, isAdded });
        for (const id of fields) left.delete(id);
        continue;
      }
    }
    changes.push({ kind: "value", field });
  }
  return changes;
}

function isUsualNow(before: Part, after: Part, field: Field): boolean {
  const usual: Partial<Record<Field, unknown>> = SERVER_DEFAULTS;
  const now = after.values[field];
  return (
    before.values[field]?.state === "unset" && now?.state === "set" && now.value === usual[field]
  );
}

/** What makes two values the same, whatever their lines look like and wherever they stand. */
function identityOf(part: Part, field: Field): string {
  const value = part.values[field];
  if (value === undefined || value.state === "unset") return "";
  if (value.state === "unknown") return "unknown";
  if (isSecret(field)) return hasSecret(value) ? secretTextOf(part, value) : "";
  if (value.state === "unclear") return `unclear ${JSON.stringify(value.raws)}`;
  if (field === "limits") return entriesOf(value).join("\n");
  if (field === "ships") return value.raw.toLowerCase().split("\n").map(oneBlank).sort().join("\n");
  return JSON.stringify(value.value);
}

/** The entries of a list of class limits, with everything that a person can change about them. */
function entriesOf(value: Value<unknown> | undefined): readonly string[] {
  if (value?.state !== "set") return [];
  return (value.value as readonly ClassLimit[])
    .map((limit) => [limit.point, limit.class, limit.count, limit.usedBy].join(" "))
    .sort();
}

function isSecret(field: Field): boolean {
  return SECRET_SETTINGS.some((setting) => setting === field);
}

/** Whether a line sets the password. One that is switched off or empty doesn't. */
function hasSecret(value: Value<unknown> | undefined): boolean {
  if (value?.state === "unclear") return true;
  return value?.state === "set" && value.value !== "off" && value.value !== "empty";
}

/** Only for comparing. What it returns must never be shown. */
function secretTextOf({ config }: Part, value: Value<unknown>): string {
  if (value.state !== "set" && value.state !== "unclear") return "";
  return value.places
    .map(({ file, line }) => config.lines.get(file)?.[line])
    .map((line) => `${line?.value} ${line?.tail}`)
    .join("\n");
}

function valueDifferences(before: Part, after: Part): readonly Difference[] {
  const changes = valueChanges(before, after, (field) => isMadeHere(before, after, field));
  const cover = coverBoth(before.config, after.config);
  return changes.flatMap((change): readonly Difference[] => {
    const { field } = change;
    if (change.kind === "swap") {
      return [{ text: `sides swapped, so ${sideDoes(change.attacker, "attack", cover)}`, field }];
    }
    if (change.kind === "together") {
      return [{ text: `${change.words} ${change.isAdded ? "added" : "removed"}`, field }];
    }
    return sayDifference(before, after, field, cover).map((text) => ({ text, field }));
  });
}

/**
 * Whether a value is another one because of a line that stands here. Otherwise a shared file was
 * changed, or it is read here only now or no longer, and that is told as such.
 */
function isMadeHere(before: Part, after: Part, field: Field): boolean {
  if (ownTextOf(before, field) !== ownTextOf(after, field)) return true;
  const old = before.values[field]!;
  const now = after.values[field]!;
  if (old.state === "set" && now.state === "set" && old.shared === now.shared) {
    return old.shared === null;
  }
  const isThere = ({ state }: Value<unknown>) => state === "set" || state === "unclear";
  if (before.reads.join("\n") === after.reads.join("\n") || !isThere(old)) return false;
  return isThere(now) || (now.state === "unset" && keepsOthersOf(before, after, old));
}

/**
 * Whether other values of the shared file stand here now. Then it isn't enough to tell that the file
 * is no longer read, because it sounds as if all of its values were kept.
 */
function keepsOthersOf(before: Part, after: Part, gone: Value<unknown>): boolean {
  return after.fields.some(({ id }) => {
    const [old, now] = [before.values[id]!, after.values[id]!];
    const isFromFile = old.state === "set" && gone.state === "set" && old.shared === gone.shared;
    return isFromFile && old.shared !== null && now.state === "set" && now.shared === null;
  });
}

/** What the lines that stand here say about a setting. */
function ownTextOf({ own, fields }: Part, field: Field): string {
  const names = fields.find(({ id }) => id === field)?.settings ?? [];
  return own
    .filter(
      ({ content }) => content.kind === "setting" && names.includes(content.key.toLowerCase()),
    )
    .map(({ content }) => signatureOf(content))
    .join("\n");
}

/** One change in words. On and off read as turned on and turned off. */
function sayDifference(before: Part, after: Part, field: Field, cover: Cover): readonly string[] {
  const noun = nounOf(field);
  const old = before.values[field];
  const now = after.values[field];
  if (isSecret(field)) {
    const [had, has] = [hasSecret(old), hasSecret(now)];
    const [hadPlaceholder, isPlaceholder] = [
      hasPlaceholder(before.config, old),
      hasPlaceholder(after.config, now),
    ];
    if (field === "server_admin_password" && has && hadPlaceholder && !isPlaceholder) {
      return [`${noun} changed from a placeholder to your own`];
    }
    return had || has ? [`${noun} ${had ? (has ? "changed" : "removed") : "added"}`] : [];
  }
  const isPlain = [old, now].every((value) => value?.state === "set" || value?.state === "unset");
  if (isPlain && field === "limits") {
    return limitDifferences(entriesOf(old), entriesOf(now), cover);
  }
  if (isPlain && field === "ships") {
    if (old?.state !== "set") return ["ships added"];
    if (now?.state !== "set") return ["ships removed"];
  }

  const from = sayValue(before, field, cover);
  const to = sayValue(after, field, cover);
  if (from === "off" && to === "on") return [`${noun} turned on`];
  if (from === "on" && to === "off") return [`${noun} turned off`];
  const isTold = field !== "population" || to !== "unknown";
  if (from !== to && isTold) return [`${noun} changed from ${from} to ${to}`];
  if (field === "ships") return [`ships changed${forSides(old, now, cover)}`];
  return [field === "population" ? "player ranges changed" : `${noun} changed`];
}

/** A value in words, also when there is none or when nobody can tell it. */
function sayValue(part: Part, field: Field, cover: Cover): string {
  const value = part.values[field];
  if (value === undefined || value.state === "unset") return "not set";
  if (value.state === "unknown") return "unknown";
  if (value.state === "unclear") return list(value.raws.map((raw) => `“${cover(raw)}”`));
  return sayCovered(field, value.value, part.config, cover);
}

function limitDifferences(
  before: readonly string[],
  after: readonly string[],
  cover: Cover,
): readonly string[] {
  const { gone, fresh } = compare(before, after, String);
  const pointOf = (entry: string) => entry.split(" ", 1).join("");
  const points = [...new Set([...gone, ...fresh].map(pointOf))].sort();
  const at = (entries: readonly string[], point: string) =>
    entries.filter((entry) => pointOf(entry) === point).length;

  const changed = points.filter((point) => at(gone, point) > 0 && at(fresh, point) > 0);
  const isOnly = (entry: string) => !changed.includes(pointOf(entry));
  const added = fresh.filter(isOnly).length;
  const removed = gone.filter(isOnly).length;
  return [
    ...(added > 0 ? [`${plural(added, "class limit")} added`] : []),
    ...(removed > 0 ? [`${plural(removed, "class limit")} removed`] : []),
    ...(changed.length > 0
      ? [
          `class limits changed at ${changed.length === 1 ? "spawn" : "spawns"} ${list(changed.map(cover))}`,
        ]
      : []),
  ];
}

/** Whose ships are others, when there are as many as before. */
function forSides(
  before: Value<unknown> | undefined,
  after: Value<unknown> | undefined,
  cover: Cover,
): string {
  const [old = [], now = []] = [before, after].map((value) =>
    value?.state === "set" ? (value.value as readonly ShipLine[]) : [],
  );
  const { gone, fresh } = compare(old, now, ({ ship, count, side, color }) =>
    [ship, count, side, color].join(" "),
  );
  const sides = new Set([...gone, ...fresh].map(({ side }) => coveredName("side", side, cover)));
  return sides.size > 0 ? ` for ${list([...sides])}` : "";
}

/** Where values come from and how they are written, when they are still the same. */
function sourceDifferences(before: Part, after: Part): readonly Difference[] {
  const differences: Difference[] = [];
  const moved = movedLines(before, after);
  const last = new Map<string, Field>();
  for (const { id: field, kind } of after.fields) {
    const old = before.values[field]!;
    const now = after.values[field]!;
    if (old.state !== "set" || now.state !== "set") continue;
    if (identityOf(before, field) !== identityOf(after, field)) continue;
    if (old.shared !== now.shared) {
      if (isSecret(field) && !hasSecret(now)) continue;
      const source = now.shared ?? after.itself;
      moved.set(source, (moved.get(source) ?? 0) + 1);
      last.set(source, field);
    } else if (now.shared === null && old.raw !== now.raw && /number|switch|choice/.test(kind)) {
      const raw = coverBoth(before.config, after.config)(now.raw);
      differences.push({ text: `${nounOf(field)} now written as “${raw}”`, field });
    }
  }

  const { gone, fresh } = compare(before.reads, after.reads, String);
  const field = "imports";
  for (const file of fresh) differences.push({ text: `now reads ${file}`, field });
  for (const file of gone) differences.push({ text: `no longer reads ${file}`, field });
  for (const [source, count] of moved) {
    if (count === 0) continue;
    const only = count === 1 ? last.get(source) : undefined;
    const what = only ? nounOf(only) : plural(count, "rule");
    differences.push({ text: `${what} now set by ${source}`, field: only ?? field });
  }
  return differences;
}

/**
 * How many lines without a control went into a shared file or came out of one, by where they are
 * now. A round gets all lines of its shared file when somebody changes a rule only there.
 */
function movedLines(before: Part, after: Part): Map<string, number> {
  const { gone, fresh } = compare(before.own, after.own, keyOf);
  const moved = new Map([[after.itself, keptIn(after, fresh, linesOnlyReadIn(before, after))]]);
  for (const file of compare(before.reads, after.reads, String).fresh) {
    moved.set(file, keptIn(before, gone, linesIn(after.config, file)));
  }
  return moved;
}

/** How many of these lines have no control and are in the file as well. */
function keptIn(part: Part, lines: readonly PlacedLine[], file: readonly PlacedLine[]): number {
  const countOf = (lines: readonly PlacedLine[]) =>
    part.keptOf(lines.filter(isRule)).reduce((sum, { places }) => sum + places.length, 0);
  return countOf(lines) - countOf(compare(lines, file, keyOf).gone);
}

/** What a round has in another way than the one that it was copied from. */
export function copyDifferencesOf(source: Part, copy: Part, cover: Cover): readonly string[] {
  return valueChanges(source, copy).map((change) => {
    const { field } = change;
    if (change.kind === "swap") return "the sides swapped";
    if (change.kind === "together") return `${change.isAdded ? "" : "no "}${change.words}`;
    if (field === "limits" || field === "ships") return `other ${nounOf(field)}`;
    return `${nounOf(field)} ${sayValue(copy, field, cover)}`;
  });
}

// ── Lines ──

function isRule({ content }: PlacedLine): boolean {
  return content.kind === "setting" || content.kind === "other" || content.kind === "import";
}

/** A line without what the server most likely doesn't care about. */
function signatureOf({ kind, text, key, value, tail }: Line): string {
  return kind === "setting" ? `${key.toLowerCase()} ${value} ${tail}`.trimEnd() : text.trim();
}

const keyOf = ({ content }: PlacedLine) => signatureOf(content);

/** The lines of the shared files that the one state reads here and the other one doesn't. */
function linesOnlyReadIn(one: Part, other: Part): readonly PlacedLine[] {
  const { gone } = compare(one.reads, other.reads, String);
  return gone.flatMap((file) => linesIn(one.config, file));
}

/** What is no longer here, and what is new. A line that came out of a shared file isn't. */
function lineDifferences(before: Part, after: Part): Compared<PlacedLine> {
  const { gone } = compare(before.own, [...after.own, ...linesOnlyReadIn(after, before)], keyOf);
  const { fresh } = compare([...before.own, ...linesOnlyReadIn(before, after)], after.own, keyOf);
  return { gone, fresh };
}

function keptDifferences(before: Part, after: Part): readonly Difference[] {
  const { gone, fresh } = lineDifferences(before, after);
  const removed = before.keptOf(gone.filter(isRule));
  const added = after.keptOf(fresh.filter(isRule));
  const [old, now] = [before.keptOf(before.own), after.keptOf(after.own)];
  return [...new Set([...old, ...now].map(({ id }) => id))].flatMap((id): readonly Difference[] => {
    const isIt = (kept: KeptLines) => kept.id === id;
    const less = removed.find(isIt);
    const more = added.find(isIt);
    const any = more ?? less;
    if (any === undefined) return [];
    // Some words don't count, and what they stand for may have had other lines all along.
    if (!/^\d/.test(any.label) && old.some(isIt) && now.some(isIt)) {
      return [{ text: `${any.label} changed`, field: "kept" }];
    }
    const words = (count: number) => {
      if (any.isUnknown) return plural(count, "unrecognised line");
      const kept = less?.places.length === count ? less : any;
      return kept.label.replace(", ", " ");
    };
    const text = counted(less?.places.length ?? 0, more?.places.length ?? 0, words);
    return [{ text, field: "kept" }];
  });
}

function commentDifferences(
  before: Part,
  after: Part,
  values: readonly Difference[],
): readonly Difference[] {
  const isTold = (field: Difference["field"]) => values.some((value) => value.field === field);
  const isKept = [before, after].every(({ own, comment }) =>
    own.some(({ content }) => content.text.trim() === comment),
  );
  // A comment that follows its round, its limits or its setting isn't news.
  const isNews = ({ kind, text, key, isOff }: Line, { comment }: Part) => {
    if (kind !== "comment" || (isKept && text.trim() === comment)) return false;
    if (pointIn(text) !== undefined) return !isTold("limits");
    return !(isOff && isTold(key.toLowerCase() as Field));
  };
  const { gone, fresh } = lineDifferences(before, after);
  const count = (lines: readonly PlacedLine[], part: Part, isOff: boolean) =>
    lines.filter(({ content }) => content.isOff === isOff && isNews(content, part)).length;
  return [false, true].flatMap((isOff) => {
    const counts = [count(gone, before, isOff), count(fresh, after, isOff)] as const;
    if (counts[0] + counts[1] === 0) return [];
    const one = isOff ? "switched-off line" : "comment";
    return [{ text: counted(...counts, (n) => (n === 1 ? `a ${one}` : plural(n, one))) }];
  });
}

function orderDifferences(before: Part, after: Part): readonly Difference[] {
  const [old, now] = [before, after].map(({ own }) =>
    own.filter(isRule).map(({ content }) => signatureOf(content)),
  ) as [string[], string[]];
  const inBoth = now.length - compare(old, now, String).fresh.length;
  const inOrder = matchLines(old, now).filter((found) => found !== null).length;
  return inOrder < inBoth ? [{ text: "the order of its lines changed" }] : [];
}

/** The last resort, for a line that is another one in a way that has no words of its own. */
function otherDifferences(before: Part, after: Part): readonly Difference[] {
  const texts = ({ own }: Part, change: (text: string) => string = String) =>
    own.filter(isRule).map(({ content }) => change(content.text.trim()));
  const { gone, fresh } = compare(texts(before), texts(after), String);
  if (gone.length + fresh.length === 0) return [];
  const plain = (text: string) => oneBlank(text).toLowerCase();
  const rest = compare(texts(before, plain), texts(after, plain), String);
  if (rest.gone.length + rest.fresh.length === 0) {
    return [{ text: `${plural(fresh.length, "line")} written differently` }];
  }
  return [{ text: counted(gone.length, fresh.length, (count) => plural(count, "line")) }];
}

function textsOf(lines: readonly PlacedLine[]): readonly string[] {
  return lines.map(({ content }) => content.text);
}

function oneBlank(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

interface Compared<T> {
  readonly gone: readonly T[];
  readonly fresh: readonly T[];
}

/** What is only in the one or only in the other list, wherever it stands. */
export function compare<T>(
  before: readonly T[],
  after: readonly T[],
  keyOf: (item: T) => string,
): Compared<T> {
  const only = (items: readonly T[], others: readonly T[]) => {
    const counts = new Map<string, number>();
    for (const item of others) counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1);
    return items.filter((item) => {
      const count = counts.get(keyOf(item)) ?? 0;
      counts.set(keyOf(item), count - 1);
      return count <= 0;
    });
  };
  return { gone: only(before, after), fresh: only(after, before) };
}

/** `3 comments added, 1 removed`. As many of both are the same ones in another form. */
export function counted(gone: number, fresh: number, words: (count: number) => string): string {
  if (gone === 0) return `${words(fresh)} added`;
  if (fresh === 0) return `${words(gone)} removed`;
  return gone === fresh ? `${words(fresh)} changed` : `${words(fresh)} added, ${gone} removed`;
}
