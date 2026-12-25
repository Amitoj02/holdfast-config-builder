/** Problems of single rounds, and settings that nobody can read for sure. */
import { mapOf, modeOf, MODES, SHIPS_PRESET, shownAs, sideOf } from "./data/game";
import { setRule, whyLocked } from "./edit/rules";
import { NAMED_FIELDS, ROUND_FIELDS, SERVER_FIELDS } from "./fields";
import { isSetting, withoutRepeats } from "./lines";
import { codeOf, placesOf, roundTitle } from "./places";
import { sharedFileOf, valueOf } from "./read";
import { coverOf } from "./secrets";
import type { Config, Field, Problem, Round, RoundField, Value } from "./types";
import { NAME_KINDS } from "./values";
import { capital, coveredName, labelOf, nounOf, rangesOf, sayNoShips } from "./words";

export function roundProblems(config: Config, round: Round): readonly Problem[] {
  return [
    ...noMap(round),
    ...longProtection(config, round),
    ...manyPlayers(config, round),
    ...wrongSides(config, round),
    ...otherNames(config, round),
    ...unlistedMode(config, round),
    ...neverRuns(config, round),
    ...shipsWithoutPreset(config, round),
    ...lonelyClasses(config, round),
    ...unclearValues(config, round),
  ];
}

const SIDES = ["faction_attacking", "faction_defending"] as const;

/** A problem of one rule of a round. */
function problemOf(
  round: Round,
  field: RoundField,
  said: Omit<Problem, "round" | "field" | "places">,
): Problem {
  return { ...said, round: round.id, field, places: placesOf(round.values[field]) };
}

function setTo(
  { id }: Round,
  field: "spawn_immunity_timer" | "maximum_players",
  value: number,
  label: string,
): NonNullable<Problem["fix"]> {
  return { label, run: (doc, shared) => setRule(doc, id, field, value, shared) };
}

/** A round without a map. While a shared file is missing, nobody can say that there is none. */
function noMap(round: Round): readonly Problem[] {
  if (round.values.map_name.state !== "unset") return [];
  return [
    problemOf(round, "map_name", {
      id: `nomap:${round.id}`,
      level: "warn",
      title: `Round ${round.number} has no map`,
      why: "What the server does with it is not documented. Press Change map to pick one.",
    }),
  ];
}

function longProtection(config: Config, round: Round): readonly Problem[] {
  const cover = coverOf(config);
  const protection = valueOf(round.values.spawn_immunity_timer) ?? 0;
  if (protection <= 5) return [];
  return [
    problemOf(round, "spawn_immunity_timer", {
      id: `immunity:${round.id}`,
      level: "block",
      title: `${roundTitle(round, cover)}: spawn protection is ${cover(String(protection))} seconds`,
      why: "Holdfast allows 5 seconds at most. What the server does with a higher number is not documented.",
      fix: setTo(round, "spawn_immunity_timer", 5, "Set to 5 seconds"),
    }),
  ];
}

function manyPlayers(config: Config, round: Round): readonly Problem[] {
  const cover = coverOf(config);
  const players = valueOf(round.values.maximum_players) ?? 0;
  const many = `${roundTitle(round, cover)}: ${cover(String(players))} players`;
  const problems: Problem[] = [];
  if (players > 64 && hasNetworkMode(config, "Competitive")) {
    problems.push(
      problemOf(round, "maximum_players", {
        id: `net:${round.id}`,
        level: "block",
        title: `${many} is too many for Competitive network mode`,
        why: "That mode is limited to 64 players on the whole server.",
        fix: setTo(round, "maximum_players", 64, "Limit to 64 players"),
      }),
    );
  }
  if (players > 250) {
    problems.push(
      problemOf(round, "maximum_players", {
        id: `max:${round.id}`,
        level: "block",
        title: `${many} is over the game's limit`,
        why: "Holdfast stops at 250 players.",
        fix: setTo(round, "maximum_players", 200, "Limit to 200 players"),
      }),
    );
  } else if (players > 200) {
    problems.push(
      problemOf(round, "maximum_players", {
        id: `max:${round.id}`,
        level: "warn",
        title: `${many} is more than Holdfast supports`,
        why: "Up to 200 is officially supported. Above that, expect the server to struggle.",
      }),
    );
  }
  return problems;
}

