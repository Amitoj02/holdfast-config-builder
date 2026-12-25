import { settingOf } from "./data/settings";
import { fileOf, type ConfigFile, type ConfigFiles } from "./files";
import { joinLines, readLines } from "./lines";
import { secretsOf } from "./secret-parts";
import type { Config, Doc, Line, PlacedLine, Round, StructureProblem, Value } from "./types";
import { roundValues, serverValues, type Part } from "./values";

let ids = 0;

/** An id that no other round has. */
export function newRoundId(): string {
  ids += 1;
  return `round-${ids}`;
}

/** Starts editing a config: gives every round an id. */
export function openDoc(all: ConfigFiles, options: { name?: string; isNew?: boolean } = {}): Doc {
  const files = withoutDoubles(all);
  const { name = files.entry.replace(/^.*[\\/]|\.txt$/gi, ""), isNew = false } = options;
  const { spans } = findRounds(linesOf(mainFileOf(files)), files.entry);
  const rounds = spans.map(() => ({ id: newRoundId() }));
  return { name, isNew, files, rounds, oldSecrets: secretsOf(files) };
}

/** Lines are found by the name of their file, so only the first with each name can be there. */
function withoutDoubles(files: ConfigFiles): ConfigFiles {
  const first = new Map(files.files.toReversed().map((file) => [file.name, file]));
  if (first.size === files.files.length) return files;
  return { ...files, files: files.files.filter((file) => first.get(file.name) === file) };
}

const configs = new WeakMap<Doc, Config>();

/** What a config says, for every control. The same `doc` gives the same object again. */
export function readConfig(doc: Doc): Config {
  let config = configs.get(doc);
  if (config === undefined) {
    config = read(doc);
    configs.set(doc, config);
  }
  return config;
}

function read(doc: Doc): Config {
  const { files } = doc;
  const main = linesOf(mainFileOf(files));
  const { spans, problem } = findRounds(main, files.entry);
  if (spans.length !== doc.rounds.length) {
    throw new Error(`The file has ${spans.length} rounds, and ${doc.rounds.length} have an id.`);
  }
  const server = partOf(files, main, 0, spans[0]?.from ?? main.length);

  return {
    doc,
    lines: new Map(files.files.map((file) => [file.name, linesOf(file)])),
    rounds: spans.map(({ from, start, end, until }, index): Round => {
      const part = partOf(files, main, start + 1, until);
      return {
        id: doc.rounds[index]!.id,
        number: index + 1,
        from,
        start,
        end,
        imports: importsIn(main.slice(start + 1, until)),
        lines: part.lines,
        values: roundValues(part),
      };
    }),
    server: serverValues(server),
    serverLines: server.lines,
    missing: missingIn(files, main),
    broken: problem ?? problemInSharedFiles(files, main),
  };
}

/** The value, if there is one and it is clear. */
export function valueOf<T>(value: Value<T>): T | undefined {
  return value.state === "set" ? value.value : undefined;
}

/** All that a round says, with the text of the files that it imports. */
export function textOf({ lines }: Round): string {
  return joinLines(lines.map(({ content }) => content));
}

// ── Files ──

function mainFileOf(files: ConfigFiles): ConfigFile {
  const file = fileOf(files, files.entry);
  if (file === undefined) throw new Error(`The main file ${files.entry} is missing.`);
  return file;
}

const linesByFile = new WeakMap<ConfigFile, readonly Line[]>();

/** An edit changes one file, so the lines of the others don't have to be read again. */
function linesOf(file: ConfigFile): readonly Line[] {
  let lines = linesByFile.get(file);
  if (lines === undefined) {
    lines = readLines(file.text);
    linesByFile.set(file, lines);
  }
  return lines;
}

/** The file that an `import` line means. The line can write the path in another way than the file has it. */
export function sharedFileOf(files: ConfigFiles, path: string): ConfigFile | undefined {
  const wanted = plainPath(path);
  return (
    fileOf(files, path) ??
    files.files.find(({ name }) => plainPath(name) === wanted) ??
    files.files.find(({ name }) => isSamePath(name, path))
  );
}

/** A path without the parts that say nothing: `.\event\rules.txt` is `event/rules.txt`. */
export function plainPath(path: string): string {
  return path.replaceAll("\\", "/").replace(/^(?:\.\/)+/, "");
}

