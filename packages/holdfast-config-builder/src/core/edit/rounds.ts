/** The rotation: adding, copying, moving and removing whole rounds. */
import { newRoundId, readConfig, valueOf } from "../read";
import { coverOf } from "../secrets";
import type { Config, Doc, EditResult, Line, Round } from "../types";
import { coveredName, plural } from "../words";
import { writeRound } from "../write";
import {
  arrangeLines,
  BROKEN,
  changeLines,
  commentOf,
  resultOf,
  textAt,
  type WrittenLine,
} from "./text";
import { titleOf } from "./change";
import { roundOf, SAME } from "./work";

export { applyChange, planChange, type ChangePlan } from "./change";
export {
  COPYABLE_RULES,
  copyRules,
  planCopy,
  type CopyableRule,
  type CopyPlan,
} from "./copy-rules";

/** Adds rounds to the end of the file, written in full. */
export function addRounds(doc: Doc, rounds: readonly { map: string; mode: string }[]): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const [first] = rounds;
  if (first === undefined) return SAME;

  const { entry } = doc.files;
  const lines = config.lines.get(entry) ?? [];
  const written = rounds.flatMap(({ map, mode }, index) => [
    "",
    ...writeRound({ map_name: map, game_mode: mode }, config.rounds.length + index + 1),
  ]);
  const hasRoom = lines.length === 0 || lines.at(-1)?.kind === "blank";
  const next = changeLines(doc, [
    {
      kind: "insert",
      file: entry,
      before: lines.length,
      lines: hasRoom ? written.slice(1) : written,
    },
  ]);
  const added = rounds.map(() => ({ id: newRoundId() }));
  const name = coveredName("map", first.map, coverOf(config));
  const what = rounds.length === 1 ? name : plural(rounds.length, "map");
  return resultOf(
    doc,
    { ...next, rounds: [...doc.rounds, ...added] },
    `add ${what}`,
    added.map(({ id }) => id),
  );
}

/** Puts a copy right behind a round. */
export function duplicateRound(doc: Doc, id: string): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const round = roundOf(config, id);
  const { number, start, end } = round;
  const comment = hasOwnComments(config) && commentOf({ ...round, number: number + 1 });

  const next = arrangeLines(doc, (lines) => {
    const copy = lines.slice(start, end + 1);
    return [
      ...lines.slice(0, end + 1),
      ...gapFor(config, round, lines),
      ...(comment ? [{ text: comment, ending: copy[0]!.ending }] : []),
      ...copy,
      ...lines.slice(end + 1),
    ];
  });
  const copy = { ...doc.rounds[number - 1]!, id: newRoundId(), copyOf: id };
  const rounds = doc.rounds.toSpliced(number, 0, copy);
  return resultOf(doc, { ...next, rounds }, `duplicate ${titleOf(config, round)}`, [copy.id]);
}

/** Moves a round to a place in the rotation, counted from 1. */
export function moveRound(doc: Doc, id: string, to: number): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const round = roundOf(config, id);
  const { rounds } = config;
  const place = Math.max(1, Math.min(rounds.length, to));
  const inOrder = <T>(items: readonly T[]): readonly T[] =>
    items.toSpliced(round.number - 1, 1).toSpliced(place - 1, 0, items[round.number - 1]!);

  // What is between the rounds stays where it is, and so does the ending behind each of them.
  const next = arrangeLines(doc, (lines) => {
    const blocks = inOrder(rounds.map(({ from, end }) => lines.slice(from, end + 1)));
    return [
      ...lines.slice(0, rounds[0]?.from),
      ...blocks.flatMap((block, slot) => {
        const { end } = rounds[slot]!;
        const last = { text: block.at(-1)!.text, ending: lines[end]!.ending };
        return [...block.slice(0, -1), last, ...lines.slice(end + 1, rounds[slot + 1]?.from)];
      }),
    ];
  });
  const label = `move ${titleOf(config, round)} to position ${place}`;
  return resultOf(doc, { ...next, rounds: inOrder(doc.rounds) }, label, [id]);
}

export function removeRound(doc: Doc, id: string): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const round = roundOf(config, id);
  const [from, to] = spanWithGap(config, round);
  const next = arrangeLines(doc, (lines) => lines.toSpliced(from, to - from));
  const rounds = doc.rounds.filter((meta) => meta.id !== id);
  const title = titleOf(config, round);
  const name = hasName(round) ? `${title}, round ${round.number}` : title;
  return resultOf(doc, { ...next, rounds }, `remove ${name}`);
}

function hasName({ values }: Round): boolean {
  return valueOf(values.map_name) !== undefined;
}

/** Whether a round of this file has the comment that the builder writes. */
function hasOwnComments(config: Config): boolean {
  const file = config.doc.files.entry;
  return config.rounds.some((round) => {
    const written = commentOf(round);
    for (let line = round.from; line < round.start; line++) {
      if (textAt(config, { file, line }) === written) return true;
    }
    return false;
  });
}

// ── The empty lines around a round ──

function emptyLinesAbove(lines: readonly Line[], line: number): number {
  let from = line;
  while (from > 0 && lines[from - 1]?.kind === "blank") from--;
  return line - from;
}

function emptyLinesBelow(lines: readonly Line[], line: number): number {
  let to = line + 1;
  while (lines[to]?.kind === "blank") to++;
  return to - line - 1;
}

/** The empty lines that a copy of a round gets above it: those that the round itself has. */
function gapFor(
  { rounds }: Config,
  { from, start, end }: Round,
  lines: readonly Line[],
): readonly WrittenLine[] {
  const above = emptyLinesAbove(lines, from);
  if (above > 0 || from > 0) return lines.slice(from - above, from);
  // At the start of the file nothing is above it. The next round shows how far they are apart.
  return rounds.length > 1
    ? lines.slice(end + 1, end + 1 + emptyLinesBelow(lines, end))
    : [{ text: "", ending: lines[start]!.ending }];
}

/** The lines that leave with a round, up to the line behind the last one. */
function spanWithGap({ doc, lines: all }: Config, { from, end }: Round): [number, number] {
  const lines = all.get(doc.files.entry) ?? [];
  const above = emptyLinesAbove(lines, from);
  const below = emptyLinesBelow(lines, end);
  if (from === above) return [from, end + 1 + below];
  // A comment that isn't about this round must not end up right above the next one.
  const isHeading = lines[from - above - 1]?.kind === "comment";
  const next = lines[end + 1];
  return isHeading && next && below === 0 ? [from, end + 1] : [from - above, end + 1];
}
