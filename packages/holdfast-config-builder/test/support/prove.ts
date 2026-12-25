/**
 * Tries edits on a config and checks everything that has to be true after each of them: only the
 * lines of the setting are different, the new value can be read, the way back gives the same bytes,
 * and the name of the step, the summary and the review are right and show no secret.
 */
import { changesBetween, describeChanges } from "../../src/core/changes";
import { findProblems } from "../../src/core/checks";
import { ROUND_FIELDS, SERVER_FIELDS } from "../../src/core/fields";
import { fileOf, readConfigFile, toBytes, type ConfigFiles } from "../../src/core/files";
import { readConfig, valueOf } from "../../src/core/read";
import { sourceLines } from "../../src/core/source";
import type { Change, Config, Doc, EditResult, Round } from "../../src/core/types";
import { plural } from "../../src/core/words";
import { roundComment, votingModes } from "../../src/core/write";
import { attemptsFor, type Attempt, type Done, type How } from "./attempts";
import { contentOf, roundOf, valueIn } from "./attempts/attempt";
import { fileFor, importsIn } from "./configs";
import {
  differenceOf,
  settingIn,
  splitLines,
  withoutMark,
  type Difference,
  type WrittenAt,
} from "./text";

export interface Failure {
  readonly control: string;
  readonly check: string;
  /** Where it was and what came out. It can hold lines of the config, also secret ones. */
  readonly detail: string;
}

/** How an edit went: by itself, by the answer about a shared file, or not at all. */
export type Way = How | "same" | "refused";

export interface Proof {
  /** How many edits were tried, by the name of the control and how they went. */
  readonly tried: ReadonlyMap<string, Readonly<Record<Way, number>>>;
  readonly failures: readonly Failure[];
}

export interface Options {
  readonly attempts?: Iterable<Attempt>;
  /**
   * Checks the summary, the review and the shown lines only after one of so many edits. For a long
   * config, they take most of the time.
   */
  readonly wordsEvery?: number;
}

export function prove(doc: Doc, options: Options = {}): Proof {
  const { attempts = attemptsFor(doc), wordsEvery = 1 } = options;
  let count = 0;
  const tried = new Map<string, Record<Way, number>>();
  const failures: Failure[] = [];
  for (const attempt of attempts) {
    const { control, round } = attempt;
    const ways = tried.get(control) ?? { alone: 0, here: 0, everywhere: 0, same: 0, refused: 0 };
    tried.set(control, ways);
    const number = roundOf(readConfig(doc), round)?.number;
    const where = number === undefined ? "the whole server" : `round ${number}`;
    try {
      for (const { check, detail } of failuresOf(doc, attempt, ways, count++ % wordsEvery === 0)) {
        failures.push({ control, check, detail: `${where}: ${detail}` });
      }
    } catch (error) {
      failures.push({ control, check: "throws", detail: `${where}: ${String(error)}` });
    }
  }
  return { tried, failures };
}

type Found = Omit<Failure, "control">;
type Edited = Extract<EditResult, { kind: "done" }>;

const BROKEN = "The rounds in this file can't be told apart. Fix it under Edit as text first.";

