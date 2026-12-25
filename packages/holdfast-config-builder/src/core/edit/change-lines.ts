/** Does to the text what another map or mode needs, and keeps what it takes to go back. */
import { modeOf } from "../data/game";
import { MODE_RULES, NAMED_FIELDS, ROUND_FIELDS } from "../fields";
import { readLines } from "../lines";
import { readConfig, valueOf } from "../read";
import type { AsideLine, Config, Doc, RoundMeta, SwappedValue } from "../types";
import { completeRound, roundLines } from "../write";
import { canUse, hasNoShips, nameIn, settingOn, swapOf, type Work } from "./change-work";
import {
  arrangeLines,
  changeLines,
  newLines,
  VOTING_MODES,
  votingModesIn,
  type LineChange,
} from "./text";
import { roundOf, setValue } from "./work";

/** `id` is the round that is edited. The others are there because they read the same shared line. */
export function changeRounds(doc: Doc, id: string, works: readonly Work[]): Doc {
  // From the last round to the first, so that the lines above stay where they are.
  const arranged = works.toReversed().reduce(moveRules, doc);
  const config = readConfig(arranged);
  const changes = works.flatMap((work) => [
    ...valueChanges(config, work, work.round.id === id),
    ...newRules(config, work),
  ]);
  return changeLines(arranged, changes);
}

function valueChanges(config: Config, work: Work, isEdited: boolean): readonly LineChange[] {
  const round = roundOf(config, work.round.id);
  return work.values.flatMap(([field, value]) => {
    const current = round.values[field];
    if (current.state === "set" && current.shared !== null && !isEdited) return [];
    const [at] = current.state === "set" ? current.places : [];
    const before = swapOf(work.meta, field, current)?.was;
    return at !== undefined && before !== undefined && nameIn(field, before) === value
      ? [{ kind: "value", at, value: before }]
      : setValue(config, round, field, current, value);
  });
}

function newRules(config: Config, { round, mode, added }: Work): readonly LineChange[] {
  const defaults = completeRound({ map_name: "", game_mode: mode ?? "" });
  const fields = added.flatMap((rule) => rule.fields);
  return ROUND_FIELDS.filter(({ id }) => fields.includes(id)).map(({ id, settings }) =>
    newLines(config, roundOf(config, round.id), settings[0] ?? id, roundLines(id, defaults)),
  );
}

/** Takes the lines out that the new mode doesn't use, and puts those back that it does. */
function moveRules(doc: Doc, work: Work): Doc {
  const { round, returning } = work;
  const gone = linesLeaving(doc, work);
  return arrangeLines(doc, (lines) => {
    const own = lines
      .slice(round.start, round.end)
      .filter((_, at) => !gone.includes(round.start + at));
    for (const { raw, above } of returning) {
      const place = placeBelow(
        above,
        own.map(({ text }) => text),
      );
      own.splice(place, 0, ...readLines(raw));
    }
    return [...lines.slice(0, round.start), ...own, ...lines.slice(round.end)];
  });
}

/** Lines in a shared file stay there, because other rounds and other configs read them. */
function linesLeaving(doc: Doc, { round, leaving }: Work): readonly number[] {
  const places = leaving.flatMap((field) => {
    const value = round.values[field];
    return value.state === "set" ? value.places : [];
  });
  return places
    .filter(({ file }) => file === doc.files.entry)
    .map(({ line }) => line)
    .sort((a, b) => a - b);
}

/** Where a line goes that stood below others: behind the nearest of them that is still there. */
function placeBelow(above: readonly string[], lines: readonly string[]): number {
  for (let at = above.length - 1; at > 0; at--) {
    const stood = above.slice(0, at + 1);
    const found = [findLast(stood, lines, (line) => line), findLast(stood, lines, settingOn)];
    const place = found.find((index) => index >= 0);
    if (place !== undefined) return place + 1;
  }
  return 1;
}

/**
 * Finds the last of some lines in others. When the same line is there more than once, it is the one
 * with the same number.
 */
function findLast(
  stood: readonly string[],
  lines: readonly string[],
  wordsOf: (line: string) => string | undefined,
): number {
  const wanted = wordsOf(stood.at(-1) ?? "");
  if (wanted === undefined) return -1;
  let left = stood.filter((line) => wordsOf(line) === wanted).length;
  return lines.findIndex((line) => wordsOf(line) === wanted && --left === 0);
}

