import { SERVER_FIELDS } from "../fields";
import { withoutRepeats } from "../lines";
import { coverOf } from "../secrets";
import type { Config, Field, Value } from "../types";
import { KIND_OF } from "./work";

/** One of the lines that nobody can be sure about. */
interface Unsure {
  readonly file: string;
  readonly line: number;
  /** What the line says, or null for a secret. */
  readonly raw: string | null;
  readonly tail: string;
}

/** Why a setting is shown and can't be edited, or null when it can. */
export function whyLocked(config: Config, field: Field, value: Value<unknown>): string | null {
  if (value.state === "unknown") return mayBeIn(value.missing);
  if (value.state !== "unclear") return null;

  const { files } = config.doc;
  const isSecret = KIND_OF.get(field) === "secret";
  const lines = value.places.map(({ file, line }, index): Unsure => ({
    file,
    line,
    raw: isSecret ? null : coverOf(config)(value.raws[index] ?? ""),
    tail: config.lines.get(file)?.[line]?.tail ?? "",
  }));
  if (value.reason === "twice") {
    const part = SERVER_FIELDS.some(({ id }) => id === field) ? "file" : "round";
    const once = withoutRepeats(lines);
    if (once.length === 1) {
      const [often, extra] =
        lines.length === 2 ? ["twice", "line"] : [`${lines.length} times`, "lines"];
      return `This ${part} reads ${once[0]!.file} ${often}. Remove the extra ${extra} under Edit as text.`;
    }
    const said = once.map((line, index) => ({
      ...line,
      who: line.file === files.entry ? `${index === 0 ? "This" : "this"} ${part}` : line.file,
    }));
    return `${sayTwice(field, said)}. Which one counts is not documented.`;
  }

  const [{ file, raw, tail } = { file: "", raw: null, tail: "" }] = lines;
  const who = file === files.entry ? "The file" : file;
  if (value.reason === "tail") {
    const mark = tail.startsWith("//") ? "//" : "#";
    const start = raw === null ? `There is a ${mark} behind the value` : `${who} says “${raw}”`;
    return `${start}. Whether the server reads past the ${mark} is not documented.`;
  }
  return raw
    ? `${who} says “${raw}”, and the builder can't tell what that means.`
    : `${who} has this setting without a value.`;
}

function sayTwice(field: Field, lines: readonly (Unsure & { readonly who: string })[]): string {
  const [first, ...others] = lines;
  if (first === undefined) return "";
  if (others.some(({ file }) => file !== first.file)) {
    if (first.raw === null) {
      return `${first.who} sets it, and ${others.map(({ who }) => who).join(" and ")} too`;
    }
    const rest = others.map(({ who, raw }) => `${who} to ${raw}`).join(" and ");
    return `${first.who} sets it to ${first.raw}, and ${rest}`;
  }
  const often = `${first.who} sets it ${lines.length === 2 ? "twice" : `${lines.length} times`}`;
  if (first.raw === null) return often;
  const raws = lines.map(({ raw }) => `to ${raw}`);
  const unit = lines.every(({ raw }) => /^\d+$/.test(raw ?? "")) ? unitOf(field) : "";
  return `${often}, ${raws.slice(0, -1).join(", ")} and ${raws.at(-1)}${unit}`;
}

function unitOf(field: Field): string {
  if (field === "round_time_minutes") return " minutes";
  return /_(?:seconds|timer|duration)$/.test(field) ? " seconds" : "";
}

export function mayBeIn(missing: readonly string[]): string {
  return `Not in this file. It may be set in ${missing.join(" or ")}.`;
}