function* failuresOf(
  doc: Doc,
  attempt: Attempt,
  ways: Record<Way, number>,
  isTold: boolean,
): Generator<Found> {
  const config = readConfig(doc);
  const before = doc.files.files.map(({ text }) => text);
  const result = attempt.run(doc);
  const expects = config.broken ? "refused" : attempt.expects;
  const isDone = result.kind === "done" || result.kind === "ask";
  if (!expects.split(" or ").includes(isDone ? "done" : result.kind)) {
    const detail = result.kind === "refused" ? result.why : result.kind;
    yield { check: `is ${isDone ? "done" : result.kind} instead of ${expects}`, detail };
    return;
  }

  if (result.kind === "same" || result.kind === "refused") ways[result.kind]++;
  if (result.kind === "refused") {
    const isSentence = /^(?:[A-Z“]|\S+\.txt ).*\.$/su.test(result.why) && !hasOddWords(result.why);
    if (!isSentence) yield { check: "says why in a sentence", detail: result.why };
    if (config.broken && result.why !== BROKEN) {
      yield { check: "names the broken rounds", detail: result.why };
    }
    if (showsSecret(result.why, doc.files)) {
      yield { check: "shows a secret when it refuses", detail: result.why };
    }
  } else if (result.kind === "ask") {
    if (attempt.asks !== undefined && attempt.asks !== result.files.join()) {
      yield { check: "asks about the right file", detail: result.files.join() };
    }
    const readers = attempt.round === null ? [] : readersOf(config, result.files);
    if (readers.map(({ number }) => number).join() !== result.rounds.join()) {
      yield { check: "names the rounds that read the file", detail: result.rounds.join() };
    }
    for (const how of ["here", "everywhere"] as const) {
      const edited = attempt.run(doc, how);
      if (edited.kind === "done") {
        ways[how]++;
        yield* failuresAfter(doc, attempt, edited, how, isTold);
      } else if (edited.kind !== "refused" || !attempt.expects.includes("refused")) {
        yield { check: `is ${edited.kind} after the question`, detail: how };
      }
    }
  } else if (result.kind === "done") {
    if (attempt.asks) yield { check: "doesn't ask", detail: attempt.asks };
    ways.alone++;
    yield* failuresAfter(doc, attempt, result, "alone", isTold);
  }
  if (doc.files.files.some(({ text }, at) => text !== before[at])) {
    yield { check: "changes the config that it was given", detail: "" };
  }
}

function* failuresAfter(
  doc: Doc,
  attempt: Attempt,
  { doc: next, label, touched }: Edited,
  how: How,
  isTold: boolean,
): Generator<Found> {
  const [before, after] = [readConfig(doc), readConfig(next)];
  const found = (check: string, detail: string) => ({ check, detail: `${how}, ${detail}` });
  const mainBefore = how === "here" ? withOwnCopy(before, after, attempt.round) : mainOf(doc);

  // ── The text ──
  const files = differencesOf(doc, next, mainBefore);
  const difference = joined([...files.values()].map(({ own }) => own));
  for (const [name, { followed }] of files) {
    if (name !== doc.files.entry && how !== "everywhere")
      yield found("changes a shared file", name);
    if (followed.gone.length !== followed.fresh.length && !attempt.isAboutRounds) {
      yield found("adds or removes a line that only follows", say(followed));
    }
    const file = fileOf(next.files, name)!;
    if (file.text.startsWith("\uFEFF") !== fileOf(doc.files, name)!.text.startsWith("\uFEFF")) {
      yield found("loses or adds a byte order mark", name);
    }
    if (readConfigFile(name, toBytes(file)).text !== file.text) {
      yield found("can't be written as bytes", name);
    }
  }
  if (
    next.files.files.map(({ name }) => name).join() !==
    doc.files.files.map(({ name }) => name).join()
  ) {
    yield found("adds, removes or renames a file", "");
  }
  if (files.size === 0) yield found("is done without a change", label);
  if (!attempt.isAboutRounds) {
    const others = [
      ...difference.gone,
      ...difference.fresh.filter((line) => !isBelowComment(after, attempt, line)),
    ].filter(({ text }) => !isAbout(attempt, text));
    if (others.length > 0) yield found("changes another line", say(difference));
    const main = files.get(doc.files.entry)?.own.fresh ?? [];
    if (!main.every(({ at }) => isInPlace(after, attempt, how, at))) {
      yield found("puts a line in another part of the file", say(difference));
    }
  }

  // ── What it says now ──
  if (after.broken) return yield found("breaks the rounds", say(difference));
  const done: Done = { before, after, how, difference, label, touched };
  for (const check of attempt.check?.(done) ?? []) yield found(check, say(difference));
  yield* otherValues(done, attempt).map((name) => found("changes another setting", name));
  if (!followsRounds(before, after)) yield found("leaves an old comment or list", say(difference));

  // ── In words ──
  const readers = readersOf(
    before,
    [...files.keys()].filter((name) => name !== doc.files.entry),
  );
  const own =
    attempt.round === null ? "the server" : `round ${roundOf(before, attempt.round).number}`;
  const who =
    how === "everywhere" && attempt.round !== null ? plural(readers.length, "round") : own;
  const expected = attempt.label?.(`in ${who}${how === "here" ? " only" : ""}`, who);
  if (label === "" || hasOddWords(label) || (expected ?? label) !== label) {
    yield found("has the wrong name for the undo step", `${label} instead of ${expected}`);
  }
  const isRight = attempt.isAboutRounds
    ? touched.every((id) => next.rounds.some((round) => round.id === id))
    : attempt.round === null ||
      touched.join() ===
        (how === "everywhere" ? readers.map(({ id }) => id) : [attempt.round]).join();
  if (showsSecret(label, doc.files, next.files))
    yield found("shows a secret in the undo step", label);
  if (!isRight) yield found("names other rounds as touched", `${touched.length}`);
  if (isTold)
    yield* failuresInWords(done, attempt, files).map(([check, detail]) => found(check, detail));

  // ── The way back ──
  if (attempt.back === undefined) return;
  const back = attempt.back(next, how === "everywhere" ? how : undefined);
  if (back.kind !== "done") return yield found("can't go back", back.kind);
  const texts = back.doc.files.files.map(({ text }) => text);
  const wanted = doc.files.files.map(({ name, text }) =>
    name === doc.files.entry ? mainBefore : text,
  );
  for (const [at, text] of texts.entries()) {
    if (text === wanted[at]) continue;
    const { gone, fresh } = differenceOf(wanted[at]!, text);
    const lines = [...gone, ...fresh];
    const isFollowing = lines.length > 0 && lines.every((line) => looksFollowing(line.text));
    if (!isFollowing || !hasOddFollowers(before)) {
      yield found("goes back to other bytes", say({ gone, fresh }));
    }
  }
}

