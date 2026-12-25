/** What a row of the list says, also for values that nobody can be sure about. */
import { valueOf } from "../../core/read";
import type { Config, Problem, Round, Value } from "../../core/types";
import { capital, nameOf, say, sayPlayers, sideDoes } from "../../core/words";
import { mapNameOf } from "../state/select";

/** For a value that can't be shown: `time not set` or `time unknown`. */
export const wordsFor = ({ state }: Value<unknown>, what: string) =>
  `${what} ${state === "unset" ? "not set" : "unknown"}`;

export function modeOf({ values: { game_mode } }: Round): string {
  const mode = valueOf(game_mode);
  return mode === undefined ? capital(wordsFor(game_mode, "mode")) : nameOf("mode", mode);
}

export function timeOf({ values: { round_time_minutes } }: Round): string {
  const minutes = valueOf(round_time_minutes);
  if (minutes === -1) return "No limit";
  if (minutes !== undefined) return `${minutes} min`;
  return round_time_minutes.state === "unset" ? "" : "Unknown";
}

export function mapOfRound(round: Round): string {
  const { map_name } = round.values;
  return map_name.state === "set" ? mapNameOf(round) : capital(wordsFor(map_name, "map"));
}

/** `, France` behind the word for a side, or nothing when nobody can tell. */
export function sideIn(
  { values }: Round,
  field: "faction_attacking" | "faction_defending",
): string {
  const side = valueOf(values[field]);
  return side === undefined ? "" : `, ${nameOf("side", side)}`;
}

/** `50+ players`, or nothing when it runs with any number. */
export function playersOf({ values: { population } }: Round, config: Config): string {
  const ranges = valueOf(population);
  if (ranges === undefined) return capital(wordsFor(population, "players"));
  const players = sayPlayers(ranges, config, "short");
  return players === "unknown" ? "Players unknown" : players;
}

const isKnown = (players: string) => /\d/.test(players);
const hasTwoRanges = (players: string) => players.includes(", ");
const withoutUnit = (players: string) => players.replaceAll(" players", "");

/** What {@link playersOf} says, in the room that a row has. Next to it is an icon of people. */
export function inRow(players: string, isDense: boolean): string {
  if (hasTwoRanges(players)) return `${withoutUnit(players)}${isDense ? "" : " players"}`;
  return isDense && !isKnown(players) ? capital(players.replace("Players ", "")) : players;
}

/** Why a round doesn't run with a number of players, for a wide and for a narrow list. */
export function whySkipped(
  players: string,
  count: number,
  isDense: boolean,
): readonly [long: string, short: string] {
  if (players === "Never runs") {
    return ["Skipped, never runs", isDense ? "Never runs" : "Skipped, never runs"];
  }
  // One of its ranges is off, and nobody can tell about the others.
  if (!isKnown(players)) return [isDense ? "Skipped" : `Skipped with ${count} players`, "Skipped"];
  const needs = players.toLowerCase();
  const short = withoutUnit(needs);
  if (hasTwoRanges(needs)) {
    return isDense ? [`Needs ${short}`, "Skipped"] : [`Skipped, needs ${short}`, `Needs ${short}`];
  }
  if (isDense) return [`Needs ${short}`, `Needs ${short}`];
  return [
    `Skipped, needs ${needs.replace("+ players", " or more players")}`,
    `Skipped, needs ${short}`,
  ];
}

/** Everything that the row shows, in sentences. */
export function labelOf(
  round: Round,
  config: Config,
  skippedWith: number | null,
  problem: Problem | undefined,
): string {
  const { round_time_minutes, faction_attacking, faction_defending } = round.values;
  const minutes = valueOf(round_time_minutes);
  const attacking = valueOf(faction_attacking);
  const defending = valueOf(faction_defending);
  const time =
    minutes === undefined
      ? wordsFor(round_time_minutes, "time")
      : say("round_time_minutes", minutes, config);
  const attack =
    attacking === undefined
      ? wordsFor(faction_attacking, "attackers")
      : sideDoes(attacking, "attack");
  const defend =
    defending === undefined
      ? wordsFor(faction_defending, "defenders")
      : sideDoes(defending, "defend");
  return [
    `Round ${round.number}, ${mapOfRound(round)}`,
    `${modeOf(round)}, ${time}`,
    capital(`${attack}, ${defend}`),
    playersOf(round, config) || "Runs with any number of players",
    ...(skippedWith === null ? [] : [`Skipped with ${skippedWith} players`]),
    ...(problem ? ["Has a problem to fix"] : []),
  ]
    .map((sentence) => `${sentence}.`)
    .join(" ");
}