/** Sides that can't fight in the mode of the round, and ships for a side that has none. */
function wrongSides(config: Config, round: Round): readonly Problem[] {
  const { id, values } = round;
  const mode = modeOf(valueOf(values.game_mode) ?? "");
  if (mode === undefined) return [];
  const at = roundTitle(round, coverOf(config));
  const atSea = "Only Britain and France fight at sea.";
  const problems = SIDES.flatMap((field): readonly Problem[] => {
    const side = sideOf(valueOf(values[field]) ?? "");
    if (side === undefined) return [];
    if (mode.isSea && !side.isSea) {
      return [
        problemOf(round, field, {
          id: `${field}:${id}`,
          level: "block",
          title: `${at}: ${sayNoShips(side.id)}`,
          why: atSea,
        }),
      ];
    }
    if (side.era === mode.era) return [];
    return [
      problemOf(round, field, {
        id: `era:${field}:${id}`,
        level: "warn",
        title: `${at}: ${side.name} ${side.isPlural ? "don't" : "doesn't"} fight in ${mode.name}`,
        why:
          mode.era === "ww1"
            ? "Frontlines rounds are between the Allied Powers and the Central Powers."
            : "The Allied Powers and the Central Powers only fight in Frontlines rounds.",
      }),
    ];
  });

  const landed = (valueOf(values.ships) ?? [])
    .map((ship) => sideOf(ship.side))
    .find((side) => side?.isSea === false);
  if (!mode.isSea || landed === undefined) return problems;
  const ships = problemOf(round, "ships", {
    id: `ships:${id}`,
    level: "block",
    title: `${at}: there are ships for ${landed.name}`,
    why: atSea,
  });
  return [...problems, ships];
}

/** Names as people see them in the game, where a config file has other ones. */
function otherNames(config: Config, round: Round): readonly Problem[] {
  const at = roundTitle(round, coverOf(config));
  return NAMED_FIELDS.flatMap((field): readonly Problem[] => {
    const named = shownAs(NAME_KINDS[field]!, valueOf(round.values[field]) ?? "");
    if (named === undefined) return [];
    return [
      problemOf(round, field, {
        id: `name:${field}:${round.id}`,
        level: "warn",
        title: `${at}: ${named.name} has another name in config files`,
        why: `There it is ${named.id}. The server may not know the name that this file has.`,
        fix: {
          label: `Write ${named.id}`,
          run: (doc, shared) => setRule(doc, round.id, field, named.id, shared),
        },
      }),
    ];
  });
}

function unlistedMode(config: Config, round: Round): readonly Problem[] {
  const map = mapOf(valueOf(round.values.map_name) ?? "");
  const mode = modeOf(valueOf(round.values.game_mode) ?? "");
  // The official lists only have the modes of today, so they say nothing about a mode's old name.
  if (!map || !mode || !MODES.includes(mode) || map.modes.includes(mode.id)) return [];
  return [
    problemOf(round, "game_mode", {
      id: `pair:${round.id}`,
      level: "warn",
      title: `${roundTitle(round, coverOf(config))} is not listed for ${mode.name}`,
      why: "The round may load without working objectives or spawn points.",
    }),
  ];
}

function neverRuns(config: Config, round: Round): readonly Problem[] {
  const ranges = valueOf(round.values.population);
  if (!ranges || rangesOf(config).some(({ id }) => ranges[id] !== false)) return [];
  return [
    problemOf(round, "population", {
      id: `never:${round.id}`,
      level: "warn",
      title: `${roundTitle(round, coverOf(config))} never runs`,
      why: "Every player range is off, so the server skips it. That is fine if you are saving it for later.",
    }),
  ];
}

function shipsWithoutPreset(config: Config, round: Round): readonly Problem[] {
  const placeOf = (name: string) =>
    round.lines.findIndex(({ content }) => isSetting(content, name));
  const [preset, firstShip] = [placeOf("ships_preset"), placeOf("ships_spawn")];
  const isAbove = preset >= 0 && preset < firstShip;
  // The preset may be in a file that isn't there.
  const hasAllFiles = round.imports.every((path) => sharedFileOf(config.doc.files, path));
  if (firstShip < 0 || isAbove || !hasAllFiles) return [];
  return [
    problemOf(round, "ships", {
      id: `preset:${round.id}`,
      level: "warn",
      title: `${roundTitle(round, coverOf(config))}: the list of ships may not count`,
      why: `Holdfast wants the line ships_preset ${SHIPS_PRESET} above the first ship. Write it there under Edit as text.`,
      help: "edit-text",
    }),
  ];
}

