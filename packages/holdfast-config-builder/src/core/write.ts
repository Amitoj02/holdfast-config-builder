import { knownAs, modeOf, SHIPS, SHIPS_PRESET, sideOf } from "./data/game";
import { playableIn, PLAYER_RANGES, ROUND_FIELDS, SERVER_FIELDS } from "./fields";
import type { ConfigFiles } from "./files";
import type { SecretSetting } from "./secrets";
import type {
  ClassLimit,
  RoundField,
  RoundValues,
  ServerField,
  ServerValues,
  ShipLine,
} from "./types";

export interface NewRound extends Partial<Omit<RoundValues, "map_name" | "game_mode">> {
  readonly map_name: string;
  readonly game_mode: string;
}

export interface NewConfig {
  readonly server: Partial<Omit<ServerValues, SecretSetting>> & { readonly server_name: string };
  readonly rounds: readonly NewRound[];
}

/** What each side of a new round at sea has, with the other ships at 0 so that they can be raised. */
const FLEET: readonly ShipLine[] = SHIPS.flatMap(({ id }) =>
  ["British", "French"].map((side) => ({
    ship: id,
    count: id === "Frigate50gun" ? 2 : id === "Schooner8gun" ? 1 : 0,
    side,
    color: null,
    place: null,
  })),
);

/** What a new round has, for the modes that use it. Optional rules and the sides are not in it. */
const ROUND_DEFAULTS = {
  round_time_minutes: 20,
  reinforcements_per_faction: 500,
  wave_spawn_time_seconds: 10,
  wave_spawn_vehicle_time_seconds: 20,
  spawn_immunity_timer: 5,
  max_player_respawns: -1,
  allow_midround_spawning: true,
  faction_balancing: true,
  faction_balancing_discrepancy_amount: 8,
  allow_faction_switching: true,
  allow_spectating: true,
  minimum_players: -1,
  maximum_players: 150,
  friendly_fire: false,
  damage_split: 0,
  friendly_fire_melee_bounce: false,
  conquest_tick_reward: 3,
  conquest_max_tickets: 7500,
  conquest_ticker_time_seconds: 1,
  conquest_tickets_per_capture: 100,
  conquest_territory_lock_time_seconds: 0,
  amount_of_rounds: 5,
  round_spawn_close_timer_seconds: 30,
  ships: FLEET,
  population: { verylow: true, low: true, medium: true, high: true },
} satisfies Partial<RoundValues>;

/** What a new config has for the whole server. */
export const SERVER_DEFAULTS = {
  server_region: "europe",
  server_welcome_message: "Welcome!",
  network_broadcast_mode: "Standard",
  population_low_min_players: 30,
  population_medium_min_players: 50,
  population_high_min_players: 100,
  artillery_fieldgun_respawn_timer: 120,
  artillery_rocketlauncher_respawn_timer: 120,
  map_rotation_start_randomise: false,
  map_voting_enabled: false,
  map_voting_duration: 15,
  map_voting_max_choices: 3,
  map_voting_history_count: 3,
  map_voting_allow_same_map: false,
} satisfies Partial<ServerValues>;

/** A round with everything that its mode uses, and nothing that it doesn't. */
export function completeRound(round: NewRound): Partial<RoundValues> {
  const mode = modeOf(round.game_mode);
  const [first, second] = mode?.era === "ww1" ? ["Allied", "Central"] : ["French", "British"];
  const attacker = round.faction_attacking ?? (round.faction_defending === first ? second : first);
  const all = {
    ...ROUND_DEFAULTS,
    ...withoutGaps(round),
    faction_attacking: attacker,
    faction_defending: round.faction_defending ?? (attacker === second ? first : second),
    population: { ...ROUND_DEFAULTS.population, ...withoutGaps(round.population ?? {}) },
  };
  const isSea = mode?.isSea === true;
  const isArena = mode?.isArena === true;
  const hasTickets = mode?.hasTickets === true;
  const unused: Partial<Record<RoundField, boolean>> = {
    reinforcements_per_faction: mode?.id === "ArmyConquest",
    wave_spawn_vehicle_time_seconds: isSea,
    faction_balancing_discrepancy_amount: !all.faction_balancing,
    damage_split: !all.friendly_fire,
    friendly_fire_melee_bounce: all.friendly_fire,
    conquest_tick_reward: !hasTickets,
    conquest_max_tickets: !hasTickets,
    conquest_ticker_time_seconds: !hasTickets,
    conquest_tickets_per_capture: !hasTickets,
    conquest_territory_lock_time_seconds: !hasTickets,
    amount_of_rounds: !isArena,
    round_spawn_close_timer_seconds: !isArena,
    ships: !isSea,
    sappers_attacking_starting_materials: isSea,
    sappers_defending_starting_materials: isSea,
  };
  return Object.fromEntries(
    Object.entries(all).filter(([field]) => unused[field as RoundField] !== true),
  );
}

