import { matchLines } from "./diff";
import { refused, SAME } from "./edit/work";
import { fileOf, whyUnwritable, type ConfigFiles } from "./files";
import { byteOrderMarkOf, joinLines, readLines, withoutByteOrderMark } from "./lines";
import { matchRounds } from "./match-rounds";
import { openDoc, readConfig, textOf } from "./read";
import { hiddenPartsOf, replaceParts, secretIn } from "./secret-parts";
import type { Doc, EditResult, Line, Round } from "./types";

const STAND_IN = /\(hidden-(\d+)\)/g;

/** A secret that the text shows as `(hidden-1)`. */
interface Hidden {
  readonly value: string;
  /** Where it may stand. Nobody can see what it is, so it must not end up in the server's name. */
  readonly spot: Spot;
}

interface Spot {
  readonly isSetting: boolean;
  /** The setting whose whole value it is, or how the line starts that it stands in. */
  readonly name: string;
  /** The line does something, so what stands in it may reach the players. */
  readonly isOn: boolean;
}

/** One place of a typed or shown line where `(hidden-1)` stands. */
interface StandIn {
  readonly text: string;
  readonly number: number;
  readonly at: number;
}

interface Shown {
  readonly lines: readonly { readonly text: string; readonly ending: Line["ending"] }[];
  /** By their number. */
  readonly secrets: ReadonlyMap<number, Hidden>;
  /** Numbers that the file itself has in a text like `(hidden-1)`. */
  readonly taken: ReadonlySet<number>;
}

/** A file as text to type in, with `(hidden-1)` in place of every secret. */
export function editableText(doc: Doc, file: string): string {
  const { lines } = show(doc, file);
  return lines.map(({ text, ending }) => text + (ending && "\n")).join("");
}

/** Puts text from {@link editableText} back, as one edit. Line endings and secrets stay. */
export function editText(doc: Doc, file: string, text: string): EditResult {
  const old = fileOf(doc.files, file);
  if (old === undefined) return refused(`${file} isn't here, so its text can't be changed.`);
  const shown = show(doc, file);
  const typed = text.split(/\r\n|\r|\n/);
  const isClosed = typed.at(-1) === "";
  if (isClosed) typed.pop();

  const written: string[] = [];
  for (const [at, line] of typed.entries()) {
    const wrong = whyWrong(line, shown) ?? whyUnwritable(old, line);
    if (wrong !== null) return refused(`Line ${at + 1}: ${wrong}`);
    written.push(withSecrets(line, shown));
  }
  const endings = endingsFor(shown.lines, typed, isClosed);
  const lines = written.map((line, at) => ({ text: line, ending: endings[at]! }));
  const next = byteOrderMarkOf(old.text) + joinLines(lines);
  if (next === old.text) return SAME;

  const files = doc.files.files.map((each) => (each === old ? { ...old, text: next } : each));
  return {
    kind: "done",
    ...withRounds(doc, { ...doc.files, files }),
    label: `edit ${file} as text`,
  };
}

// ── Secrets ──

function show({ files, oldSecrets }: Doc, name: string): Shown {
  const lines = readLines(fileOf(files, name)?.text ?? "").map(({ text, ending }) => ({
    text,
    ending,
    parts: hiddenPartsOf(text, files, oldSecrets),
  }));
  const taken = new Set(
    lines
      .flatMap(({ text, parts }) => standInsOf(replaceParts(text, parts, () => "")))
      .map((standIn) => standIn.number),
  );

  const secrets = new Map<number, Hidden>();
  let number = 0;
  const shown = lines.map(({ text, ending, parts }, at) => {
    const values = new Map<number, string>();
    const line = replaceParts(text, parts, (value) => {
      do number++;
      while (taken.has(number));
      values.set(number, value);
      return `(hidden-${number})`;
    });
    for (const standIn of standInsOf(line)) {
      const value = values.get(standIn.number);
      if (value !== undefined) secrets.set(standIn.number, { value, spot: spotOf(line, standIn) });
    }
    return { text: at === 0 ? withoutByteOrderMark(line) : line, ending };
  });
  return { lines: shown, secrets, taken };
}