/** Spawn points where only one class is left. */
function lonelyClasses(config: Config, round: Round): readonly Problem[] {
  const cover = coverOf(config);
  const limits = (valueOf(round.values.limits) ?? []).filter(({ count }) => count > 0);
  return [...new Set(limits.map(({ point }) => point))].flatMap((point): readonly Problem[] => {
    const here = limits.filter((limit) => limit.point === point);
    const [one, ...others] = new Set(here.map((limit) => limit.class));
    if (one === undefined || others.length > 0) return [];
    return [
      problemOf(round, "limits", {
        id: `only:${round.id}:${point}`,
        level: "warn",
        title: `${roundTitle(round, cover)}: only ${coveredName("class", one, cover, "many")} can spawn at ${cover(point)}`,
        why: `Your list replaces the classes at spawn ${cover(point)}. Add every class that should be able to spawn there.`,
      }),
    ];
  });
}

// ── Settings that nobody can read for sure ──

/** Labels that aren't a name for a thing, so they stand in quotes inside a sentence. */
const QUOTED: ReadonlySet<Field> = new Set<Field>([
  "population",
  "maximum_players",
  "minimum_players",
  "melee_weapons_only",
  "population_low_min_players",
  "population_medium_min_players",
  "population_high_min_players",
  "artillery_fieldgun_respawn_timer",
  "artillery_rocketlauncher_respawn_timer",
]);
/** Labels that are about more than one thing. */
const MANY: ReadonlySet<Field> = new Set<Field>([
  "faction_attacking",
  "faction_defending",
  "reinforcements_per_faction",
  "max_player_respawns",
  "allow_spectating",
  "conquest_tickets_per_capture",
  "conquest_tick_reward",
  "amount_of_rounds",
  "ships",
  "limits",
  "sappers_attacking_starting_materials",
  "sappers_defending_starting_materials",
  "map_voting_max_choices",
  "map_voting_history_count",
  "map_voting_allow_same_map",
]);

/** The settings of a round, or of the whole server, that nobody can read for sure. */
export function unclearValues(config: Config, round: Round | null): readonly Problem[] {
  const { entry } = config.doc.files;
  const values: Readonly<Record<string, Value<unknown>>> = round?.values ?? config.server;
  return (round ? ROUND_FIELDS : SERVER_FIELDS).flatMap(({ id: field }): readonly Problem[] => {
    const value = values[field];
    if (value?.state !== "unclear") return [];
    const { reason, places } = value;
    const count = places.length;
    const files = [...new Set(places.map(({ file }) => file))];
    const isInFile = files.length === 1 && withoutRepeats(places).length === count;
    const shared = files.find((file) => isInFile && file !== entry);
    const at = shared ?? (round && roundTitle(round, coverOf(config)));
    const is = QUOTED.has(field)
      ? `“${labelOf(field)}” is`
      : `${nounOf(field)} ${MANY.has(field) ? "are" : "is"}`;

    const what = {
      twice: `set ${count === 2 ? "twice" : `${count} times`}`,
      tail: "followed by a note",
      unreadable: "not readable",
    }[reason];
    const stays = ["The line stays", "Both lines stay"][count - 1] ?? "All of these lines stay";
    return [
      {
        id: `unclear:${shared ?? round?.id ?? "server"}:${field}`,
        level: "warn",
        title: at === null ? capital(`${is} ${what}`) : `${at}: ${is} ${what}`,
        why: `${whyLocked(config, field, value)} ${stays} exactly as written.`,
        code: codeOf(config, places),
        round: round?.id,
        field,
        places,
      },
    ];
  });
}

/** Whether the server has one of these modes, in any letter case. */
export function hasNetworkMode({ server }: Config, ...modes: readonly string[]): boolean {
  const mode = valueOf(server.network_broadcast_mode)?.toLowerCase();
  return modes.some((name) => name.toLowerCase() === mode);
}