// ── Going back ──

/** Keeps what it takes to go back to the old map and mode without losing a byte. */
export function remember(before: Config, works: readonly Work[], doc: Doc): Doc {
  const after = readConfig(doc);
  const rounds = doc.rounds.map((meta) => {
    const work = works.find(({ round }) => round.id === meta.id);
    if (work === undefined) return meta;
    const mode = valueOf(work.round.values.game_mode);
    const values = swappedValues(meta, valuesIn(before, meta.id), valuesIn(after, meta.id), mode);
    if (!work.hasNewMode) return { ...meta, swapped: values };
    // Sides only wait for their round to come back from the sea. Later ones were chosen on land.
    const isAtSea = modeOf(work.mode ?? "")?.isSea;
    const swapped = values.filter(({ key }) => isAtSea || !key.startsWith("faction_"));
    const aside = asideAfter(before, work);
    return { ...meta, swapped, aside, without: gapsAfter(work), unused: unusedAfter(work) };
  });
  return { ...doc, rounds };
}

function asideAfter({ doc, lines: all }: Config, work: Work): readonly AsideLine[] {
  const { round, meta, returning } = work;
  const lines = all.get(doc.files.entry) ?? [];
  const gone = linesLeaving(doc, work).map((at) => ({
    raw: lines[at]!.text + lines[at]!.ending,
    above: lines.slice(round.start, at).map(({ text }) => text),
  }));
  const settings = new Set(gone.map(({ raw }) => settingOn(raw)));
  const others = (meta.aside ?? []).filter(
    (line) => !returning.includes(line) && !settings.has(settingOn(line.raw)),
  );
  return [...gone, ...others];
}

/** The rules that the old mode could have had and that the round didn't set. */
function gapsAfter({ round, meta }: Work): NonNullable<RoundMeta["without"]> {
  const mode = valueOf(round.values.game_mode);
  const others = (meta.without ?? []).filter((gap) => gap.mode !== mode);
  if (mode === undefined) return others;
  const gaps = MODE_RULES.flatMap(({ isNeeded, fields }) => {
    const [field] = fields;
    const isUnset = fields.every((field) => round.values[field].state === "unset");
    return field && isNeeded && isUnset && canUse(round, mode, field) ? [{ mode, field }] : [];
  });
  return [...others, ...gaps];
}

/** The rules and sides that the old mode doesn't use and that the round had all the same. */
function unusedAfter({ round, meta }: Work): NonNullable<RoundMeta["unused"]> {
  const mode = valueOf(round.values.game_mode);
  const others = (meta.unused ?? []).filter((rule) => rule.mode !== mode);
  if (mode === undefined) return others;
  const fields = MODE_RULES.flatMap(({ fields }) => fields).filter(
    (field) => round.values[field].state === "set" && !canUse(round, mode, field),
  );
  const sides = (["faction_attacking", "faction_defending"] as const).filter(
    (field) => modeOf(mode)?.isSea && hasNoShips(valueOf(round.values[field])),
  );
  return [...others, ...[...fields, ...sides].map((field) => ({ mode, field }))];
}

/** The values, as written, that change together with a map or a mode. */
function valuesIn(config: Config, id: string): ReadonlyMap<string, string> {
  const { values } = roundOf(config, id);
  const raws = new Map<string, string>();
  for (const field of NAMED_FIELDS) {
    const value = values[field];
    if (value.state === "set") raws.set(field, value.raw);
  }
  const modes = votingModesIn(config);
  if (modes) raws.set(VOTING_MODES, modes.content.value);
  return raws;
}

function swappedValues(
  { swapped = [] }: RoundMeta,
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
  mode: string | undefined,
): readonly SwappedValue[] {
  return [...NAMED_FIELDS, VOTING_MODES].flatMap((key) => {
    const old = swapped.find((swap) => swap.key === key);
    const [was, now] = [before.get(key), after.get(key)];
    if (was === undefined || now === undefined || was === now) return old ? [old] : [];
    // After several changes in a row, the first value is the one that somebody wrote.
    const first = old?.now === was ? old : { was, ...(key === "map_name" && { mode }) };
    return first.was === now ? [] : [{ ...first, key, now }];
  });
}