// ── Lines ──

interface FileDifference {
  readonly own: Difference;
  /** The comments that count the rounds and the list of modes for the vote, which follow each edit. */
  readonly followed: Difference;
}

function differencesOf(
  doc: Doc,
  next: Doc,
  mainBefore: string,
): ReadonlyMap<string, FileDifference> {
  const [before, after] = [readConfig(doc), readConfig(next)];
  const files = new Map<string, FileDifference>();
  for (const { name, text } of doc.files.files) {
    const isMain = name === doc.files.entry;
    const old = isMain ? mainBefore : text;
    const now = fileOf(next.files, name)?.text ?? "";
    if (now === text) continue;
    const { gone, fresh } = differenceOf(old, now);
    const follows = (config: Config) => (line: WrittenAt) =>
      isMain && isFollower(config, line.text);
    const [oldOnes, newOnes] = [gone.filter(follows(before)), fresh.filter(follows(after))];
    const isPaired = oldOnes.length > 0 && newOnes.length > 0;
    const without = (lines: readonly WrittenAt[], some: readonly WrittenAt[]) =>
      isPaired ? lines.filter((line) => !some.includes(line)) : lines;
    files.set(name, {
      own: { gone: without(gone, oldOnes), fresh: without(fresh, newOnes) },
      followed: isPaired ? { gone: oldOnes, fresh: newOnes } : { gone: [], fresh: [] },
    });
  }
  return files;
}

function joined(differences: readonly Difference[]): Difference {
  return {
    gone: differences.flatMap(({ gone }) => gone),
    fresh: differences.flatMap(({ fresh }) => fresh),
  };
}

function say({ gone, fresh }: Difference): string {
  const lines = (sign: string, all: readonly WrittenAt[]) =>
    all.slice(0, 6).map(({ text, ending }) => `${sign}${JSON.stringify(text + ending)}`);
  return [...lines("-", gone), ...lines("+", fresh)].join(" ");
}

function commentFor({ number, values }: Round): string | undefined {
  const map = valueOf(values.map_name);
  const side = valueOf(values.faction_attacking);
  return map && side && roundComment(number, map, side);
}

const VOTING_MODES = "map_voting_gameplay_modes";
const wordsIn = (text: string) =>
  text
    .toLowerCase()
    .trim()
    .split(/[ \t]+/)
    .sort()
    .join(" ");

function modesOf({ rounds }: Config): string | undefined {
  const modes = rounds.map(({ values }) => valueOf(values.game_mode));
  return modes.every((mode) => mode !== undefined) ? wordsIn(votingModes(modes)) : undefined;
}

