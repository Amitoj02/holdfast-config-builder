/** What is worth knowing about files before they are opened, in plain words. */
import { findProblems } from "../../core/checks";
import type { ConfigFiles } from "../../core/files";
import { openDoc, readConfig, sharedFileOf } from "../../core/read";
import { coverOf, secretPartsOf } from "../../core/secrets";
import type { Config, KeptLines, Line, PlacedLine, Problem, Round } from "../../core/types";
import { capital, keptLinesOf, list, plural, serverKeptLinesOf } from "../../core/words";

/** More than these are left to the review. */
const MOST_PROBLEMS = 5;

/** Lines of the file, without secrets, and what is to say about them. */
export interface Finding {
  readonly code: readonly string[];
  readonly text: string;
}

export interface Findings {
  readonly config: Config;
  /** Shared files that are not there. */
  readonly missing: readonly string[];
  /** Who reads them: `Rounds 1, 2 and 3 read`. */
  readonly readers: string;
  /** Why the rounds can't be told apart. */
  readonly broken: Problem | undefined;
  readonly kept: readonly Finding[];
  readonly worthALook: readonly Finding[];
  /** Problems beyond these. */
  readonly more: number;
  /** Something is in the files that the editor can't show in full. */
  readonly isOdd: boolean;
}

export function findingsIn(files: ConfigFiles): Findings {
  const config = readConfig(openDoc(files));
  const { missing } = config;
  const problems = findProblems(config);
  const others = problems.filter(({ id }) => !/^(?:missing|broken|unknown|misplaced):/.test(id));
  const { unknown, misplaced, plain, off } = keptIn(config);
  return {
    config,
    missing,
    readers: sayReaders(config, importsOf(missing)),
    broken: problems.find(({ id }) => id.startsWith("broken:")),
    kept: [
      ...sayUnknown(config, unknown),
      ...sayMisplaced(config, misplaced),
      ...sayPlain(plain),
      ...sayCount(linesOf(off), "switched-off line"),
      ...sayComments(config),
      ...saySecrets(config),
    ],
    worthALook: others.slice(0, MOST_PROBLEMS).map((problem) => sayProblem(config, problem)),
    more: Math.max(0, others.length - MOST_PROBLEMS),
    isOdd:
      missing.length > 0 ||
      config.broken !== null ||
      unknown.length + misplaced.length + plain.length > 0 ||
      problems.some(({ id }) => id.startsWith("unclear:")),
  };
}

/** Who has one of these lines: `Rounds 1, 2 and 3 read`, `The whole server reads`. */
export function sayReaders(config: Config, isTheirs: (line: PlacedLine) => boolean): string {
  const rounds = config.rounds.filter(({ lines }) => lines.some(isTheirs));
  const isWhole = config.serverLines.some(isTheirs);
  if (rounds.length === 0) return "The whole server reads";
  const isMany = rounds.length > 1;
  const which = `${isWhole ? "The whole server and round" : "Round"}${isMany ? "s" : ""}`;
  const numbers = list(rounds.map(({ number }) => String(number)));
  return `${which} ${numbers} ${isWhole || isMany ? "read" : "reads"}`;
}

/** The lines that import these files. Lines can write the same path in different ways. */
function importsOf(paths: readonly string[]): (line: PlacedLine) => boolean {
  const files = { entry: "", files: paths.map((name) => ({ name, text: "" })) };
  return ({ content: { kind, value } }) =>
    kind === "import" && sharedFileOf(files, value) !== undefined;
}

// ── Lines that stay as they are ──

/** Every line without a control, once. A shared file that three rounds read is still one file. */
function keptIn(config: Config): Record<"unknown" | "misplaced" | "plain" | "off", KeptLines[]> {
  const seen = new Set<Line>();
  const lines = config.rounds
    .flatMap((round) => round.lines)
    .filter(({ content }) => !seen.has(content) && seen.add(content));
  const ofServer = serverKeptLinesOf(config);
  const all = [...ofServer, ...keptLinesOf({ lines }, config)];
  // Counted together, wherever they stand.
  const { entry } = config.doc.files;
  const asOne = lines.map((line) => ({ ...line, file: entry }));
  return {
    unknown: all.filter(({ isUnknown }) => isUnknown),
    misplaced: all.filter(({ isMisplaced }) => isMisplaced),
    off: all.filter(({ kind }) => kind === "off"),
    plain: [...ofServer, ...keptLinesOf({ lines: asOne }, config)].filter(
      ({ kind, isUnknown, isMisplaced }) => kind === "rule" && !isUnknown && !isMisplaced,
    ),
  };
}

const linesOf = (entries: readonly KeptLines[]) => entries.flatMap(({ code }) => code);