function standInsOf(line: string): readonly StandIn[] {
  return Array.from(line.matchAll(STAND_IN), ({ 0: text, 1: number, index }) => ({
    text,
    number: Number(number),
    at: index,
  }));
}

function spotOf(line: string, { text, at }: StandIn): Spot {
  const isOn = !/^\s*(?:#|\/\/)/.test(line);
  const secret = secretIn(line);
  if (secret?.setting && secret.value === text) {
    return { isSetting: true, name: secret.setting, isOn };
  }
  const withoutLead = (part: string) => part.replace(/^[\s#/]+/, "");
  // In the address of a webhook, the secrets come behind the first slash.
  const [word = ""] = withoutLead(line).split(/[\s/]/, 1);
  // Every console command starts with `rc`, so for those all that stands before the secret counts.
  const name = word.toLowerCase() === "rc" ? withoutLead(line.slice(0, at)) : word;
  return { isSetting: false, name: name.toLowerCase(), isOn };
}

/** Why the secrets of a typed line can't stand there. Never says what they are. */
function whyWrong(line: string, { secrets, taken }: Shown): string | null {
  for (const standIn of standInsOf(line)) {
    const { number } = standIn;
    if (taken.has(number)) continue;
    const spot = secrets.get(number)?.spot;
    if (spot === undefined) return `This file has no (hidden-${number}). Type the value instead.`;
    const { isSetting, name, isOn } = spotOf(line, standIn);
    const isPublished = isOn && !spot.isOn && !isSetting;
    if (isSetting === spot.isSetting && name === spot.name && !isPublished) continue;
    const place = spot.isSetting
      ? `can only stand behind ${spot.name}, with nothing after it`
      : `can only stay in the line that it was in${spot.isOn ? "" : ", switched off"}`;
    return `(hidden-${number}) ${place}. Type the value instead.`;
  }
  return null;
}

function withSecrets(line: string, { secrets, taken }: Shown): string {
  return line.replace(STAND_IN, (standIn, digits: string) => {
    const number = Number(digits);
    return taken.has(number) ? standIn : (secrets.get(number)?.value ?? standIn);
  });
}

// ── Line endings ──

/**
 * A text box makes every line ending the same. Lines that are still there get their own back, one
 * that was changed that of the line in its place, and a new one that of the line above it.
 */
function endingsFor(
  old: Shown["lines"],
  typed: readonly string[],
  isClosed: boolean,
): readonly Line["ending"][] {
  const matches = matchLines(
    old.map(({ text }) => text),
    typed,
  );
  const stays = new Set(matches);
  const endings: Line["ending"][] = [];
  let next = 0;
  let above = old.find(({ ending }) => ending !== "")?.ending ?? "\n";
  for (const [at, text] of typed.entries()) {
    const match = matches[at] ?? (stays.has(next) ? null : next);
    if (match !== null) next = match + 1;
    let ending = (match === null ? undefined : old[match])?.ending || above;
    // Together with the ending above, an empty line would become one single line ending.
    if (text === "" && ending === "\n" && endings.at(-1) === "\r") ending = "\r";
    endings.push(ending);
    above = ending;
  }

  // The last line has no ending when it had none before, or when it is still there and lost it.
  const isSameEnd = matches.at(-1) === old.length - 1;
  if (!isClosed && (isSameEnd || !old.at(-1)?.ending)) endings.splice(-1, 1, "");
  return endings;
}

// ── Rounds ──

/** The changed files, with the ids that the rounds had before. */
function withRounds(doc: Doc, files: ConfigFiles): { doc: Doc; touched: readonly string[] } {
  const before = readConfig(doc);
  const opened = openDoc(files);
  const matches = matchRounds(before, readConfig(opened));
  const rounds = opened.rounds.map((round, at) => doc.rounds[matches[at] ?? -1] ?? round);
  const next = { ...doc, files, rounds };
  const isTouched = (round: Round, at: number) => {
    const old = before.rounds[matches[at] ?? -1];
    return old === undefined || textOf(old) !== textOf(round);
  };
  const touched = readConfig(next).rounds.filter(isTouched);
  return { doc: next, touched: touched.map(({ id }) => id) };
}
