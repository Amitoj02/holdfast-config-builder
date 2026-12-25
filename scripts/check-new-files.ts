/**
 * Checks what the package writes into new files against the rules of a private knowledge base:
 *
 *     node scripts/check-new-files.ts <folder>
 *
 * The folder is the one that `generate-data.ts` reads. Its rules have names such as SYN-01, which the
 * messages repeat. This reads the registries by itself and not through the package, so that a mistake
 * there can't hide one here. It checks the samples, every way to start, every mode on every map that is
 * offered, and random configs that are the same in every run.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { runnerImport } from "vite";

import type * as Game from "../packages/holdfast-config-builder/src/core/data/game";
import type { ConfigFiles } from "../packages/holdfast-config-builder/src/core/files";
import type * as Presets from "../packages/holdfast-config-builder/src/core/presets";
import type * as Write from "../packages/holdfast-config-builder/src/core/write";

interface Directive {
  exact_spelling: string;
  status: string;
  scope: string;
  value_type: string;
  repeatable: string;
  allowed_values: string | readonly string[] | null;
  minimum: number | null;
  maximum: number | null;
  notes: string;
}

interface EnumValue {
  value: string | null;
  status: string;
  ruleset: string;
  land_or_naval: string;
  valid_with?: { game_modes_official_maps_page?: readonly string[] | null };
}

const folder = process.argv[2];
if (folder === undefined) throw new Error("Give the folder of the knowledge base.");
const read = <T>(name: string): T => JSON.parse(readFileSync(join(folder, name), "utf8")) as T;
const { directives } = read<{ directives: Directive[] }>("directive-registry.json");
const { categories } = read<{ categories: Record<string, { values: EnumValue[] }> }>(
  "enum-registry.json",
);

/** The values of all lists whose name starts like this, and only those that are safe to write. */
const verified = (prefix: string): ReadonlyMap<string, EnumValue> =>
  new Map(
    Object.entries(categories)
      .filter(([name]) => name.startsWith(prefix))
      .flatMap(([, { values }]) => values)
      .filter(({ status }) => status === "verified")
      .map((entry) => [entry.value ?? "", entry]),
  );
const settings = new Map(directives.map((directive) => [directive.exact_spelling, directive]));
const maps = verified("map_name_");
const arenas = verified("map_name_melee_arena");
const modes = verified("game_mode");
const sides = verified("faction");
const classes = verified("class");
const ships = verified("ship_type");
const lists: Readonly<Record<string, ReadonlyMap<string, EnumValue>>> = {
  map_name: maps,
  game_mode: modes,
  faction_attacking: sides,
  faction_defending: sides,
  server_region: verified("server_region"),
};

const load = async <T>(file: string): Promise<T> => {
  const path = `../packages/holdfast-config-builder/src/core/${file}`;
  const { module } = await runnerImport<T>(fileURLToPath(new URL(path, import.meta.url)), {
    configFile: false,
    logLevel: "error",
  });
  return module;
};
const { MAPS, MODES, SIDES, CLASSES, SHIPS, REGIONS } = await load<typeof Game>("data/game.ts");
const { PRESETS, sampleConfig, longSample } = await load<typeof Presets>("presets.ts");
const { writeConfig } = await load<typeof Write>("write.ts");

// ── The rules ──

const PLACEHOLDER =
  /[<>]|\b(todo|fixme|xxx|changeme|replaceme|yourvalue|changethispassword|defaultadminpwreplace)\b/i;
const PRIVATE = /\d{17}|\d+\.\d+\.\d+\.\d+|:\/\/|discord\.gg/;
const MARKER = /^!map_rotation (start|end)$/;
const words = (text: string): readonly string[] => text.trim().split(/\s+/);
/** What every round has to say itself, because nobody knows what it takes from the one before. */
const EVERY_ROUND = words(`
  map_name game_mode round_time_minutes faction_attacking faction_defending
  wave_spawn_time_seconds spawn_immunity_timer max_player_respawns allow_midround_spawning
  faction_balancing allow_faction_switching allow_spectating minimum_players maximum_players
  friendly_fire population_verylow_playable population_low_playable population_medium_playable
  population_high_playable
`);
const TICKETS = words(`
  conquest_tick_reward conquest_max_tickets conquest_ticker_time_seconds
  conquest_tickets_per_capture conquest_territory_lock_time_seconds
`);
const ARENA = words("amount_of_rounds round_spawn_close_timer_seconds");
const SHIP_RULES = words("ships_preset ships_spawn");
const LAND_RULES = words(`
  wave_spawn_vehicle_time_seconds sappers_attacking_starting_materials
  sappers_defending_starting_materials
`);
const VOTING = words(`
  map_voting_duration map_voting_max_choices map_voting_history_count map_voting_allow_same_map
  map_voting_gameplay_modes
`);

