import { ROUND_FIELDS, SERVER_FIELDS } from "../fields";
import { fileOf, whyUnwritable } from "../files";
import { byteOrderMarkOf, isSetting, joinLines, readLines, withoutByteOrderMark } from "../lines";
import { readConfig, sharedFileOf, valueOf } from "../read";
import type {
  Config,
  Doc,
  EditResult,
  Line,
  Place,
  PlacedLine,
  Round,
  SharedChoice,
} from "../types";
import { plural } from "../words";
import { roundComment, votingModes } from "../write";

/** One change of a file's text. All places are meant in the text before the change. */
export type LineChange =
  /** Only the value on that line. The blanks, what is behind the value and the ending stay. */
  | { readonly kind: "value"; readonly at: Place; readonly value: string }
  /** The whole line. Its ending stays. */
  | { readonly kind: "line"; readonly at: Place; readonly text: string }
  | { readonly kind: "remove"; readonly at: Place; readonly count?: number }
  /** New lines before a line. Each gets the ending of its neighbour. */
  | {
      readonly kind: "insert";
      readonly file: string;
      readonly before: number;
      readonly lines: readonly string[];
    };

/** A line as it goes back into a file. */
export type WrittenLine = Pick<Line, "text" | "ending">;

export const VOTING_MODES = "map_voting_gameplay_modes";

export const BROKEN: EditResult = {
  kind: "refused",
  why: "The rounds in this file can't be told apart. Fix it under Edit as text first.",
};

/** Changes lines and leaves every other byte as it is. */
export function changeLines(doc: Doc, changes: readonly LineChange[]): Doc {
  if (changes.length === 0) return doc;
  const files = doc.files.files.map((file) => {
    const own = changes.filter(
      (change) => (change.kind === "insert" ? change.file : change.at.file) === file.name,
    );
    return own.length === 0 ? file : { ...file, text: changeText(file.text, own) };
  });
  return { ...doc, files: { ...doc.files, files } };
}

function changeText(text: string, changes: readonly LineChange[]): string {
  const lines = readLines(text);
  const written = new Map<number, string>();
  const removed = new Set<number>();
  const added = new Map<number, string[]>();
  for (const change of changes) {
    if (change.kind === "insert") {
      const before = Math.min(change.before, lines.length);
      added.set(before, [...(added.get(before) ?? []), ...change.lines]);
      continue;
    }
    const { line: at } = change.at;
    const line = lines[at];
    if (line === undefined) throw new RangeError(`${change.at.file} has no line ${at + 1}.`);
    if (change.kind === "value") written.set(at, withValue(line, change.value));
    if (change.kind === "line") written.set(at, change.text);
    if (change.kind === "remove") {
      for (let gone = at; gone < at + (change.count ?? 1); gone++) removed.add(gone);
    }
  }

  const mark = byteOrderMarkOf(text);
  const withoutMark = (line: string) => (line.startsWith(mark) ? line.slice(mark.length) : line);
  const result: WrittenLine[] = [];
  for (let at = 0; at <= lines.length; at++) {
    const ending = (lines[at - 1] ?? lines[at])?.ending ?? "\n";
    for (const line of added.get(at) ?? []) result.push({ text: withoutMark(line), ending });
    const line = lines[at];
    if (line === undefined || removed.has(at)) continue;
    const next = written.get(at);
    const kept = next === undefined && at > 0 ? line.text : withoutMark(next ?? line.text);
    result.push({ text: kept, ending: line.ending });
  }
  return mark + joinLikeBefore(result, lines);
}

/** Puts lines together. A file that ended without a line ending goes on doing so. */
function joinLikeBefore(lines: readonly WrittenLine[], before: readonly Line[]): string {
  const usual = before.findLast(({ ending }) => ending !== "")?.ending ?? "\n";
  const result: { text: string; ending: Line["ending"] }[] = [];
  for (const { text, ending } of lines) {
    const above = result.at(-1);
    if (above) above.ending ||= usual;
    // Together with the ending above, an empty line would become one single line ending.
    const isLost = text === "" && ending === "\n" && above?.ending === "\r";
    result.push({ text, ending: isLost ? "\r" : ending });
  }
  const last = result.at(-1);
  if (last && before.at(-1)?.ending === "") last.ending = "";
  return joinLines(result);
}

/**
 * Moves, removes or adds whole lines of the main file. Each keeps its own ending, and a byte order
 * mark stays at the start of the file.
 */
export function arrangeLines(
  doc: Doc,
  arrange: (lines: readonly Line[]) => readonly WrittenLine[],
): Doc {
  const { entry } = doc.files;
  const files = doc.files.files.map((file) => {
    if (file.name !== entry) return file;
    const lines = readLines(withoutByteOrderMark(file.text));
    const text = joinLikeBefore(arrange(lines), lines);
    return { ...file, text: byteOrderMarkOf(file.text) + text };
  });
  return { ...doc, files: { ...doc.files, files } };
}

