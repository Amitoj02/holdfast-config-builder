/** Where something stands in a config, for the lists of problems and changes. */
import { valueOf } from "./read";
import { coverOf } from "./secrets";
import type { Config, Line, Place, Round, Value } from "./types";
import { coveredName, type Cover } from "./words";

/** `Round 3, Fort Christina`, or `Round 3` when nobody can tell its map. */
export function roundTitle({ number, values }: Round, cover: Cover): string {
  const map = valueOf(values.map_name);
  return map === undefined
    ? `Round ${number}`
    : `Round ${number}, ${coveredName("map", map, cover)}`;
}

/** A round, a shared file, or the rest of the main file. */
export interface Home {
  /** The id of the round, the name of the file, or `server`. */
  readonly id: string;
  readonly title: string;
  readonly round?: string;
}

export function homeOf(config: Config, { file, line }: Place): Home {
  if (file !== config.doc.files.entry) return { id: file, title: file };
  const round = config.rounds.find(({ from, end }) => line >= from && line <= end);
  return round === undefined ? { id: "server", title: "Whole server" } : homeOfRound(config, round);
}

export function homeOfRound(config: Config, round: Round): Home {
  return { id: round.id, title: roundTitle(round, coverOf(config)), round: round.id };
}

export function placesOf(value: Value<unknown>): readonly Place[] {
  return value.state === "set" || value.state === "unclear" ? value.places : [];
}

export function lineAt({ lines }: Config, { file, line }: Place): Line {
  return lines.get(file)![line]!;
}

/** What lines say, without secrets. */
export function codeOf(config: Config, places: readonly Place[]): readonly string[] {
  const text = places.map((place) => lineAt(config, place).text).join("\n");
  return coverOf(config)(text).split("\n");
}
