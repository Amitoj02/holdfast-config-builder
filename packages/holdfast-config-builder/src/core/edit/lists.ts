/** Settings that have a line for each entry of a list: class limits and ships. */
import { isKnownName } from "../data/game";
import { readConfig, valueOf } from "../read";
import { coverOf } from "../secrets";
import type {
  ClassLimit,
  Config,
  Doc,
  EditResult,
  Place,
  Round,
  SharedChoice,
  ShipLine,
} from "../types";
import { coveredName, nameOf, type Cover } from "../words";
import { limitLine, pointIn, roundLines, shipLine, spawnComment } from "../write";
import { whyLocked } from "./locked";
import {
  BROKEN,
  changeLines,
  linesBeside,
  newLines,
  resultOf,
  sharedOr,
  spelledLike,
  textAt,
  type LineChange,
} from "./text";
import { changeRound, refused, removeLines, roundOf, whyNot } from "./work";

interface Entry {
  readonly place: Place | null;
}

/** What becomes of each old entry, by its place in the old list, and the entries that are new. */
interface Match<T> {
  readonly kept: ReadonlyMap<number, T>;
  readonly added: readonly T[];
}

function matchEntries<T extends Entry>(old: readonly T[], next: readonly T[]): Match<T> {
  const kept = new Map<number, T>();
  const added: T[] = [];
  for (const entry of next) {
    const { place } = entry;
    const index = old.findIndex(
      (other, index) =>
        !kept.has(index) && other.place?.file === place?.file && other.place?.line === place?.line,
    );
    if (index < 0) added.push(entry);
    else kept.set(index, entry);
  }
  return { kept, added };
}

/** Changes the lines of a list whose entry is another one now, and takes away the ones without. */
function entryChanges<T extends Entry>(
  config: Config,
  old: readonly T[],
  kept: ReadonlyMap<number, T>,
  wordsOf: (entry: T) => readonly (string | number | null)[],
): readonly LineChange[] {
  return old.flatMap((entry, index): readonly LineChange[] => {
    const { place: at } = entry;
    if (at === null) return [];
    const next = kept.get(index);
    if (next === undefined) return [{ kind: "remove", at }];
    const before = wordsOf(entry);
    const words = wordsOf(next).map((word, index) => (word === before[index] ? null : word));
    if (words.every((word) => word === null)) return [];
    return [{ kind: "value", at, value: withWords(valueAt(config, at), before, words) }];
  });
}

function valueAt(config: Config, { file, line }: Place): string {
  return config.lines.get(file)?.[line]?.value ?? "";
}

/** Changes some words of a value and keeps the others with the blanks between them. */
function withWords(
  value: string,
  before: readonly (string | number | null)[],
  words: readonly (string | number | null)[],
): string {
  let at = 0;
  const changed = value.replace(/[^ \t]+/g, (old) => {
    const known = String(before[at]);
    const next = words[at++] ?? null;
    if (next === null) return old;
    // Only a known name in another spelling shows how the file writes its names.
    return old === known ? String(next) : respelled(old, String(next));
  });
  const more = words.slice(at).filter((word) => word !== null);
  return [changed, ...more].join(" ");
}

/** A name that nobody knows would be another one in other letters, so it stays as it was typed. */
function respelled(old: string, next: string): string {
  return isKnownName(next) ? spelledLike(old, next) : next;
}

/** The last of some lines, if possible one in the main file, so that nobody has to be asked. */
function lastOf(config: Config, places: readonly (Place | null)[]): Place | undefined {
  const all = places.filter((place) => place !== null);
  return all.findLast(({ file }) => file === config.doc.files.entry) ?? all.at(-1);
}

// ── Class limits ──

/** Puts in the whole list. Only lines whose entry differs are touched. `label` names the change. */
export function setLimits(
  doc: Doc,
  id: string,
  limits: readonly ClassLimit[],
  label: string,
  shared?: SharedChoice,
): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const { limits: value } = roundOf(config, id).values;
  const why = whyLocked(config, "limits", value) ?? whyNoCount(limits);
  if (why !== null) return refused(why);

  // Only the names, because a gap in the place of another word would tell the password.
  const cover = coverOf(config);
  const names = [...(valueOf(value) ?? []), ...limits].flatMap(({ point, class: soldier }) => [
    [point, cover(point)] as const,
    [nameOf("class", soldier), coveredName("class", soldier, cover)] as const,
  ]);
  const covered = names.reduce((text, [name, as]) => text.replaceAll(name, () => as), label);
  return replaceLimits(doc, id, limits, shared, (where) => `${covered} ${where}`);
}

