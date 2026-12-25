import { describe, expect, it } from "vitest";

import { MAPS } from "../src/core/data/game";
import { settingOf } from "../src/core/data/settings";
import { ROUND_FIELDS } from "../src/core/fields";
import { openDoc, readConfig, valueOf } from "../src/core/read";
import type { ClassLimit } from "../src/core/types";
import { isUsed } from "../src/core/words";
import { completeRound, fileNameFor, writeConfig, writeRound } from "../src/core/write";

const SERVER = { server_name: "Test server" };
const FARM = { map_name: "SpanishFarm", game_mode: "ArmyBattlefield" };
const SEA = { map_name: "RandomWaters", game_mode: "NavalBattlefield" };

const textOf = (name: string, config: Parameters<typeof writeConfig>[1]): string =>
  writeConfig(name, config).files[0]?.text ?? "";
const namesIn = (lines: readonly string[]): readonly string[] =>
  lines.filter((line) => /^[a-z]/.test(line)).map((line) => line.split(" ", 1)[0] ?? "");
const limit = (
  point: string,
  soldier: string,
  count: number,
  usedBy: ClassLimit["usedBy"],
): ClassLimit => ({ point, class: soldier, count, usedBy, place: null });

describe("writeRound", () => {
  it("writes every rule, because nobody knows what a round takes from the one before it", () => {
    expect(writeRound(FARM, 1).join("\n")).toBe(
      `
# Round 1: Spanish Farm, France attacks
!map_rotation start
map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
faction_attacking French
faction_defending British
reinforcements_per_faction 500
wave_spawn_time_seconds 10
wave_spawn_vehicle_time_seconds 20
spawn_immunity_timer 5
max_player_respawns -1
allow_midround_spawning true
faction_balancing true
faction_balancing_discrepancy_amount 8
allow_faction_switching true
allow_spectating true
minimum_players -1
maximum_players 150
friendly_fire false
friendly_fire_melee_bounce false
population_verylow_playable true
population_low_playable true
population_medium_playable true
population_high_playable true
!map_rotation end`.trim(),
    );
  });

  it("writes the values that it is given, false and 0 as well", () => {
    const lines = writeRound(
      { ...FARM, round_time_minutes: 45, allow_spectating: false, wave_spawn_time_seconds: 0 },
      1,
    );
    expect(lines).toContain("round_time_minutes 45");
    expect(lines).toContain("allow_spectating false");
    expect(lines).toContain("wave_spawn_time_seconds 0");
  });

  it("fills in what is given as undefined", () => {
    const round = { ...FARM, round_time_minutes: undefined, population: { low: undefined } };
    expect(writeRound(round, 1)).toEqual(writeRound(FARM, 1));
  });

  it("leaves the player ranges that aren't given switched on", () => {
    const lines = writeRound({ ...FARM, population: { verylow: false } }, 1);
    expect(lines.filter((line) => line.startsWith("population_"))).toEqual([
      "population_verylow_playable false",
      "population_low_playable true",
      "population_medium_playable true",
      "population_high_playable true",
    ]);
  });

  it("writes only one of the two rules about teammates, by friendly fire", () => {
    expect(namesIn(writeRound({ ...FARM, friendly_fire: false }, 1))).not.toContain("damage_split");
    const withFriendlyFire = writeRound({ ...FARM, friendly_fire: true, damage_split: 50 }, 1);
    expect(withFriendlyFire).toContain("damage_split 50");
    expect(namesIn(withFriendlyFire)).not.toContain("friendly_fire_melee_bounce");
  });

  it("leaves out the allowed difference when sides aren't kept even", () => {
    const names = namesIn(writeRound({ ...FARM, faction_balancing: false }, 1));
    expect(names).not.toContain("faction_balancing_discrepancy_amount");
  });

  it("uses tickets in place of reinforcements in Army Conquest", () => {
    const lines = writeRound({ map_name: "Causeways", game_mode: "ArmyConquest" }, 1);
    expect(namesIn(lines)).not.toContain("reinforcements_per_faction");
    expect(lines.filter((line) => line.startsWith("conquest_"))).toEqual([
      "conquest_tick_reward 3",
      "conquest_max_tickets 7500",
      "conquest_ticker_time_seconds 1",
      "conquest_tickets_per_capture 100",
      "conquest_territory_lock_time_seconds 0",
    ]);
  });

  it("uses tickets and reinforcements in Offensive, between the sides of Frontlines", () => {
    const lines = writeRound({ map_name: "Foxhole", game_mode: "Offensive" }, 3);
    expect(lines[0]).toBe("# Round 3: Foxhole, Allied Powers attack");
    expect(lines).toContain("faction_defending Central");
    expect(lines).toContain("conquest_max_tickets 7500");
    expect(lines).toContain("reinforcements_per_faction 500");
  });

  it("adds the rounds of a Melee Arena", () => {
    const lines = writeRound({ map_name: "SacredArena", game_mode: "MeleeArena" }, 1);
    expect(lines).toContain("amount_of_rounds 5");
    expect(lines).toContain("round_spawn_close_timer_seconds 30");
  });

  it("puts the ship preset before the ships, which the server needs, and leaves land rules out", () => {
    const lines = writeRound({ ...SEA, sappers_attacking_starting_materials: 70 }, 1);
    const at = lines.indexOf("ships_preset 37");
    expect(lines.slice(at, at + 3)).toEqual([
      "ships_preset 37",
      "ships_spawn Frigate50gun 2 British 0",
      "ships_spawn Frigate50gun 2 French 4",
    ]);
    expect(lines.filter((line) => line.startsWith("ships_spawn"))).toHaveLength(12);
    expect(namesIn(lines)).not.toContain("wave_spawn_vehicle_time_seconds");
    expect(namesIn(lines)).not.toContain("sappers_attacking_starting_materials");
  });

  it("writes the ships that it is given, and none for the map's own ships", () => {
    const ship = { ship: "Gunboat", count: 3, side: "French", color: 2, place: null };
    const lines = writeRound({ ...SEA, ships: [ship] }, 1);
    expect(lines.filter((line) => line.startsWith("ships_"))).toEqual([
      "ships_preset 37",
      "ships_spawn Gunboat 3 French 2",
    ]);
    expect(writeRound({ ...SEA, ships: [] }, 1).join()).not.toContain("ships_");
  });

  it("leaves out ships on land", () => {
    expect(writeRound({ ...FARM, ships: [] }, 1)).toEqual(writeRound(FARM, 1));
    expect(completeRound(FARM)).not.toHaveProperty("ships");
  });

  it("groups class limits by spawn point and says who uses it only when that is known", () => {
    const limits = [
      limit("B", "Dragoon", 0, "defenders"),
      limit("A", "Rifleman", 4, "attackers"),
      limit("C", "Surgeon", 2, null),
      limit("A", "ArmyLineInfantry", 200, "attackers"),
    ];
    const lines = writeRound({ ...FARM, limits }, 1);
    const at = lines.indexOf("# Spawn A: attackers");
    expect(lines.slice(at, at + 7)).toEqual([
      "# Spawn A: attackers",
      "spawn_override A Rifleman 4",
      "spawn_override A ArmyLineInfantry 200",
      "# Spawn B: defenders",
      "spawn_override B Dragoon 0",
      "# Spawn C",
      "spawn_override C Surgeon 2",
    ]);
  });

  it("adds the optional rules only when they are given", () => {
    const lines = writeRound(
      {
        ...FARM,
        map_name_override: "Farmhouse brawl",
        melee_weapons_only: true,
        sappers_attacking_starting_materials: 70,
        sappers_defending_starting_materials: 0,
      },
      1,
    );
    expect(lines[3]).toBe("map_name_override Farmhouse brawl");
    expect(lines).toContain("melee_weapons_only true");
    expect(lines).toContain("sappers_attacking_starting_materials 70");
    expect(lines).toContain("sappers_defending_starting_materials 0");
    expect(writeRound({ ...FARM, map_name_override: " " }, 1)).toEqual(writeRound(FARM, 1));
  });

  it("never lets a side fight itself when only one side is given", () => {
    expect(completeRound({ ...FARM, faction_attacking: "British" }).faction_defending).toBe(
      "French",
    );
    expect(completeRound({ ...FARM, faction_defending: "French" }).faction_attacking).toBe(
      "British",
    );
    expect(completeRound({ ...FARM, faction_attacking: "Russian" }).faction_defending).toBe(
      "British",
    );
  });

  it("writes a map and a mode that nobody knows as they are", () => {
    const lines = writeRound({ map_name: "MyTownMap", game_mode: "SomethingNew" }, 2);
    expect(lines[0]).toBe("# Round 2: MyTownMap, France attacks");
    expect(lines).toContain("game_mode SomethingNew");
  });

  it("keeps a line break in a text from starting a line of its own", () => {
    const lines = writeRound({ ...FARM, map_name_override: "One\r\nserver_password two" }, 1);
    expect(lines).toContain("map_name_override One server_password two");
  });
});

