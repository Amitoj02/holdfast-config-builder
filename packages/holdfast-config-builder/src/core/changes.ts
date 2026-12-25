import {
  compare,
  copyDifferencesOf,
  counted,
  coverBoth,
  differencesOf,
  filePart,
  isForRound,
  linesIn,
  roundPart,
  serverPart,
  type Difference,
  type Part,
  type Readers,
} from "./differences";
import { fileOf, type ConfigFiles } from "./files";
import { roundTitle } from "./places";
import { matchRounds } from "./match-rounds";
import { isSamePath, openDoc, readConfig, valueOf } from "./read";
import { SECRET_SETTINGS } from "./secrets";
import type { Change, Config, Doc, Line, Round } from "./types";
import { capital, coveredName, list, plural, sayCovered, sideDoes } from "./words";
import { titleComment } from "./write";

/** What was changed since `base`, in plain words and without secrets. */
export function changesBetween(base: Doc, doc: Doc): readonly Change[] {
  const [before, after] = [readConfig(base), readConfig(doc)];
  const changes: Change[] = [
    ...(before.broken || after.broken
      ? changesInText(before, after)
      : changesInMainFile(before, after)),
    ...changesInSharedFiles(before, after),
  ];
  if (base.name !== doc.name) {
    const [old, now] = [base.name, doc.name].map(coverBoth(before, after));
    changes.push({ kind: "edit", title: "Name", text: `Renamed from “${old}” to “${now}”.` });
  }
  return changes;
}

/** The same for two versions of a config that were stored as files. */
export function describeChanges(before: ConfigFiles, after: ConfigFiles): readonly Change[] {
  const old = openDoc(withMainFile(before));
  const now = openDoc(withMainFile(after));
  const matches = matchRounds(readConfig(old), readConfig(now));
  const rounds = now.rounds.map((round, index) => {
    const match = matches[index];
    return typeof match === "number" ? old.rounds[match]! : round;
  });
  return changesBetween(old, { ...now, rounds });
}

/** A config that wasn't there yet, or not anymore, counts as an empty file. */
function withMainFile(files: ConfigFiles): ConfigFiles {
  if (fileOf(files, files.entry)) return files;
  return { ...files, files: [{ name: files.entry, text: "" }, ...files.files] };
}

function sentence(parts: readonly string[]): string {
  return `${capital(list(parts))}.`;
}

function sayForServer({ text, field }: Difference): Change {
  return { kind: "edit", title: "Whole server", text: sentence([text]), field };
}

/** The control that a change is about, if it is only about one. */
function onlyField(differences: readonly Difference[]): Change["field"] {
  const [first] = differences;
  return differences.every(({ field }) => field === first?.field) ? first?.field : undefined;
}

// ── The main file ──

function changesInMainFile(before: Config, after: Config): readonly Change[] {
  // A round that was copied and then removed can leave the file as it was.
  if (mainText(before) === mainText(after)) return [];
  const title = after.doc.files.entry;
  const [old, now] = [mainLines(before), mainLines(after)];
  const changes = [
    ...changesInRounds(before, after),
    ...differencesOf(serverPart(before), serverPart(after)).map(sayForServer),
    ...[...looseDifferences(before, after), ...endingDifferences(old, now)].map((text): Change => ({
      kind: "edit",
      title,
      text: sentence([text]),
    })),
  ];
  const rest =
    changes.length === 0
      ? plainDifference(withoutTitle(old, before), withoutTitle(now, after))
      : null;
  return rest === null ? changes : [{ kind: "edit", title, text: sentence([rest]) }];
}

function mainLines(config: Config): readonly Line[] {
  return config.lines.get(config.doc.files.entry) ?? [];
}

/** The name of a config at the top of its file follows the name, which is told by itself. */
function withoutTitle(lines: readonly Line[], { doc }: Config): readonly Line[] {
  return lines[0]?.text === titleComment(doc.name) ? lines.slice(1) : lines;
}

function mainText({ doc }: Config): string | undefined {
  return fileOf(doc.files, doc.files.entry)?.text;
}

function changesInRounds(before: Config, after: Config): readonly Change[] {
  const old = new Map(before.rounds.map((round) => [round.id, round]));
  const kept = new Set(after.rounds.map(({ id }) => id));
  const inOrder = longestClimb(
    after.rounds.flatMap(({ id }) => {
      const round = old.get(id);
      return round ? [round.number] : [];
    }),
  );

  const cover = coverBoth(before, after);

  const changes = after.rounds.flatMap((round): readonly Change[] => {
    const about = { title: roundTitle(round, cover), round: round.id };
    const was = old.get(round.id);
    if (was === undefined) {
      return [{ kind: "new", ...about, text: sayNew(before, after, round) }];
    }
    const differences = differencesOf(roundPart(before, was), roundPart(after, round));
    const texts = differences.map(({ text }) => text);
    if (!inOrder.has(was.number)) {
      // Rounds that were added and removed can leave it with the number that it had.
      const isSame = was.number === round.number;
      const from = `from ${was.number} to ${round.number}`;
      texts.unshift(`moved ${isSame ? "past other rounds" : from}`);
    }
    if (texts.length === 0) return [];
    return [{ kind: "edit", ...about, text: sentence(texts), field: onlyField(differences) }];
  });

  const gone = before.rounds
    .filter(({ id }) => !kept.has(id))
    .map(({ number, values }): Change => {
      const map = valueOf(values.map_name);
      const name = map === undefined ? "A round" : coveredName("map", map, cover);
      return { kind: "gone", title: `${name}, was round ${number}`, text: "Removed." };
    });
  return [...changes, ...gone];
}