/** Why a value isn't one that the setting takes, or null. */
function wrongValue(setting: Directive, value: string): string | null {
  const parts = value.split(" ");
  const list = lists[setting.exact_spelling];
  if (list !== undefined) return list.has(value) ? null : "the value is not in the registry";
  switch (setting.exact_spelling) {
    case "ships_preset":
      return value === "37" ? null : "only preset 37 is documented";
    case "ships_spawn": {
      const [ship = "", count = "", side = "", color = ""] = parts;
      const isRight = ships.has(ship) && /^\d+$/.test(count) && /^(British|French)$/.test(side);
      return isRight && /^\d+$/.test(color) && parts.length === 4 ? null : "not a ship line";
    }
    case "spawn_override": {
      const [point = "", soldier = "", count = ""] = parts;
      const isRight = /^[A-Z]$/.test(point) && classes.has(soldier) && /^\d+$/.test(count);
      return isRight && parts.length === 3 ? null : "not a class limit";
    }
    case "map_voting_gameplay_modes":
      if (new Set(parts).size < parts.length) return "a mode is there twice";
      return parts.every((mode) => modes.has(mode)) ? null : "a mode is not in the registry";
  }
  if (Array.isArray(setting.allowed_values) && !setting.allowed_values.includes(value)) {
    return `has to be one of ${setting.allowed_values.join(", ")}`;
  }
  if (setting.value_type.startsWith("integer")) {
    if (!/^(0|-?[1-9]\d*)$/.test(value)) return "not a whole number";
    if (Number(value) < 0 && !setting.notes.includes("-1")) return "a minus is not documented";
    if (setting.minimum !== null && Number(value) < setting.minimum) return "below the minimum";
    if (setting.maximum !== null && Number(value) > setting.maximum) return "above the maximum";
    return null;
  }
  return setting.value_type.startsWith("string") || Array.isArray(setting.allowed_values)
    ? null
    : `nothing here knows the type ${setting.value_type}`;
}

type Problem = (why: string) => void;