/** The text of a line with another value on it. */
export function withValue(line: Line, value: string): string {
  const head = line.text.slice(0, line.valueAt);
  const rest = line.text.slice(line.valueAt + line.value.length);
  if (line.value !== "") return head + value + rest;
  return `${head}${/[ \t]$/.test(head) ? "" : " "}${value}${rest === "" ? "" : " "}${rest}`;
}

/** Writes a new value in the manner of the old one: `french` → `prussian`, `TRUE` → `FALSE`. */
export function spelledLike(old: string, next: string): string {
  const letters = old.replace(/[^a-z]/gi, "");
  if (letters === "") return next;
  if (letters === letters.toLowerCase()) return next.toLowerCase();
  if (letters.length > 1 && letters === letters.toUpperCase()) return next.toUpperCase();
  return /^[A-Z][a-z]+$/.test(letters) ? next.charAt(0).toUpperCase() + next.slice(1) : next;
}

const namesIn = (fields: readonly { readonly settings: readonly string[] }[]) =>
  fields.flatMap((field) => field.settings);
const ROUND_ORDER = namesIn(ROUND_FIELDS);
const SERVER_ORDER = [...namesIn(SERVER_FIELDS), VOTING_MODES];

/** New lines for a setting, next to related ones in the main file. `round` is null for the server. */
export function newLines(
  config: Config,
  round: Round | null,
  setting: string,
  texts: readonly string[],
): LineChange {
  const file = config.doc.files.entry;
  const lines = config.lines.get(file) ?? [];
  const from = round === null ? 0 : round.start + 1;
  const to = round === null ? (config.rounds[0]?.from ?? lines.length) : round.end;
  const first = new Map<string, number>();
  const last = new Map<string, number>();
  for (let at = from; at < to; at++) {
    const line = lines[at];
    if (line?.kind !== "setting") continue;
    const name = line.key.toLowerCase();
    if (!first.has(name)) first.set(name, at);
    last.set(name, at);
  }

  const insert = (before: number, neighbour: number): LineChange => ({
    kind: "insert",
    file,
    before,
    lines: indentedLike(lines[neighbour], texts),
  });
  const order = round === null ? SERVER_ORDER : ROUND_ORDER;
  const place = order.indexOf(setting);
  const earlier = order.slice(0, place + 1).findLast((name) => last.has(name));
  if (earlier !== undefined) {
    const neighbour = last.get(earlier) ?? from;
    return insert(neighbour + 1, neighbour);
  }
  const later = order.slice(place + 1).find((name) => first.has(name));
  if (later !== undefined) {
    const neighbour = first.get(later) ?? to;
    let before = neighbour;
    if (later === "spawn_override") {
      // The comment above it says who uses the spawn point, so nothing comes between the two.
      while (before > from && lines[before - 1]?.kind === "comment") before--;
    }
    return insert(before, neighbour);
  }
  if (round !== null) return insert(from, round.start);
  let before = to;
  while (before > 0 && lines[before - 1]?.kind === "blank") before--;
  return insert(before, before - 1);
}

/** New lines directly above or below another one. */
export function linesBeside(
  config: Config,
  { file, line }: Place,
  side: "above" | "below",
  texts: readonly string[],
): LineChange {
  const lines = indentedLike(config.lines.get(file)?.[line], texts);
  return { kind: "insert", file, before: side === "above" ? line : line + 1, lines };
}

function indentedLike(line: Line | undefined, texts: readonly string[]): readonly string[] {
  const indent = indentOf(withoutByteOrderMark(line?.text ?? ""));
  return texts.map((text) => indent + text);
}

/** The blanks at the start of a line. */
export function indentOf(text: string): string {
  return /^[ \t]*/.exec(text)?.[0] ?? "";
}

/** The text of a line, without the byte order mark that the first one may have. */
export function textAt(config: Config, { file, line }: Place): string {
  return withoutByteOrderMark(config.lines.get(file)?.[line]?.text ?? "");
}

/**
 * Does an edit that may be in a shared file, and is the one place that decides what happens then.
 * `files` are those that the edit changes, and `round` is null for the whole server. `edit` works
 * everything out again from the `doc` that it gets, because lines move when a round gets its own copy
 * of a shared file. For its label it gets `in round 2 only` and `round 2`.
 */