function sayNew(before: Config, after: Config, round: Round): string {
  const cover = coverBoth(before, after);
  const { copyOf } = after.doc.rounds[round.number - 1]!;
  const isSource = ({ id }: Round) => id === copyOf;
  const source = after.rounds.find(isSource);
  const removed = before.rounds.find(isSource);
  if (source || removed) {
    const [name, part] = source
      ? [`round ${source.number}`, roundPart(after, source)]
      : [
          coveredName("map", valueOf(removed!.values.map_name) ?? "", cover),
          roundPart(before, removed!),
        ];
    const others = copyDifferencesOf(part, roundPart(after, round), cover);
    return `New. A copy of ${name}${others.length > 0 ? ` with ${list(others)}` : ""}.`;
  }

  const { game_mode, round_time_minutes, faction_attacking } = round.values;
  const mode = valueOf(game_mode);
  const minutes = valueOf(round_time_minutes);
  const attacker = valueOf(faction_attacking);
  const facts = [
    mode !== undefined && coveredName("mode", mode, cover),
    minutes !== undefined && sayCovered("round_time_minutes", minutes, after, cover),
    attacker !== undefined && sideDoes(attacker, "attack", cover),
  ].filter((fact) => fact !== false);
  return facts.length > 0 ? `New. ${capital(facts.join(", "))}.` : "New.";
}

/** The longest row of numbers that already climb. Whatever isn't in it was moved. */
function longestClimb(numbers: readonly number[]): ReadonlySet<number> {
  let best: readonly number[] = [];
  const rows: (readonly number[])[] = [];
  for (const number of numbers) {
    let longest: readonly number[] = [];
    for (const row of rows) {
      if (row.at(-1)! < number && row.length > longest.length) longest = row;
    }
    const row = [...longest, number];
    rows.push(row);
    if (row.length > best.length) best = row;
  }
  return new Set(best);
}

/** What changed between two rounds or behind the last one. */
function looseDifferences(before: Config, after: Config): readonly string[] {
  const { gone, fresh } = compare(looseLines(before), looseLines(after), ({ text }) => text.trim());
  const isComment = ({ kind }: Line) => kind === "comment";
  const isOther = ({ kind }: Line) => kind !== "comment";
  const comments = [gone, fresh].map((lines) => lines.filter(isComment).length);
  const others = [gone, fresh].map((lines) => lines.filter(isOther).length);
  return [
    ...sayCounts(comments, (count) => (count === 1 ? "a comment" : `${count} comments`)),
    ...sayCounts(others, (count) =>
      plural(count, "line between the rounds", "lines between the rounds"),
    ),
  ];
}

function looseLines(config: Config): readonly Line[] {
  const { rounds } = config;
  const isInRound = (line: number) => rounds.some(({ from, end }) => from <= line && line <= end);
  return linesIn(config, config.doc.files.entry, rounds[0]?.from ?? Infinity)
    .filter(({ line, content }) => content.kind !== "blank" && !isInRound(line))
    .map(({ content }) => content);
}

function sayCounts(
  [gone = 0, fresh = 0]: readonly number[],
  words: (count: number) => string,
): readonly string[] {
  return gone + fresh === 0 ? [] : [counted(gone, fresh, words)];
}

/** A file that ends its lines in another way now. */
function endingDifferences(before: readonly Line[], after: readonly Line[]): readonly string[] {
  const [old, now] = [before, after].map((lines) => {
    const counts = new Map<string, number>();
    for (const { ending } of lines) {
      if (ending !== "") counts.set(ending, (counts.get(ending) ?? 0) + 1);
    }
    return [...counts].sort(([, a], [, b]) => b - a)[0]?.[0];
  });
  return old !== undefined && now !== undefined && old !== now ? ["line endings changed"] : [];
}

/** One plain sentence for two texts, when there is nothing better to say. Null when they are the same. */
function plainDifference(before: readonly Line[], after: readonly Line[]): string | null {
  const isSame = (textOf: (line: Line) => string) => {
    const [old, now] = [before, after].map((lines) => lines.map(textOf).filter(Boolean).join("\n"));
    return old === now;
  };
  const plain = ({ text }: Line) => text.trim().replace(/\s+/g, " ");
  const withoutComments = (line: Line) => (line.kind === "comment" ? "" : plain(line));
  if (before.length === after.length && before.every(({ text }, at) => text === after[at]!.text)) {
    const isAllSame = before.every(({ ending }, at) => ending === after[at]!.ending);
    return isAllSame ? null : "only line endings changed";
  }
  if (isSame(plain)) return "only blank lines or spaces changed";
  if (isSame(withoutComments)) return "only blank lines or comments changed";
  const isLine = (line: Line) => plain(line) !== "";
  const { gone, fresh } = compare(before.filter(isLine), after.filter(isLine), plain);
  if (gone.length + fresh.length === 0) return "the order of some lines changed";
  return counted(gone.length, fresh.length, (count) => plural(count, "line"));
}