function sayUnknown(config: Config, entries: readonly KeptLines[]): readonly Finding[] {
  const code = linesOf(entries);
  if (code.length === 0) return [];
  const what =
    code.length === 1
      ? "The builder doesn't recognise this line, so it stays in its place and can't be checked."
      : `The builder doesn't recognise these ${code.length} lines, so they stay in their places and can't be checked.`;
  return [{ code: code.slice(0, 1), text: `${whereIs(config, entries)}. ${what}` }];
}

function sayMisplaced(config: Config, entries: readonly KeptLines[]): readonly Finding[] {
  const code = linesOf(entries);
  if (code.length === 0) return [];
  const what =
    code.length === 1
      ? "This line is in a part of the file where it doesn't belong. It stays there, and what the server makes of it is not documented."
      : `${code.length} lines are in a part of the file where they don't belong. They stay there, and what the server makes of them is not documented.`;
  return [{ code: code.slice(0, 1), text: `${whereIs(config, entries)}. ${what}` }];
}

function sayPlain(entries: readonly KeptLines[]): readonly Finding[] {
  const [most] = entries.toSorted((a, b) => b.code.length - a.code.length);
  if (most === undefined) return [];
  // The server settings can have the same kind as the rounds.
  const labels = [...new Set(entries.map(({ label }) => label))];
  const what =
    linesOf(entries).length === 1
      ? "The builder has no control for it yet. It stays exactly as written, in the same place."
      : "The builder has no control for these yet. They stay exactly as written, in the same place.";
  return [{ code: most.code.slice(0, 1), text: `${capital(list(labels))}. ${what}` }];
}

function sayCount(code: readonly string[], one: string): readonly Finding[] {
  if (code.length === 0) return [];
  const isOne = code.length === 1;
  const text = `${plural(code.length, one)} ${isOne ? "stays where it is" : "stay where they are"}.`;
  return [{ code: code.slice(0, 1), text }];
}

function sayComments(config: Config): readonly Finding[] {
  const comments = [...config.lines.values()]
    .flat()
    .filter(({ kind, isOff }) => kind === "comment" && !isOff);
  const code = comments.map(({ text }) => coverOf(config)(text.trim()));
  return sayCount(code, "comment");
}

function saySecrets(config: Config): readonly Finding[] {
  const lines = [...config.lines.values()].flat();
  const secrets = lines.filter((line) => secretPartsOf(line).length > 0);
  const [first] = secrets;
  if (first === undefined) return [];
  const count = (lines: readonly Line[]) => lines.flatMap(secretPartsOf).length;
  const webhooks = count(secrets.filter(({ text }) => /discord_webhook_|\/webhooks\//i.test(text)));
  const passwords = count(secrets) - webhooks;
  const what = [
    ...(passwords > 0 ? [plural(passwords, "password")] : []),
    ...(webhooks > 0 ? [plural(webhooks, "webhook value")] : []),
  ];
  const isOne = passwords + webhooks === 1;
  const text = `${list(what)} ${isOne ? "is hidden here and stays" : "are hidden here and stay"} in the file.`;
  return [{ code: [coverOf(config)(first.text.trim())], text }];
}

/** `Whole server and rounds 2 and 3`, or the names of shared files. */
function whereIs(config: Config, entries: readonly KeptLines[]): string {
  const { entry } = config.doc.files;
  const places = entries.flatMap((kept) => kept.places);
  const own = places.filter(({ file }) => file === entry).map(({ line }) => line);
  const isIn = (line: number, { start, end }: Round) => line >= start && line <= end;
  const rounds = config.rounds.filter((round) => own.some((line) => isIn(line, round)));
  const numbers = rounds.map(({ number }) => String(number));
  const here = [
    ...(own.some((line) => !rounds.some((round) => isIn(line, round))) ? ["whole server"] : []),
    ...(numbers.length > 0 ? [`round${numbers.length > 1 ? "s" : ""} ${list(numbers)}`] : []),
  ];
  const shared = new Set(places.filter(({ file }) => file !== entry).map(({ file }) => file));
  return here.length > 0 ? capital(list([...here, ...shared])) : list([...shared]);
}

// ── Problems ──

function sayProblem(config: Config, problem: Problem): Finding {
  const { title, why, fix, places } = problem;
  const code =
    problem.code ??
    places.slice(0, 1).map(({ file, line }) => {
      return coverOf(config)(config.lines.get(file)?.[line]?.text.trim() ?? "");
    });
  if (problem.id === "oldnet") {
    return { code, text: "Holdfast retired this value. You can switch to Standard in Review." };
  }
  return { code, text: `${title}. ${fix ? `“${fix.label}” in Review fixes it.` : why}` };
}