/** The same for a list that can be read, without a look at what is in it. */
export function replaceLimits(
  doc: Doc,
  id: string,
  limits: readonly ClassLimit[],
  shared: SharedChoice | undefined,
  label: (where: string) => string,
): EditResult {
  const next = newLimits(roundOf(readConfig(doc), id), limits);
  const { doc: changed, misread } = withLimits(doc, [next]);
  const point = misread.get(id);
  if (point !== undefined) {
    return refused(
      `Somebody wrote their own comment above spawn ${point}. Change it under Edit as text.`,
    );
  }
  const files = changed.files.files
    .filter(({ text }, at) => text !== doc.files.files[at]!.text)
    .map(({ name }) => name);
  return sharedOr(doc, id, files, shared, (doc, where) =>
    resultOf(doc, withLimits(doc, [next]).doc, label(where), [id]),
  );
}

function whyNoCount(entries: readonly { readonly count: number }[]): string | null {
  return entries.map(({ count }) => whyNot(count)).find((why) => why !== null) ?? null;
}

/** The class limits that a round gets, and which of the old ones they are. */
interface NewLimits {
  readonly round: string;
  readonly limits: readonly ClassLimit[];
  readonly match: Match<ClassLimit>;
}

export function newLimits({ id, values }: Round, limits: readonly ClassLimit[]): NewLimits {
  const match = matchEntries(valueOf(values.limits) ?? [], limits);
  return { round: id, limits, match };
}

/**
 * Puts class limits into their rounds. This takes a few steps, because only the changed text shows
 * which comments still say who uses a spawn point. `misread` has a spawn point for each round where
 * a comment that somebody wrote says something else.
 */
export function withLimits(
  doc: Doc,
  all: readonly NewLimits[],
): { readonly doc: Doc; readonly misread: ReadonlyMap<string, string> } {
  const before = readConfig(doc);
  let next = changeLines(
    doc,
    all.flatMap(({ round, match }) => limitChanges(before, roundOf(before, round), match)),
  );
  // Without a comment that left, the one above it can be wrong, so there is a second look.
  for (const changesOf of [commentChanges, commentChanges, gapsBelowComments]) {
    const config = readConfig(next);
    next = changeLines(
      next,
      all.flatMap((each) => changesOf(config, limitsOf(before, each.round), each)),
    );
  }
  const after = readConfig(next);
  const misread = all.flatMap(({ round, limits }) => {
    const was = usersIn(limitsOf(before, round));
    const now = usersIn(limitsOf(after, round));
    const wrong = [...usersIn(limits)].find(
      ([point, user]) => now.get(point) !== user && (user ?? was.get(point)),
    );
    return wrong ? [[round, wrong[0]] as const] : [];
  });
  return { doc: next, misread: new Map(misread) };
}

function limitChanges(
  config: Config,
  round: Round,
  { kept, added }: Match<ClassLimit>,
): readonly LineChange[] {
  const old = valueOf(round.values.limits) ?? [];
  const changes = [
    ...entryChanges(config, old, kept, (limit) => [limit.point, limit.class, limit.count]),
  ];

  const fresh: ClassLimit[] = [];
  for (const limit of added) {
    const same = old.filter((_, index) => kept.get(index)?.point === limit.point);
    const last = lastOf(
      config,
      same.map(({ place }) => place),
    );
    if (last === undefined) fresh.push(limit);
    else changes.push(linesBeside(config, last, "below", [limitLine(limit)]));
  }

  if (fresh.length > 0) {
    const texts = roundLines("limits", { limits: fresh });
    const last = lastOf(
      config,
      old.map(({ place }) => place),
    );
    changes.push(
      last === undefined
        ? newLines(config, round, "spawn_override", texts)
        : linesBeside(config, last, "below", texts),
    );
  }
  return changes;
}

type Users = ReadonlyMap<string, ClassLimit["usedBy"]>;

/** Who uses which spawn point. One limit that says it is enough. */
function usersIn(limits: readonly ClassLimit[]): Users {
  const users = new Map<string, ClassLimit["usedBy"]>();
  for (const { point, usedBy } of limits) users.set(point, users.get(point) ?? usedBy);
  return users;
}

function limitsOf(config: Config, round: string): readonly ClassLimit[] {
  return valueOf(roundOf(config, round).values.limits) ?? [];
}

/**
 * Makes the comments of the builder say who uses the spawn points that are read wrongly now. One that
 * somebody wrote stays, whatever it says.
 */
