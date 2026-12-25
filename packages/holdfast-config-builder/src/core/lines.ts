import { settingOf } from "./data/settings";
import type { Line, Place } from "./types";

/** Takes a file apart. Joining `text` and `ending` of all lines gives the same text again. */
export function readLines(text: string): readonly Line[] {
  const lines: Line[] = [];
  let skip = byteOrderMarkOf(text).length;
  for (const [, line = "", ending = ""] of text.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/g)) {
    if (line === "" && ending === "") break;
    lines.push(readLine(line, ending as Line["ending"], skip));
    skip = 0;
  }
  return lines;
}

export function joinLines(lines: readonly Pick<Line, "text" | "ending">[]): string {
  return lines.map(({ text, ending }) => text + ending).join("");
}

export function placeOf({ file, line }: Place): Place {
  return { file, line };
}

/** Each line once, also when a round imports the same file twice. */
export function withoutRepeats<T extends Place>(places: readonly T[]): readonly T[] {
  return [...new Map(places.map((place) => [`${place.line} ${place.file}`, place])).values()];
}

/** The byte order mark that a text can start with, or nothing. It isn't a part of the first line. */
export function byteOrderMarkOf(text: string): string {
  return text.startsWith("\uFEFF") ? "\uFEFF" : "";
}

export function withoutByteOrderMark(text: string): string {
  return text.slice(byteOrderMarkOf(text).length);
}

/** Whether a line sets this, in any letter case. One that is switched off sets nothing. */
export function isSetting({ kind, key }: Line, name: string): boolean {
  return kind === "setting" && key.toLowerCase() === name;
}

function readLine(text: string, ending: Line["ending"], skip: number): Line {
  const nameAt = afterBlanks(text, skip);
  const line = { text, ending, key: "", value: "", valueAt: text.length, tail: "", isOff: false };
  if (nameAt === text.length) return { ...line, kind: "blank" };

  const mark = /(?:#|\/\/)[#/ \t]*/y;
  mark.lastIndex = nameAt;
  if (mark.test(text)) {
    const parts = partsOf(text, mark.lastIndex);
    if (settingOf(parts.key) === undefined) return { ...line, kind: "comment" };
    return { ...line, ...parts, kind: "comment", isOff: true };
  }

  const parts = partsOf(text, nameAt);
  switch (parts.key.toLowerCase()) {
    case "!map_rotation": {
      const kind = parts.value.toLowerCase();
      return kind === "start" || kind === "end"
        ? { ...line, ...parts, kind }
        : { ...line, kind: "other" };
    }
    case "import":
      return parts.value === ""
        ? { ...line, kind: "other" }
        : { ...line, ...parts, kind: "import" };
    default:
      return /^[a-z_]/i.test(parts.key)
        ? { ...line, ...parts, kind: "setting" }
        : { ...line, kind: "other" };
  }
}

/** The name that starts at a place, its value and what is behind the value. */
function partsOf(text: string, nameAt: number): Pick<Line, "key" | "value" | "valueAt" | "tail"> {
  let nameEnd = nameAt;
  while (nameEnd < text.length && !isBlank(text[nameEnd])) nameEnd++;
  const key = text.slice(nameAt, nameEnd);
  const valueAt = afterBlanks(text, nameEnd);

  const isText = settingOf(key)?.isText ?? false;
  const blankAt = isText ? -1 : text.slice(nameEnd).search(/[ \t](?:#|\/\/)/);
  const tail = blankAt < 0 ? "" : text.slice(nameEnd + blankAt + 1);

  let valueEnd = text.length - tail.length;
  while (valueEnd > valueAt && isBlank(text[valueEnd - 1])) valueEnd--;
  return { key, value: text.slice(valueAt, valueEnd), valueAt, tail };
}

function afterBlanks(text: string, from: number): number {
  let at = from;
  while (at < text.length && isBlank(text[at])) at++;
  return at;
}

/** Nobody knows what the game makes of other blanks, so they count as a part of the text. */
function isBlank(character: string | undefined): boolean {
  return character === " " || character === "\t";
}