function isFollower(config: Config, text: string): boolean {
  if (settingIn(text) === VOTING_MODES && !text.trim().startsWith("#")) {
    return wordsIn(text.trim().slice(VOTING_MODES.length)) === modesOf(config);
  }
  const own = withoutMark(text).trim();
  return own.startsWith("# Round ") && config.rounds.some((round) => commentFor(round) === own);
}

/** Whether every comment and list that was right before is still right. */
function followsRounds(before: Config, after: Config): boolean {
  const has = (config: Config, round: Round) =>
    mainLines(config)
      .slice(round.from, round.start)
      .some(({ text }) => withoutMark(text).trim() === commentFor(round));
  const comments = after.rounds.every((round) => {
    const old = roundOf(before, round.id);
    return old === undefined || !has(before, old) || !commentFor(round) || has(after, round);
  });
  const list = (config: Config) =>
    mainLines(config).filter(
      ({ kind, key }) => kind === "setting" && key.toLowerCase() === VOTING_MODES,
    );
  const [old, ...others] = list(before);
  if (!old || others.length > 0 || old.tail !== "" || !modesOf(after)) return comments;
  const [now] = list(after);
  const wasRight = wordsIn(old.value) === modesOf(before);
  return comments && (!wasRight || wordsIn(now?.value ?? "") === modesOf(after));
}

const looksFollowing = (text: string) =>
  /^# Round \d+: /.test(withoutMark(text).trim()) || settingIn(withoutMark(text)) === VOTING_MODES;

/**
 * A comment that counts the rounds in the words of the builder, or a list for the vote, that isn't
 * right. An edit can make it right by chance, and from then on it follows.
 */
function hasOddFollowers(config: Config): boolean {
  const until = config.rounds.at(-1)?.start ?? Infinity;
  return mainLines(config)
    .slice(0, until)
    .some(({ text }) => looksFollowing(text) && !isFollower(config, text));
}

const mainOf = (doc: Doc) => fileOf(doc.files, doc.files.entry)!.text;
const mainLines = (config: Config) => config.lines.get(config.doc.files.entry)!;

function isAbout({ settings }: Attempt, text: string): boolean {
  if (settings.includes(settingIn(text))) return true;
  return settings.includes("spawn_override") && /^[ \t]*# Spawn \S+(?:: \w+)?$/.test(text);
}

/** An empty line keeps a comment about spawn points that left away from the ones that follow. */
function isBelowComment(after: Config, { settings }: Attempt, { text, at }: WrittenAt): boolean {
  const above = mainLines(after)[at - 1];
  return settings.includes("spawn_override") && text === "" && above?.kind === "comment";
}

function isInPlace(
  config: Config,
  { round, fields, settings }: Attempt,
  how: How,
  at: number,
): boolean {
  const own = config.rounds.find(({ start, end }) => start < at && at < end);
  if (own !== undefined) {
    const isRule =
      settings.includes("import") ||
      fields.some((field) => ROUND_FIELDS.some(({ id }) => id === field));
    return isRule && (own.id === round || round === null || how === "everywhere");
  }
  return round === null && at < (config.rounds[0]?.from ?? Infinity);
}

/** The main file with the text of the shared files that the round doesn't read any longer. */
function withOwnCopy(before: Config, after: Config, id: string | null): string {
  const names = before.doc.files.files.map(({ name }) => name);
  const partOf = (config: Config): [number, number] => {
    const round = roundOf(config, id);
    return round ? [round.start, round.end] : [0, config.rounds[0]?.from ?? Infinity];
  };
  const importOn = (config: Config, at: number) => {
    const { kind, value } = mainLines(config)[at]!;
    return kind === "import" ? fileFor(value, names) : undefined;
  };
  const noteOn = (at: number) => mainLines(before)[at]!.tail;
  const [from, to] = partOf(after);
  const stay = new Set(
    mainLines(after).flatMap((_, at) => (at >= from && at < to ? [importOn(after, at)] : [])),
  );
  const [start, end] = partOf(before);
  const main = splitLines(mainOf(before.doc));
  return main
    .flatMap((line, at) => {
      const name = at >= start && at < end ? importOn(before, at) : undefined;
      if (name === undefined || stay.has(name)) return [line];
      const { ending } = main[at - 1] ?? line;
      const mark = line.text.startsWith("\uFEFF") ? "\uFEFF" : "";
      const note = noteOn(at) && `${noteOn(at)}\n`;
      const text = mark + note + fileOf(before.doc.files, name)!.text.replace(/^\uFEFF/u, "");
      return splitLines(text).map((own) => ({ text: own.text, ending }));
    })
    .map(({ text, ending }) => text + ending)
    .join("");
}