/** One line on its own: how it is written, its name and its value. */
function checkSetting(text: string, isInRound: boolean, problem: Problem): void {
  const [key = ""] = text.split(" ", 1);
  const value = text.slice(key.length + 1);
  if (!/^[a-z][a-z0-9_]* [^ ]/.test(text)) problem("SYN-01: not a name, one blank and a value");
  if (/[";]|[,;]$/.test(text)) problem("SYN-03, SYN-04: a quote or an end that doesn't belong");
  if (text.includes("#")) problem("SYN-06: a # behind the start of the line");
  if (PLACEHOLDER.test(text) || /\b(EXAMPLE|PLACEHOLDER)\b/.test(text)) {
    problem("SYN-11: a placeholder on a line that is switched on");
  }
  if (PRIVATE.test(text)) problem("SEC-02 to SEC-05: an address, a link or an id");
  const setting = settings.get(key);
  if (setting === undefined) return problem("SYN-09, DIR-01: not in the registry");
  if (setting.status !== "verified") problem(`DIR-02: its status is ${setting.status}`);
  if (setting.scope !== "both" && setting.scope !== (isInRound ? "rotation" : "global")) {
    problem(`SYN-17, DIR-03: it belongs to ${setting.scope}`);
  }
  const wrong = wrongValue(setting, value);
  if (wrong !== null) problem(`DIR-04, DIR-05, ENU-01: ${wrong}`);
}

/** What a round or the part for the whole server says, by the names of the settings. */
type Said = ReadonlyMap<string, readonly string[]>;

function checkRepeats(said: Said, problem: Problem): void {
  for (const [key, values] of said) {
    if (values.length > 1 && settings.get(key)?.repeatable === "no") {
      problem(`DIR-08: ${key} is there twice`);
    }
    // The entry is named by its first two words, and by the side as well for ships.
    const entries = values.map((value) => {
      const [first, second, third] = value.split(" ");
      return key === "ships_spawn" ? `${first} ${third}` : `${first} ${second}`;
    });
    if (new Set(entries).size < values.length) problem(`DIR-09: ${key} has an entry twice`);
  }
}

function checkRound(said: Said, isFrontlines: boolean, problem: Problem): void {
  const value = (key: string) => said.get(key)?.[0] ?? "";
  const need = (keys: readonly string[], isUsed: boolean, why: string) => {
    for (const key of keys) {
      if (said.has(key) !== isUsed) problem(`${why}: ${key} ${isUsed ? "is missing" : "is there"}`);
    }
  };
  const mode = value("game_mode");
  const map = maps.get(value("map_name"));
  const isSea = modes.get(mode)?.land_or_naval !== "land";
  const isWithFriendlyFire = value("friendly_fire") === "true";
  need(EVERY_ROUND, true, "SYN-18");
  need(["reinforcements_per_faction"], mode !== "ArmyConquest", "SYN-18");
  need(["damage_split"], isWithFriendlyFire, "SYN-18");
  need(["friendly_fire_melee_bounce"], !isWithFriendlyFire, "DIR-06");
  need(
    ["faction_balancing_discrepancy_amount"],
    value("faction_balancing") === "true",
    "SYN-18, DIR-06",
  );
  need(TICKETS, mode === "ArmyConquest" || mode === "Offensive", "SYN-18, CMP-04");
  need(ARENA, mode === "MeleeArena", "SYN-18");
  need(SHIP_RULES, isSea, "SYN-18, CMP-03");
  if (isSea) need(LAND_RULES, false, "CMP-03");
  else need(["wave_spawn_vehicle_time_seconds"], true, "SYN-18");
  const keys = [...said.keys()];
  if (keys[0] !== "map_name") problem("the map is not first");
  if (isSea && keys.indexOf("ships_preset") > keys.indexOf("ships_spawn")) {
    problem("DIR-06: ships_preset is not before ships_spawn");
  }

  const documented = map?.valid_with?.game_modes_official_maps_page ?? [];
  // The page with the maps has another mode for one of the arenas. The page with the modes and the
  // list that the arenas are in agree that all of them are for Melee Arena.
  const isArenaPair = mode === "MeleeArena" && arenas.has(value("map_name"));
  if (documented.length > 0 && !documented.includes(mode) && !isArenaPair) {
    problem("CMP-01: not a pair");
  }
  if (documented.length === 0) unknownPairs.add(value("map_name"));
  const attacker = value("faction_attacking");
  const defender = value("faction_defending");
  const ruleset = modes.get(mode)?.ruleset;
  for (const side of [attacker, defender]) {
    if (sides.get(side)?.ruleset !== ruleset) problem(`CMP-02: ${side} is not in ${ruleset}`);
    if (isSea && !/^(British|French)$/.test(side)) problem(`CMP-02: ${side} has no ships`);
  }
  if (attacker === defender) problem("both sides are the same");
  if ((ruleset === "Frontlines") !== isFrontlines) problem("CMP-04: frontlines_mode doesn't fit");
}

const unknownPairs = new Set<string>();
const known: string[] = [];
const problems: string[] = [];
let fileCount = 0;
let lineCount = 0;

/** `expected` is a line with a value that is wrong on purpose. */
function check(title: string, config: ConfigFiles, expected?: string): void {
  const [file] = config.files;
  if (file === undefined || file.name !== config.entry || config.files.length > 1) {
    problems.push(`${title}: not one file`);
    return;
  }
  fileCount++;
  const report = (line: number, why: string) => {
    const text = file.text.split("\n")[line - 1] ?? "";
    const isKnown = expected !== undefined && text === expected;
    (isKnown ? known : problems).push(`${title}, line ${line}: ${why}\n    ${text}`);
  };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*\.txt$/.test(file.name)) report(1, "not a plain file name");
  if (!file.text.endsWith("\n") || file.text.endsWith("\n\n")) report(1, "SYN-08: the end");
  if (/[^\n -~]/.test(file.text)) report(1, "SYN-07, SYN-08: a character outside ASCII");

  let said = new Map<string, string[]>();
  let server: Said | undefined;
  let isInRound = false;
  const landOrSea = new Set<string>();
  const rows = file.text.split("\n").slice(0, -1);
  for (const [index, text] of rows.entries()) {
    lineCount++;
    const problem = (why: string) => report(index + 1, why);
    if (text !== text.trim()) problem("SYN-02, SYN-07: a blank at the start or the end");
    if (text === "" || text.startsWith("#")) {
      if (/^(##|```|~~~)/.test(text)) problem("SYN-12: Markdown");
      continue;
    }
    const marker = MARKER.exec(text)?.[1];
    if (marker === undefined) {
      checkSetting(text, isInRound, problem);
      const [key = ""] = text.split(" ", 1);
      said.set(key, [...(said.get(key) ?? []), text.slice(key.length + 1)]);
      continue;
    }
    if ((marker === "start") === isInRound) problem("SYN-15, SYN-16: the marker doesn't fit");
    checkRepeats(said, problem);
    if (marker === "start") server ??= said;
    else {
      checkRound(said, server?.get("frontlines_mode")?.[0] === "true", problem);
      const place = modes.get(said.get("game_mode")?.[0] ?? "")?.land_or_naval;
      if (place !== undefined && place !== "both") landOrSea.add(place);
    }
    isInRound = marker === "start";
    said = new Map();
  }
  if (isInRound) report(rows.length, "SYN-16: the last round is not closed");
  if (landOrSea.size > 1) report(1, "CMP-03: land and sea are mixed");
  server ??= said;
  if (server.get("network_broadcast_mode")?.length !== 1) report(1, "no network mode");
  const isVoting = server.get("map_voting_enabled")?.[0] === "true";
  for (const key of VOTING) {
    if (server.has(key) !== isVoting) report(1, `DIR-06: ${key} doesn't go with the voting`);
  }
}

// ── The files ──

check("Friday Lineup", sampleConfig().files, "spawn_immunity_timer 8");
check("The long sample", longSample().files);
for (const preset of PRESETS) check(preset.name, preset.files());
check("No rounds", writeConfig("New rotation", { server: { server_name: "Test" }, rounds: [] }));

let pairCount = 0;
for (const map of MAPS) {
  for (const mode of map.modes) {
    pairCount++;
    const isFrontlines = MODES.find(({ id }) => id === mode)?.era === "ww1";
    const server = { server_name: "Test", ...(isFrontlines ? { frontlines_mode: true } : {}) };
    const rounds = [{ map_name: map.id, game_mode: mode }];
    check(`${map.name} in ${mode}`, writeConfig(`${map.name} ${mode}`, { server, rounds }));
  }
}

let seed = 1;
/** A whole number from `from` to `to`. */
function pick(from: number, to: number): number {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return from + ((seed >> 8) % (to - from + 1));
}
const one = <T>(items: readonly T[]): T => items[pick(0, items.length - 1)] as T;
const flip = () => pick(0, 1) === 1;
/** A value, or nothing, so that the package has to fill it in. */
const maybe = <T>(value: T): T | undefined => (flip() ? value : undefined);
const TEXTS = ["Farmhouse brawl", "Round (2 of 3)", "Champs D'Ambre", "  Blanks around  "];
const NAMES = ["Friday Lineup", "Émile's Night", "東京", "Über 50% / Sunday", "Two\nlines"];

type Kind = "land" | "sea" | "ww1";
const kindOf = (mode: (typeof MODES)[number]): Kind =>
  mode.era === "ww1" ? "ww1" : mode.isSea ? "sea" : "land";

function randomRound(kind: Kind): Write.NewRound {
  const mode = one(MODES.filter((candidate) => kindOf(candidate) === kind));
  const map = one(MAPS.filter((candidate) => candidate.modes.includes(mode.id)));
  const offered = SIDES.filter((side) =>
    kind === "ww1" ? side.era === "ww1" : side.era === "naw" && (kind === "land" || side.isSea),
  );
  const attacker = one(offered);
  const defender = one(offered.filter((side) => side !== attacker));
  const points = ["C", "A", "B"].slice(0, pick(0, 3));
  return {
    map_name: map.id,
    game_mode: mode.id,
    faction_attacking: maybe(attacker.id),
    // Without an attacker, the one that is filled in has to be another side than this one.
    faction_defending: maybe(defender.id),
    round_time_minutes: maybe(one([-1, pick(1, 180)])),
    friendly_fire: maybe(flip()),
    friendly_fire_melee_bounce: maybe(flip()),
    damage_split: maybe(pick(0, 100)),
    wave_spawn_time_seconds: maybe(pick(1, 120)),
    wave_spawn_vehicle_time_seconds: maybe(pick(1, 120)),
    reinforcements_per_faction: maybe(pick(0, 2000)),
    population: maybe({ low: flip(), high: maybe(flip()) }),
    spawn_immunity_timer: maybe(pick(0, 5)),
    max_player_respawns: maybe(one([-1, pick(0, 20)])),
    allow_midround_spawning: maybe(flip()),
    faction_balancing: maybe(flip()),
    faction_balancing_discrepancy_amount: maybe(pick(1, 50)),
    allow_faction_switching: maybe(flip()),
    allow_spectating: maybe(flip()),
    maximum_players: maybe(pick(2, 200)),
    minimum_players: maybe(one([-1, pick(0, 50)])),
    conquest_max_tickets: maybe(pick(1, 9999)),
    conquest_tickets_per_capture: maybe(pick(0, 500)),
    conquest_tick_reward: maybe(pick(0, 20)),
    conquest_ticker_time_seconds: maybe(pick(1, 60)),
    conquest_territory_lock_time_seconds: maybe(pick(0, 300)),
    amount_of_rounds: maybe(pick(1, 20)),
    round_spawn_close_timer_seconds: maybe(pick(5, 120)),
    ships: maybe(
      SHIPS.flatMap(({ id }) =>
        ["British", "French"].map((side) => {
          return {
            ship: id,
            count: pick(0, 9),
            side,
            color: maybe(pick(0, 4)) ?? null,
            place: null,
          };
        }),
      ),
    ),
    limits: maybe(
      points.flatMap((point) =>
        CLASSES.filter(flip).map((soldier) => ({
          point,
          class: soldier.id,
          count: pick(0, 200),
          usedBy: one(["attackers", "defenders", null] as const),
          place: null,
        })),
      ),
    ),
    sappers_attacking_starting_materials: maybe(pick(0, 500)),
    sappers_defending_starting_materials: maybe(pick(0, 500)),
    melee_weapons_only: maybe(flip()),
    map_name_override: maybe(one(TEXTS)),
  };
}

const RANDOM_CONFIGS = 400;
for (let number = 1; number <= RANDOM_CONFIGS; number++) {
  const kind = one(["land", "sea", "ww1"] as const);
  const config: Write.NewConfig = {
    server: {
      server_name: one(TEXTS),
      server_region: maybe(one(REGIONS).id),
      server_welcome_message: maybe(one(TEXTS)),
      network_broadcast_mode: maybe(one(["Standard", "Competitive"])),
      frontlines_mode: kind === "ww1" ? true : maybe(false),
      map_rotation_start_randomise: maybe(flip()),
      map_voting_enabled: maybe(flip()),
      map_voting_duration: maybe(pick(5, 60)),
      map_voting_max_choices: maybe(pick(2, 4)),
      map_voting_history_count: maybe(pick(0, 10)),
      map_voting_allow_same_map: maybe(flip()),
    },
    rounds: Array.from({ length: pick(0, 6) }, () => randomRound(kind)),
  };
  check(`Random config ${number}`, writeConfig(one(NAMES), config));
}

for (const problem of problems) console.log(problem);
for (const line of known) console.log(`On purpose: ${line}`);
console.log(`The knowledge base lists no modes for ${[...unknownPairs].sort().join(", ")}.`);
console.log(
  `${fileCount} files with ${lineCount} lines checked: ${pairCount} with one mode on one map, ` +
    `${RANDOM_CONFIGS} random ones, the samples and the ways to start. ${problems.length} problems.`,
);
if (problems.length > 0) process.exitCode = 1;