describe("writeConfig", () => {
  it("puts the settings for the whole server first, in blocks", () => {
    expect(textOf("My night", { server: SERVER, rounds: [] })).toBe(
      `
# My night

server_name Test server
server_region europe
#server_admin_password <ADMIN_PASSWORD>
server_welcome_message Welcome!

network_broadcast_mode Standard

population_low_min_players 30
population_medium_min_players 50
population_high_min_players 100

artillery_fieldgun_respawn_timer 120
artillery_rocketlauncher_respawn_timer 120

map_rotation_start_randomise false
map_voting_enabled false
`.trimStart(),
    );
  });

  it("keeps the placeholder of the admin password switched off, because everybody can read it", () => {
    const lines = textOf("Test", { server: SERVER, rounds: [FARM, SEA] }).split("\n");
    expect(lines.filter((line) => /[<>]/.test(line))).toEqual([
      "#server_admin_password <ADMIN_PASSWORD>",
    ]);
  });

  it("writes the settings of the voting all together, because the game once froze without them", () => {
    const text = textOf("Test", {
      server: { ...SERVER, map_voting_enabled: true, map_voting_max_choices: 4 },
      rounds: [FARM, { map_name: "Causeways", game_mode: "ArmyConquest" }, FARM],
    });
    expect(text.slice(text.indexOf("map_voting"), text.indexOf("\n\n# Round 1"))).toBe(
      [
        "map_voting_enabled true",
        "map_voting_duration 15",
        "map_voting_max_choices 4",
        "map_voting_history_count 3",
        "map_voting_allow_same_map false",
        "map_voting_gameplay_modes ArmyBattlefield ArmyConquest",
      ].join("\n"),
    );
  });

  it("switches the server to Frontlines only when it is told to", () => {
    const write = (more: object) =>
      textOf("Test", { server: { ...SERVER, ...more }, rounds: [FARM] });
    expect(write({ frontlines_mode: true })).toContain(
      "network_broadcast_mode Standard\nfrontlines_mode true\n",
    );
    expect(write({})).not.toContain("frontlines_mode");
  });

  it("numbers the rounds and puts one blank line before each", () => {
    const text = textOf("Test", { server: SERVER, rounds: [FARM, SEA] });
    expect(text.match(/\n\n# Round .*\n!map_rotation start\n/g)).toEqual([
      "\n\n# Round 1: Spanish Farm, France attacks\n!map_rotation start\n",
      "\n\n# Round 2: Open Waters, France attacks\n!map_rotation start\n",
    ]);
    expect(text.endsWith("\n!map_rotation end\n")).toBe(true);
  });

  it("writes comments in plain letters and leaves the server name as it was typed", () => {
    const text = textOf("Émile’s  Café — Übung", {
      server: { server_name: "Émile’s Café" },
      rounds: [],
    });
    expect(text.startsWith("# Emiles Cafe Ubung\n\nserver_name Émile’s Café\n")).toBe(true);
    expect(textOf("東京", { server: SERVER, rounds: [] }).startsWith("server_name")).toBe(true);
  });

  it("only writes settings that are documented, on every map in every mode", () => {
    for (const { id, modes } of MAPS) {
      for (const game_mode of modes) {
        const text = textOf("Test", {
          server: { ...SERVER, map_voting_enabled: true, frontlines_mode: true },
          rounds: [{ map_name: id, game_mode }],
        });
        expect(text).toMatch(/^[\n -~]+$/);
        expect(text).not.toMatch(/ \n/);
        const names = namesIn(text.split("\n"));
        expect(names.filter((name) => settingOf(name)?.isVerified !== true)).toEqual([]);
      }
    }
  });
});