/** The lines of a new round in full, from its comment to its end marker, without line endings. */
export function writeRound(round: NewRound, number: number): readonly string[] {
  const values = completeRound(round);
  return [
    roundComment(number, round.map_name, values.faction_attacking ?? ""),
    "!map_rotation start",
    ...ROUND_FIELDS.flatMap(({ id }) => roundLines(id, values)),
    "!map_rotation end",
  ];
}

/** The lines of one field of a round. Empty when it has no value. */
export function roundLines(field: RoundField, values: Partial<RoundValues>): readonly string[] {
  switch (field) {
    case "population":
      return PLAYER_RANGES.flatMap((range) =>
        settingLine(playableIn(range), values.population?.[range]),
      );
    case "ships":
      // The preset has to come first. An empty list leaves the ships to the map.
      return values.ships?.length
        ? [`ships_preset ${SHIPS_PRESET}`, ...values.ships.map(shipLine)]
        : [];
    case "limits":
      return limitLines(values.limits ?? []);
    default:
      return settingLine(field, values[field]);
  }
}

export function shipLine({ ship, count, side, color }: ShipLine): string {
  return `ships_spawn ${ship} ${count} ${side} ${color ?? (side === "French" ? 4 : 0)}`;
}

export function limitLine({ point, class: soldier, count }: ClassLimit): string {
  return `spawn_override ${point} ${soldier} ${count}`;
}

function limitLines(limits: readonly ClassLimit[]): readonly string[] {
  const points = [...new Set(limits.map(({ point }) => point))].sort();
  return points.flatMap((point) => {
    const here = limits.filter((limit) => limit.point === point);
    const usedBy = here.find((limit) => limit.usedBy !== null)?.usedBy ?? null;
    return [spawnComment(point, usedBy), ...here.map(limitLine)];
  });
}

/** `# Round 1: Spanish Farm, France attacks`. */
export function roundComment(number: number, map: string, attacker: string): string {
  const side = knownAs("side", attacker)?.name ?? attacker;
  const verb = sideOf(attacker)?.isPlural ? "attack" : "attacks";
  return plainText(`# Round ${number}: ${knownAs("map", map)?.name ?? map}, ${side} ${verb}`);
}

/** `# Spawn A: attackers`. */
export function spawnComment(point: string, usedBy: ClassLimit["usedBy"]): string {
  return usedBy === null ? `# Spawn ${point}` : `# Spawn ${point}: ${usedBy}`;
}

/** The spawn point that such a comment is about, or undefined for any other comment. */
export function pointIn(comment: string): string | undefined {
  return /^# Spawn (\S+?)(?:: (?:attackers|defenders))?$/.exec(comment.trim())?.[1];
}

/** `# Friday Lineup`, or only `#` for a name without a letter that a comment can have. */
export function titleComment(name: string): string {
  return `# ${plainText(name)}`.trimEnd();
}

/** A whole new file. */
export function writeConfig(name: string, { server, rounds }: NewConfig): ConfigFiles {
  const values: Partial<ServerValues> = { ...SERVER_DEFAULTS, ...withoutGaps(server) };
  const title = titleComment(name);
  const lines = title === "#" ? [] : [title];
  let group: string | undefined;
  for (const field of SERVER_FIELDS) {
    const written = serverLines(field.id, values);
    if (written.length === 0) continue;
    if (field.group !== group && lines.length > 0) lines.push("");
    group = field.group;
    lines.push(...written);
  }
  if (values.map_voting_enabled) {
    lines.push(`map_voting_gameplay_modes ${votingModes(rounds.map((round) => round.game_mode))}`);
  }
  for (const [index, round] of rounds.entries()) lines.push("", ...writeRound(round, index + 1));
  const entry = fileNameFor(name);
  return { entry, files: [{ name: entry, text: `${lines.join("\n")}\n` }] };
}

function serverLines(field: ServerField, values: Partial<ServerValues>): readonly string[] {
  // Switched off, because everybody can look up what stands there.
  if (field === "server_admin_password") return ["#server_admin_password <ADMIN_PASSWORD>"];
  const isForVoting = field.startsWith("map_voting_") && field !== "map_voting_enabled";
  if (isForVoting && !values.map_voting_enabled) return [];
  return settingLine(field, values[field]);
}

/** The modes that players can vote for: each one in the rotation, once. */
export function votingModes(modes: readonly string[]): string {
  return [...new Set(modes)].join(" ") || "ArmyBattlefield";
}

/** One line, or none for a value that isn't there. A line break would start another setting. */
function settingLine(key: string, value: string | number | boolean | undefined): readonly string[] {
  const text = String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim();
  return text === "" ? [] : [`${key} ${text}`];
}

function withoutGaps<T extends object>(values: T): T {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  ) as unknown as T;
}

/** Text for a comment. `Café` becomes `Cafe`, and letters that have no plain form are left out. */
function plainText(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[^ -~]/g, "")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** `Friday Lineup` → `friday-lineup.txt`. */
export function fileNameFor(name: string): string {
  const words = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .match(/[a-z0-9]+/g);
  return `${words?.join("-") ?? "config"}.txt`;
}