// ── Values ──

/** The rounds that read one of these files. */
function readersOf({ doc, rounds }: Config, files: readonly string[]): readonly Round[] {
  const names = doc.files.files.map(({ name }) => name);
  return rounds.filter(({ imports }) =>
    imports.some((path) => files.includes(fileFor(path, names) ?? "")),
  );
}

/** Settings that say something else, although nobody asked for that. */
function otherValues({ before, after, how }: Done, attempt: Attempt): readonly string[] {
  const { round: own, fields } = attempt;
  // Without the first round, lines behind it can become a part of what is for the whole server.
  const hasMoreLines =
    attempt.isAboutRounds && after.serverLines.length > before.serverLines.length;
  const parts = [...(hasMoreLines ? [] : [null]), ...after.rounds.map(({ id }) => id)];
  return parts.flatMap((id) => {
    const round = roundOf(after, id);
    const old = roundOf(before, id);
    if (id !== null && old === undefined) return [];
    const isOwn = id === own || own === null || how === "everywhere";
    const hasFile = how !== "here" || id !== own;
    return (round ? ROUND_FIELDS : SERVER_FIELDS)
      .filter(({ id: field }) => !(isOwn && fields.includes(field)))
      .filter(({ id: field }) => {
        const [was, is] = [before, after].map((config) =>
          contentOf(valueIn(config, id, field), hasFile),
        );
        return was !== is;
      })
      .map(({ id }) => id);
  });
}

// ── Words ──