// ── Rounds that can't be told apart ──

/** Only lines can be counted then. A password is told wherever it stands. */
function changesInText(before: Config, after: Config): readonly Change[] {
  const difference = plainDifference(mainLines(before), mainLines(after));
  const text = [
    ...(before.broken ? [] : ["The rounds can't be told apart anymore."]),
    ...(after.broken ? [] : ["The rounds can be told apart again."]),
    ...(difference === null ? [] : [sentence([difference])]),
  ].join(" ");
  const [old, now] = [before, after].map((config) =>
    filePart(config, config.doc.files.entry, "server"),
  ) as [Part, Part];
  const passwords = differencesOf(old, now).filter(({ field }) =>
    SECRET_SETTINGS.some((setting) => setting === field),
  );
  return [
    ...(text ? [{ kind: "edit", title: after.doc.files.entry, text } as const] : []),
    ...passwords.map(sayForServer),
  ];
}

// ── Shared files ──

/** Another config can read the file as well, and nothing here takes it away from there. */
const LEFT = "This config no longer reads it. The file itself stays where it is.";

function changesInSharedFiles(before: Config, after: Config): readonly Change[] {
  const [old, now] = [sharedFilesOf(before), sharedFilesOf(after)];
  return [...new Set([...now.keys(), ...old.keys()])].flatMap((name): readonly Change[] => {
    const about = { title: name, field: "imports" } as const;
    const [isNew, isGone] = [!old.has(name), !now.has(name)];
    const isSame = now.get(name) === old.get(name);
    const isLeft = !isNew && !isImported(after, name) && (isGone || isImported(before, name));
    if (isLeft && (isGone || isSame)) return [{ kind: "gone", ...about, text: LEFT }];
    if (isSame) return [];

    const readers = isLeft ? LEFT : after.broken ? "" : sayReaders(after, name, isGone);
    const say = (what: string) => (readers === "" ? what : `${what} ${readers}`);
    if (isGone) return [{ kind: "gone", ...about, text: say("Removed.") }];
    if (isNew) return [{ kind: "new", ...about, text: say("Added.") }];

    const lines = [before, after].map((config) => config.lines.get(name) ?? []) as [Line[], Line[]];
    const [readBefore, readAfter] = [readersIn(before, name), readersIn(after, name)];
    const fields = readBefore === readAfter ? readBefore : "both";
    const [was, is] = [filePart(before, name, fields), filePart(after, name, fields)];
    const parts = [
      ...differencesOf(was, is).map(({ text }) => text),
      ...endingDifferences(...lines),
    ];
    const text = sentence(parts.length > 0 ? parts : [plainDifference(...lines) ?? ""]);
    return [{ kind: "edit", ...about, text: say(text) }];
  });
}

function sharedFilesOf({ doc }: Config): ReadonlyMap<string, string> {
  const { entry, files } = doc.files;
  return new Map(files.filter(({ name }) => name !== entry).map(({ name, text }) => [name, text]));
}

/** Who a file is for. One that nothing reads is what its settings are. */
function readersIn(config: Config, name: string): Readers {
  const [isForRounds, isForServer] = [
    readersOf(config, name).length > 0,
    isReadByServer(config, name),
  ];
  if (isForRounds && isForServer) return "both";
  if (isForServer) return "server";
  return isForRounds || linesIn(config, name).some(isForRound) ? "rounds" : "server";
}

/** Whether any line of the main file imports a file, also when nobody can tell who reads that line. */
function isImported(config: Config, name: string): boolean {
  return mainLines(config).some(({ kind, value }) => kind === "import" && isSamePath(name, value));
}

function isReadByServer(config: Config, name: string): boolean {
  return linesIn(config, config.doc.files.entry, 0, config.rounds[0]?.from).some(
    ({ content }) => content.kind === "import" && isSamePath(name, content.value),
  );
}

/** The rounds that import a file, whether it is there or not. */
function readersOf({ rounds }: Config, name: string): readonly Round[] {
  return rounds.filter((round) => round.imports.some((path) => isSamePath(name, path)));
}

function sayReaders(config: Config, name: string, isGone: boolean): string {
  const numbers = readersOf(config, name).map(({ number }) => String(number));
  const who = [
    ...(numbers.length > 0
      ? [`${numbers.length === 1 ? "round" : "rounds"} ${list(numbers)}`]
      : []),
    ...(isReadByServer(config, name) ? ["the whole server"] : []),
  ];
  if (who.length === 0) return isGone ? "" : "Nothing reads it.";
  const read = who.length === 1 && numbers.length < 2 ? "reads" : "read";
  return `${capital(who.join(" and "))} ${isGone ? "still " : ""}${read} it.`;
}