function commentChanges(
  config: Config,
  old: readonly ClassLimit[],
  { round: id, limits }: NewLimits,
): readonly LineChange[] {
  const { lines } = roundOf(config, id);
  const all = limitsOf(config, id);
  const [before, wanted, read] = [usersIn(old), usersIn(limits), usersIn(all)];
  const isWrong = (point: string) =>
    wanted.has(point) ? wanted.get(point) !== read.get(point) : before.has(point);
  const first = new Map(all.toReversed().map(({ point, place }) => [point, place]));
  // Nobody is asked about a shared file that has none of the limits.
  const files = [config.doc.files.entry, ...old.map(({ place }) => place?.file)];

  const changes: LineChange[] = [];
  const noted = new Set<string>();
  for (const [index, { file, line, content }] of lines.entries()) {
    const about = pointIn(content.text);
    if (about === undefined || !isWrong(about) || !files.includes(file)) continue;
    const at = { file, line };
    const below = lines.slice(index).find(({ content }) => content.kind !== "comment");
    const point = [...first].find(
      ([, place]) => place?.file === below?.file && place?.line === below?.line,
    )?.[0];
    if (point === undefined || !isWrong(point) || noted.has(point)) {
      changes.push({ kind: "remove", at });
      continue;
    }
    const text = spawnComment(point, wanted.get(point) ?? null);
    changes.push({ kind: "line", at, text: textAt(config, at).replace(/#.*/, () => text) });
    noted.add(point);
  }

  for (const [point, user] of wanted) {
    const place = first.get(point);
    if (!isWrong(point) || noted.has(point) || !user || !place) continue;
    changes.push(linesBeside(config, place, "above", [spawnComment(point, user)]));
  }
  return changes;
}

/** When the limits below somebody's comment left, it must not end up right above other ones. */
function gapsBelowComments(
  config: Config,
  old: readonly ClassLimit[],
  { round: id, limits }: NewLimits,
): readonly LineChange[] {
  const { lines } = roundOf(config, id);
  const all = limitsOf(config, id);
  const [before, read] = [usersIn(old), usersIn(all)];
  return [...usersIn(limits)].flatMap(([point, user]): readonly LineChange[] => {
    // A comment that was above the same limits before is about them.
    const isAboutThem = before.has(point) && (before.get(point) ?? user) !== null;
    if (read.get(point) === user || isAboutThem) return [];
    return all.flatMap(({ point: other, place }): readonly LineChange[] => {
      const at = lines.findIndex(({ file, line }) => file === place?.file && line === place.line);
      const isOurs = pointIn(lines[at - 1]?.content.text ?? "") !== undefined;
      const [above, below] = lines.slice(isOurs ? at - 2 : at - 1);
      if (other !== point || above?.content.kind !== "comment" || !below) return [];
      return [{ kind: "insert", file: below.file, before: below.line, lines: [""] }];
    });
  });
}

// ── Ships ──

export function setShips(
  doc: Doc,
  id: string,
  ships: readonly ShipLine[],
  shared?: SharedChoice,
): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const { ships: value } = roundOf(config, id).values;
  const why = whyLocked(config, "ships", value) ?? whyNoCount(ships);
  if (why !== null) return refused(why);

  const match = matchEntries(valueOf(value) ?? [], ships);
  const what = sayShips(valueOf(value) ?? [], match, coverOf(config));
  return changeRound(
    doc,
    id,
    shared,
    (round, config) => shipChanges(config, round, match),
    (where) => `${what} ${where}`,
  );
}

function shipChanges(
  config: Config,
  round: Round,
  { kept, added }: Match<ShipLine>,
): readonly LineChange[] {
  const { ships } = round.values;
  const old = valueOf(ships) ?? [];
  const places = ships.state === "set" ? ships.places : [];
  if (kept.size + added.length === 0) {
    // The preset leaves the ships to their lines, so it goes with the last of them. In a file that
    // had none of the lines, other rounds may need it.
    const files = [config.doc.files.entry, ...old.map(({ place }) => place?.file)];
    return old.length === 0 ? [] : removeLines(places.filter(({ file }) => files.includes(file)));
  }
  const changes = entryChanges(config, old, kept, (ship) => [
    ship.ship,
    ship.count,
    ship.side,
    ship.color,
  ]);
  if (added.length === 0) return changes;
  const last = lastOf(config, places);
  return [
    ...changes,
    last === undefined
      ? newLines(config, round, "ships_preset", roundLines("ships", { ships: added }))
      : linesBeside(config, last, "below", added.map(shipLine)),
  ];
}

/** `set 2 Gunboats for France` when that is all, and otherwise `change the ships`. */
function sayShips(
  old: readonly ShipLine[],
  { kept, added }: Match<ShipLine>,
  cover: Cover,
): string {
  const counted = old.flatMap((ship, index) => {
    const next = kept.get(index);
    return next?.ship === ship.ship && next.side === ship.side ? [{ ship, next }] : [];
  });
  const changed = [
    ...counted.filter(({ ship, next }) => next.count !== ship.count).map(({ next }) => next),
    ...added,
  ];
  const [one] = changed;
  if (one === undefined || changed.length > 1 || counted.length < old.length) {
    return "change the ships";
  }
  const ship = coveredName("ship", one.ship, cover);
  const side = coveredName("side", one.side, cover);
  return `set ${one.count} ${ship}${one.count === 1 ? "" : "s"} for ${side}`;
}