const hasOddWords = (text: string) => /\b(?:undefined|NaN|null)\b|\[object|\s$/.test(text);

type Told = readonly [check: string, detail: string];

/** What is wrong with the summary, the review and the lines as they are shown. */
function failuresInWords(
  done: Done,
  attempt: Attempt,
  files: ReadonlyMap<string, FileDifference>,
): readonly Told[] {
  const { before, after, how } = done;
  const failures: Told[] = [...summaryFailures(done, attempt)];
  const problems = findProblems(after);
  const review = problems.flatMap(({ title, why, code = [] }) => [title, why, ...code]);
  const lines: string[] = [];
  for (const [name, { own, followed }] of files) {
    const shown = sourceLines(after.doc, name, before.doc);
    lines.push(...shown.map(({ text }) => text));
    const lit = shown.filter(({ isChanged }) => isChanged).length;
    const isLit = lit <= own.fresh.length + followed.fresh.length;
    const isDark = lit === 0 && own.fresh.length > 0;
    if (how !== "here" && (!isLit || isDark)) failures.push(["lights other lines", String(lit)]);
  }
  for (const [where, texts] of [
    ["review", review],
    ["shown lines", lines],
  ] as const) {
    const text = texts.find((each) => showsSecret(each, after.doc.files));
    if (text !== undefined) failures.push([`shows a secret in the ${where}`, text]);
  }
  const strange = problems.find(({ title, why }) => hasOddWords(title) || hasOddWords(why));
  if (strange) failures.push(["has a strange sentence in the review", strange.title + strange.why]);
  if (new Set(problems.map(({ id }) => id)).size < problems.length) {
    failures.push(["has a problem twice", problems.map(({ id }) => id).join()]);
  }
  return failures;
}

/** What is said about a shared file as soon as nothing reads it anymore. */
const LEFT = "This config no longer reads it. The file itself stays where it is.";

/** The shared files that the main file imported before and doesn't anymore. */
function filesLeft(before: Doc, after: Doc): readonly string[] {
  const names = before.files.files.map(({ name }) => name);
  const [old, now] = [before, after].map(
    (doc) => new Set(importsIn(mainOf(doc)).map((path) => fileFor(path, names))),
  );
  return names.filter((name) => old!.has(name) && !now!.has(name));
}

function summaryFailures(done: Done, attempt: Attempt): readonly Told[] {
  const { before, after, how } = done;
  const changes = changesBetween(before.doc, after.doc);
  const stored = describeChanges(before.doc.files, after.doc.files);
  const failures: Told[] = [];
  if (changes.length === 0) failures.push(["has an empty summary", ""]);
  if (stored.length === 0) failures.push(["has an empty summary for two stored versions", ""]);
  const left = filesLeft(before.doc, after.doc);
  for (const told of [changes, stored]) {
    const names = told.filter(({ text }) => text.endsWith(LEFT)).map(({ title }) => title);
    if (names.toSorted().join() !== left.toSorted().join()) {
      failures.push(["says of the wrong files that nothing reads them", names.join()]);
    }
  }
  const isLeft = ({ kind, title, text }: Change) =>
    kind === "gone" && text === LEFT && left.includes(title);
  const [old, now] = [before, after].map(({ rounds }) => rounds.map(({ id }) => id).join());
  const lost = old === now && stored.find((change) => change.kind !== "edit" && !isLeft(change));
  if (lost) failures.push(["loses a round in two stored versions", `${lost.title}: ${lost.text}`]);
  for (const { title, text } of [...changes, ...stored]) {
    const isSentence = /^[A-Z“•\d].*\.$/su.test(text) && title !== "";
    if (!isSentence || hasOddWords(title + text)) {
      failures.push(["has a strange sentence in the summary", `${title}: ${text}`]);
    }
    if (showsSecret(title + text, before.doc.files, after.doc.files)) {
      failures.push(["shows a secret in the summary", `${title}: ${text}`]);
    }
  }

  const said = attempt.says?.(done);
  const all = changes.map(({ title, text }) => `${title}: ${text}`).join(" ");
  const isIt = ({ text }: Change) => said !== undefined && text.startsWith(said);
  const own = changes.find(isIt);
  if (said !== undefined && own === undefined) {
    failures.push(["doesn't say in the summary what changed", `${all} instead of ${said}`]);
  }
  const [field, ...others] = attempt.fields;
  if (own !== undefined && field !== undefined && others.length === 0) {
    const isAlone = how !== "alone" || own.text === `${said}.`;
    const isPlaced =
      how === "everywhere"
        ? own.field === "imports"
        : own.round === (attempt.round ?? undefined) && (how === "here" || own.field === field);
    // The server's own copy of a shared file is told in more than one line.
    const isOwn = (change: Change) =>
      change === own || (how === "here" && change.title === own.title);
    const more = changes.filter(
      (change) => !isOwn(change) && !isLeft(change) && change.text !== "Modes in the vote changed.",
    );
    if (!isAlone || !isPlaced || more.length > 0) {
      failures.push(["says more in the summary than what changed", all]);
    }
  }
  return failures;
}

/** Whether a text has a whole secret of these files in it. */
export function showsSecret(text: string, ...files: readonly ConfigFiles[]): boolean {
  return files.some((config) => secretsOf(config).some((secret) => text.includes(secret)));
}

const known = new WeakMap<ConfigFiles, readonly string[]>();

/** What stands behind the names of secrets, on lines of every kind. */
function secretsOf(files: ConfigFiles): readonly string[] {
  let secrets = known.get(files);
  if (secrets === undefined) {
    const lines = files.files.flatMap(({ text }) => splitLines(text));
    secrets = [
      ...new Set(
        lines.flatMap(({ text }) => {
          const [, value = ""] =
            /(?:server_(?:admin_)?password|webhook_(?:warning|banmute)_(?:id|token)|\brc\b.*\blogin)[\s=:]+(.*)$/i.exec(
              text,
            ) ?? [];
          return [value.trim()].filter(
            (each) => each.length >= 6 && !/^<\D*>$|<\/?\w+>|^__[A-Z_]+__$/.test(each),
          );
        }),
      ),
    ];
    known.set(files, secrets);
  }
  return secrets;
}
