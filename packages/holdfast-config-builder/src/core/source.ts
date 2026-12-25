import { settingOf } from "./data/settings";
import { matchLines } from "./diff";
import { controlOf } from "./fields";
import { withoutByteOrderMark } from "./lines";
import { readConfig } from "./read";
import { COVER, hiddenPartsOf, replaceParts, type Part } from "./secret-parts";
import { secretStateOf } from "./secrets";
import type { Config, Doc, Line, SourceLine } from "./types";
import { keptLinesOf, serverKeptLinesOf } from "./words";

/**
 * One file as lines for showing, with the lines lit that `base` doesn't have. Only lines of the main
 * file have a `round`, because several rounds can read the same shared file.
 */
export function sourceLines(doc: Doc, file: string, base?: Doc): readonly SourceLine[] {
  const config = readConfig(doc);
  const lines = config.lines.get(file) ?? [];
  const isMain = file === doc.files.entry;
  const old = base && readConfig(base).lines.get(isMain ? base.files.entry : file);
  const matches = base && matchLines(textsOf(old ?? []), textsOf(lines));
  const kept = keptLinesIn(config, file);
  const isRead = isMain || isImported(config, file);

  return lines.map((line, at) => {
    const parts = hiddenPartsOf(line.text, doc.files, doc.oldSecrets);
    const round = isMain
      ? config.rounds.find(({ from, end }) => from <= at && at <= end)
      : undefined;
    const field = isRead ? (kept.has(at) ? "kept" : fieldOf(line)) : undefined;
    return {
      number: at + 1,
      kind: line.kind,
      text: replaceParts(line.text, parts, () => COVER),
      ...valuePlace(line, parts),
      isChanged: matches?.[at] === null,
      isSecret: parts.length > 0,
      isUnknown:
        line.kind === "other" || (line.kind === "setting" && settingOf(line.key) === undefined),
      ...(round && { round: round.id }),
      ...(field && { field }),
    };
  });
}

/** A byte order mark goes to another line when one is put before the first. */
function textsOf(lines: readonly Line[]): readonly string[] {
  return lines.map(({ text }, at) => (at === 0 ? withoutByteOrderMark(text) : text));
}

function isImported({ serverLines, rounds }: Config, file: string): boolean {
  return [serverLines, ...rounds.map((round) => round.lines)].some((lines) =>
    lines.some((line) => line.file === file),
  );
}

function keptLinesIn(config: Config, file: string): ReadonlySet<number> {
  const kept = [
    ...serverKeptLinesOf(config),
    ...config.rounds.flatMap((round) => keptLinesOf(round, config)),
  ];
  const places = kept.flatMap((lines) => lines.places);
  return new Set(places.filter((place) => place.file === file).map(({ line }) => line));
}

function fieldOf(line: Line): SourceLine["field"] {
  if (line.kind === "import") return "imports";
  const isShown = line.kind === "setting" || secretStateOf(line) === "off";
  return isShown ? controlOf(line.key) : undefined;
}

/** Where the value is in the text with covered secrets. */
function valuePlace(
  { kind, value, valueAt }: Line,
  parts: readonly Part[],
): Pick<SourceLine, "valueAt" | "valueEnd"> {
  if (value === "" || (kind !== "setting" && kind !== "import")) return { valueAt: 0, valueEnd: 0 };
  const moved = (at: number) =>
    parts
      .filter(([start]) => start < at)
      .reduce((to, [start, end]) => to + COVER.length - (Math.min(end, at) - start), at);
  return { valueAt: moved(valueAt), valueEnd: moved(valueAt + value.length) };
}
