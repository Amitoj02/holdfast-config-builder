import { matchLines } from "./diff";
import { commentOf } from "./edit/text";
import { MODE_RULES, ROUND_FIELDS } from "./fields";
import { readLines } from "./lines";
import { valueOf } from "./read";
import type { Config, Line, Round } from "./types";
import { writeRound } from "./write";

/**
 * Finds the rounds of one text in another, for giving them the same ids. For each round of `after`,
 * the index of the round in `before` that it is, or null for a new one.
 */
export function matchRounds(before: Config, after: Config): readonly (number | null)[] {
  const old = before.rounds.map((round) => looksOf(before, round));
  const rounds = after.rounds.map((round) => looksOf(after, round));
  const matches: (number | null)[] = rounds.map(() => null);
  const free = new Set(old.keys());
  const match = (at: number, found: number) => {
    matches[at] = found;
    free.delete(found);
  };
  const differing = (at: number, found: number) =>
    countDiffering(old[found]!.lines, rounds[at]!.lines);

  /** Matches the rounds that can be the same. Those that differ in the fewest lines come first. */
  const matchMost = (testFor: (at: number) => (found: number, isBetween: boolean) => boolean) => {
    const known = matches.flatMap((was, now) => (was === null ? [] : [{ now, was }]));
    const pairs = [...rounds.keys()].flatMap((at) => {
      if (matches[at] !== null) return [];
      // The next known rounds before and behind this one, each with its place now and its old one.
      const before = known.findLast(({ now }) => now < at) ?? { now: -1, was: -1 };
      const behind = known.find(({ now }) => now > at) ?? { now: rounds.length, was: old.length };
      /** Where this round was if it moved together with one of them. */
      const near = [before, behind].map(({ now, was }) => was + at - now);
      const canBe = testFor(at);
      return [...free]
        .filter((found) => canBe(found, before.was < found && found < behind.was))
        .map((found) => {
          return { at, found, cost: differing(at, found) - (near.includes(found) ? 0.5 : 0) };
        });
    });
    for (const { at, found } of pairs.sort((a, b) => a.cost - b.cost)) {
      if (matches[at] === null && free.has(found)) match(at, found);
    }
  };

  const sameText = matchLines(
    old.map(({ text }) => text),
    rounds.map(({ text }) => text),
  );
  for (const [at, found] of sameText.entries()) {
    if (found !== null) match(at, found);
  }
  // A rotation often has a map more than once, so the lines say which of them it is.
  matchMost((at) => (found) => old[found]!.map === rounds[at]!.map);
  // One that got another map is still between the same rounds, and hardly anything else changed.
  // Many rounds have the same usual lines, so one that is nearer to those is new.
  matchMost((at) => {
    const { rest } = rounds[at]!;
    const most = Math.min(2, countDiffering(usualRest(after.rounds[at]!), rest));
    return (found, isBetween) => isBetween && countDiffering(old[found]!.rest, rest) <= most;
  });

  /**
   * Whether two rounds on one map are rather the other way round, because less has to be told then.
   * A round that got the text of its twin only looks as if the two had changed places.
   */
  const isOtherWay = (first: number, second: number) => {
    const places = [matches[first]!, matches[second]!];
    const [low, high] = places.toSorted((a, b) => a - b) as [number, number];
    const between = matches.slice(first + 1, second);
    if (old[low]!.map !== old[high]!.map) return false;
    if (between.some((was) => was !== null && (was < low || high < was))) return false;
    const stayed = differing(first, low) + differing(second, high);
    // Having moved is told as well, and so counts as one line.
    const moved = differing(first, high) + differing(second, low) + 1;
    const isExchange =
      rounds[first]!.inner === old[high]!.inner && rounds[second]!.inner === old[low]!.inner;
    const haveMoved = moved < stayed || (moved === stayed && isExchange);
    return places[0] !== (haveMoved ? high : low);
  };
  for (const map of new Set(rounds.map((round) => round.map))) {
    const twins = [...rounds.keys()].filter(
      (at) => rounds[at]!.map === map && matches[at] !== null,
    );
    for (const last of twins.keys()) {
      for (let at = last; at > 0; at--) {
        const [first, second] = [twins[at - 1]!, twins[at]!];
        if (!isOtherWay(first, second)) break;
        [matches[first], matches[second]] = [matches[second]!, matches[first]!];
      }
    }
  }
  return matches;
}

/** The settings that another map can change, because they go with the map or with its mode. */
const MAP_SETTINGS: readonly string[] = [
  "map_name",
  "game_mode",
  ...MODE_RULES.flatMap(({ fields }) => fields).flatMap(
    (field) => ROUND_FIELDS.find(({ id }) => id === field)!.settings,
  ),
];

function looksOf(config: Config, round: Round) {
  const main = config.lines.get(config.doc.files.entry)!;
  // The comment that follows its round says nothing about it.
  const above = main
    .slice(round.from, round.start)
    .filter(({ text }) => text.trim() !== commentOf(round));
  // Many people number their rounds or write when they start. That goes with the place, so a round
  // that moved has other numbers above it.
  const unnumbered = above.map((line) => ({ ...line, text: line.text.replace(/\d+/g, "") }));
  const inner = main.slice(round.start, round.end + 1);
  const { map_name, game_mode } = round.values;
  return {
    /** What the main file says, with and without the comments above it. */
    text: joined([...above, ...inner]),
    inner: joined(inner),
    lines: byName([...unnumbered, ...inner]),
    /** The map together with the mode. */
    map: `${valueOf(map_name) ?? ""} ${valueOf(game_mode) ?? ""}`.toLowerCase(),
    /** What another map leaves as it is, also in shared files. */
    rest: byName([...unnumbered, ...round.lines.map(({ content }) => content)], MAP_SETTINGS),
  };
}

/** What a new round on the same map would have in `rest`. */
function usualRest({ values, number }: Round): LinesByName {
  const [map_name = "", game_mode = ""] = [valueOf(values.map_name), valueOf(values.game_mode)];
  const [, ...lines] = writeRound({ map_name, game_mode }, number);
  return byName(readLines(lines.join("\n")), MAP_SETTINGS);
}

function joined(lines: readonly Line[]): string {
  return lines.map(({ text }) => text).join("\n");
}

/** Lines by the name of their setting. */
type LinesByName = ReadonlyMap<string, ReadonlySet<string>>;

/** The defenders are left out, so that sides that were swapped count once. */
function byName(lines: readonly Line[], without: readonly string[] = []): LinesByName {
  const skipped = ["!map_rotation", "faction_defending", ...without];
  const names = new Map<string, Set<string>>();
  for (const { kind, key, text } of lines) {
    const name = key.toLowerCase();
    if (kind === "blank" || skipped.includes(name)) continue;
    names.set(name, (names.get(name) ?? new Set()).add(text));
  }
  return names;
}

/** How many lines differ. One with another value counts once. */
function countDiffering(one: LinesByName, other: LinesByName): number {
  const none = new Set<string>();
  return [...new Set([...one.keys(), ...other.keys()])].reduce((count, name) => {
    const [mine, theirs] = [one.get(name) ?? none, other.get(name) ?? none];
    const common = [...mine].filter((line) => theirs.has(line)).length;
    return count + Math.max(mine.size, theirs.size) - common;
  }, 0);
}