export function sharedOr(
  doc: Doc,
  round: string | null,
  files: readonly string[],
  shared: SharedChoice | undefined,
  edit: (doc: Doc, where: string, who: string) => EditResult,
): EditResult {
  const config = readConfig(doc);
  const own = config.rounds.find(({ id }) => id === round);
  const who = own === undefined ? "the server" : `round ${own.number}`;
  const others = [...new Set(files)].filter((name) => name !== doc.files.entry);
  if (others.length === 0) return edit(doc, `in ${who}`, who);

  const readers = config.rounds.filter(({ lines }) =>
    lines.some(({ file }) => others.includes(file)),
  );
  if (shared === undefined) {
    const rounds = own === undefined ? [] : readers.map(({ number }) => number);
    return { kind: "ask", files: others, rounds };
  }
  if (shared === "here") {
    return edit(withOwnCopy(config, own ?? null, others), `in ${who} only`, who);
  }
  const all = plural(readers.length, "round");
  const result = edit(doc, `in ${all}`, all);
  return result.kind === "done" ? { ...result, touched: readers.map(({ id }) => id) } : result;
}

/** Puts the text of shared files in the place of the lines that import them. A note there stays. */
function withOwnCopy(
  { doc, lines, rounds }: Config,
  round: Round | null,
  files: readonly string[],
): Doc {
  const file = doc.files.entry;
  const main = lines.get(file) ?? [];
  const to = round?.end ?? rounds[0]?.from ?? main.length;
  const changes: LineChange[] = [];
  for (let line = round?.start ?? 0; line < to; line++) {
    const content = main[line];
    if (content?.kind !== "import") continue;
    const name = sharedFileOf(doc.files, content.value)?.name;
    if (name === undefined || !files.includes(name)) continue;
    const own = (lines.get(name) ?? []).map(({ text }, index) =>
      index === 0 ? withoutByteOrderMark(text) : text,
    );
    const note = content.tail === "" ? [] : [content.tail];
    changes.push({ kind: "remove", at: { file, line } });
    changes.push({ kind: "insert", file, before: line, lines: [...note, ...own] });
  }
  return changeLines(doc, changes);
}

/**
 * What an edit came to. The comments and the list of modes that the builder wrote follow it here,
 * so no edit can forget them.
 */
export function resultOf(
  before: Doc,
  edited: Doc,
  label: string,
  touched: readonly string[] = [],
): EditResult {
  const doc = followed(before, edited);
  const changed = doc.files.files.filter(
    ({ name, text }) => fileOf(before.files, name)?.text !== text,
  );
  if (changed.length === 0) return { kind: "same" };
  const [why] = changed.flatMap((file) => whyUnwritable(file, file.text) ?? []);
  if (why !== undefined) return { kind: "refused", why };
  return { kind: "done", doc, label, touched };
}

function followed(before: Doc, edited: Doc): Doc {
  const old = readConfig(before);
  const now = readConfig(edited);
  const file = edited.files.entry;
  const changes: LineChange[] = [];

  for (const round of now.rounds) {
    const was = old.rounds.find(({ id }) => id === round.id);
    const text = commentOf(round);
    const written = was && commentOf(was);
    if (!text || !written || text === written) continue;
    for (let line = round.from; line < round.start; line++) {
      if (textAt(now, { file, line }) !== written) continue;
      changes.push({ kind: "line", at: { file, line }, text });
    }
  }

  const line = votingModesIn(now);
  const modes = modesOf(now);
  if (line && modes) {
    const { value } = line.content;
    const wasAll = sameModes(value, modesOf(old));
    if (wasAll && !sameModes(value, modes)) {
      // A mode that comes back finds the list in the order that somebody gave it.
      const swapped = edited.rounds
        .flatMap((round) => round.swapped ?? [])
        .find(
          (swap) => swap.key === VOTING_MODES && swap.now === value && sameModes(swap.was, modes),
        );
      changes.push({ kind: "value", at: line, value: swapped?.was ?? spelledLike(value, modes) });
    }
  }
  return changes.length === 0 ? edited : changeLines(edited, changes);
}

/** The comment that the builder writes above a round, if everything in it can be told. */
export function commentOf({ number, values }: Round): string | undefined {
  const map = valueOf(values.map_name);
  const attacker = valueOf(values.faction_attacking);
  return map && attacker && roundComment(number, map, attacker);
}

/** The line that lists the modes for the vote, if the main file has it once and it is clear. */
export function votingModesIn({ doc, serverLines }: Config): PlacedLine | undefined {
  const [line, ...others] = serverLines.filter(({ content }) => isSetting(content, VOTING_MODES));
  const isClear = others.length === 0 && line?.content.tail === "";
  return isClear && line.file === doc.files.entry ? line : undefined;
}

/** The modes of the rotation as the builder lists them, if all of them can be told. */
export function modesOf({ rounds }: Config): string | undefined {
  const modes = rounds.map(({ values }) => valueOf(values.game_mode));
  return modes.every((mode) => mode !== undefined) ? votingModes(modes) : undefined;
}

/** Whether two lists have the same modes. Their order says nothing. */
export function sameModes(one: string, other: string | undefined): boolean {
  const sorted = (modes: string) =>
    modes
      .toLowerCase()
      .split(/[ \t]+/)
      .sort()
      .join(" ");
  return other !== undefined && sorted(one) === sorted(other);
}