describe("reading a new file", () => {
  it("finds a value for every control that the round uses, in every mode", () => {
    for (const { id, modes } of MAPS) {
      for (const game_mode of modes) {
        const files = writeConfig("Test", {
          server: SERVER,
          rounds: [{ map_name: id, game_mode }],
        });
        const [round] = readConfig(openDoc(files)).rounds;
        if (round === undefined) throw new Error("There is no round.");
        const fields = ROUND_FIELDS.filter(({ isOptional }) => isOptional !== true);
        for (const { id: field } of fields) {
          const state = isUsed(round, field) ? "set" : "unset";
          expect([id, game_mode, field, round.values[field].state]).toEqual([
            id,
            game_mode,
            field,
            state,
          ]);
        }
      }
    }
  });

  it("gives back ships and class limits as they were given", () => {
    const ships = [{ ship: "Gunboat", count: 3, side: "French", color: 2, place: null }];
    const limits = [limit("A", "Surgeon", 2, "attackers"), limit("B", "Musician", 0, null)];
    const files = writeConfig("Test", { server: SERVER, rounds: [{ ...SEA, ships, limits }] });
    const values = readConfig(openDoc(files)).rounds[0]?.values;
    if (values === undefined) throw new Error("There is no round.");
    const withoutPlace = (entry: object) => ({ ...entry, place: null });
    expect(valueOf(values.ships)?.map(withoutPlace)).toEqual(ships);
    expect(valueOf(values.limits)?.map(withoutPlace)).toEqual(limits);
  });
});

describe("fileNameFor", () => {
  it.each([
    ["Friday Lineup", "friday-lineup.txt"],
    ["  Round 2 / Sunday!  ", "round-2-sunday.txt"],
    ["Émile's Übung", "emile-s-ubung.txt"],
    ["東京", "config.txt"],
    ["../../etc", "etc.txt"],
    ["", "config.txt"],
  ])("makes a name for %j that every system can store", (name, file) => {
    expect(fileNameFor(name)).toBe(file);
  });
});