export function isSamePath(one: string, other: string): boolean {
  return plainPath(one).toLowerCase() === plainPath(other).toLowerCase();
}

function importsIn(lines: readonly Line[]): readonly string[] {
  return lines.filter(({ kind }) => kind === "import").map(({ value }) => value);
}

/** The files that are imported and not there, each of them once. */
function missingIn(files: ConfigFiles, lines: readonly Line[]): readonly string[] {
  const missing = new Map<string, string>();
  for (const path of importsIn(lines)) {
    const same = plainPath(path).toLowerCase();
    if (!missing.has(same) && !sharedFileOf(files, path)) missing.set(same, path);
  }
  return [...missing.values()];
}

/** A part of the main file, with shared files in the place of the lines that import them. */
function partOf(files: ConfigFiles, main: readonly Line[], from: number, until: number): Part {
  const { entry } = files;
  const lines: PlacedLine[] = [];
  for (let line = from; line < until; line++) {
    const content = main[line]!;
    const shared = content.kind === "import" ? sharedFileOf(files, content.value) : undefined;
    if (shared === undefined || shared.name === entry) {
      lines.push({ file: entry, line, content });
      continue;
    }
    for (const [line, content] of linesOf(shared).entries()) {
      lines.push({ file: shared.name, line, content });
    }
  }
  return { entry, lines, missing: missingIn(files, main.slice(from, until)) };
}

/** Nobody knows what the server does with a file inside a file inside a file, or with rounds in one. */
function problemInSharedFiles(files: ConfigFiles, main: readonly Line[]): StructureProblem | null {
  for (const [line, { kind, value }] of main.entries()) {
    const shared = kind === "import" ? sharedFileOf(files, value) : undefined;
    if (shared === undefined) continue;
    if (shared.name === files.entry) {
      return { reason: "imports-itself", place: { file: files.entry, line } };
    }
    for (const [line, { kind, value }] of linesOf(shared).entries()) {
      const place = { file: shared.name, line };
      if (kind === "start" || kind === "end") return { reason: "round-in-shared", place };
      if (kind === "import") {
        const isItself = sharedFileOf(files, value) === shared;
        return { reason: isItself ? "imports-itself" : "imports-another", place };
      }
    }
  }
  return null;
}

// ── Rounds ──

/** Where a round is in the main file. `until` is the line behind the last one that belongs to it. */
interface Span {
  readonly from: number;
  readonly start: number;
  readonly end: number;
  readonly until: number;
}

function findRounds(
  lines: readonly Line[],
  file: string,
): { readonly spans: readonly Span[]; readonly problem: StructureProblem | null } {
  const spans: Span[] = [];
  const problems: StructureProblem[] = [];
  let open: Pick<Span, "from" | "start"> | null = null;

  for (const [line, { kind }] of lines.entries()) {
    if (kind === "start") {
      const from = commentsAbove(lines, line);
      if (open) {
        problems.push({ reason: "nested", place: { file, line } });
        spans.push({ ...open, end: from - 1, until: from });
      }
      open = { from, start: line };
    } else if (kind === "end") {
      if (open) spans.push({ ...open, end: line, until: line });
      else problems.push({ reason: "stray-end", place: { file, line } });
      open = null;
    }
  }
  if (open) {
    problems.push({ reason: "unclosed", place: { file, line: open.start } });
    spans.push({ ...open, end: lines.length - 1, until: lines.length });
  }
  return { spans, problem: problems[0] ?? null };
}

/** The first of the comments directly above a line, or the line itself. */
function commentsAbove(lines: readonly Line[], line: number): number {
  let from = line;
  while (from > 0 && isAboutRound(lines[from - 1]!)) from--;
  return from;
}

const OFF_MARKER = /^[#/ \t]*!map_rotation(?:[ \t]|$)/i;

/**
 * A password that is switched off above the first round doesn't belong to that round, and a whole
 * round that is switched off doesn't belong to the one below it.
 */
function isAboutRound({ kind, isOff, key, text }: Line): boolean {
  if (kind !== "comment" || OFF_MARKER.test(text)) return false;
  return !(isOff && settingOf(key)?.scope === "global");
}
