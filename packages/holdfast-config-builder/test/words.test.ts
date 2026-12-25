import { describe, expect, it } from "vitest";
import { ROUND_FIELDS, SERVER_FIELDS } from "../src/core/fields";
import type { ConfigFile } from "../src/core/files";
import { openDoc, readConfig } from "../src/core/read";
import { coverOf } from "../src/core/secrets";
import type { Config, Field, KeptLines, PlayerRanges, Round } from "../src/core/types";
import {
  capital,
  isUsed,
  keptLinesOf,
  labelOf,
  list,
  nameOf,
  nounOf,
  plural,
  rangesOf,
  runsWith,
  say,
  sayCovered,
  sayPlayers,
  searchWordsOf,
  serverKeptLinesOf,
  sideDoes,
  whyUnused,
} from "../src/core/words";

function open(text: string, shared: Record<string, string> = {}, isNew = false): Config {
  const files: ConfigFile[] = [{ name: "main.txt", text }];
  for (const [name, text] of Object.entries(shared)) files.push({ name, text });
  return readConfig(openDoc({ entry: "main.txt", files }, { isNew }));
}

/** A config with one round of these lines. */
function openRound(lines: readonly string[], shared?: Record<string, string>) {
  const text = ["!map_rotation start", ...lines, "!map_rotation end", ""].join("\n");
  const config = open(text, shared);
  return { config, round: config.rounds[0]! };
}

const round = (...lines: string[]): Round => openRound(lines).round;
const labels = (kept: readonly KeptLines[]) => kept.map(({ label }) => label);

const EVERY: PlayerRanges = { verylow: true, low: true, medium: true, high: true };
const NEVER: PlayerRanges = { verylow: false, low: false, medium: false, high: false };

describe("small words", () => {
  it("counts", () => {
    expect(plural(1, "round")).toBe("1 round");
    expect(plural(0, "round")).toBe("0 rounds");
    expect(plural(2, "copy", "copies")).toBe("2 copies");
  });

  it("puts an and before the last of a list", () => {
    expect(list([])).toBe("");
    expect(list(["a"])).toBe("a");
    expect(list(["a", "b"])).toBe("a and b");
    expect(list(["a", "b", "c"])).toBe("a, b and c");
  });

  it("speaks of one country and of an alliance", () => {
    expect(sideDoes("French", "attack")).toBe("France attacks");
    expect(sideDoes("allied", "attack")).toBe("Allied Powers attack");
    expect(sideDoes("Spanish", "defend")).toBe("Spanish defends");
    expect(capital("sides swapped")).toBe("Sides swapped");
    expect(capital("")).toBe("");
  });
});

describe("names", () => {
  it("gives the names that players know, in any letter case", () => {
    expect(nameOf("map", "FortChristiana")).toBe("Fort Christina");
    expect(nameOf("map", "egypt")).toBe("Tahir Desert");
    expect(nameOf("mode", "ArmySiege")).toBe("Army Siege");
    expect(nameOf("side", "prussian")).toBe("Prussia");
    expect(nameOf("class", "FlagBearer")).toBe("Flag Bearer");
    expect(nameOf("class", "FlagBearer", "many")).toBe("Flag Bearers");
    expect(nameOf("ship", "Frigate50gun")).toBe("50-Gun Frigate");
    expect(nameOf("region", "usaeast")).toBe("USA East");
  });

  it("gives the text itself for what nobody knows", () => {
    expect(nameOf("map", "MadeUpValley")).toBe("MadeUpValley");
    expect(nameOf("class", "Wizard", "many")).toBe("Wizard");
  });
});

describe("fields", () => {
  it("names every control, alone and inside a sentence", () => {
    for (const { id } of [...ROUND_FIELDS, ...SERVER_FIELDS]) {
      expect(labelOf(id), id).toMatch(/^[A-Z]/);
      expect(nounOf(id), id).toMatch(/^[a-z]/);
    }
    expect(labelOf("faction_balancing")).toBe("Keep sides even");
    expect(nounOf("faction_balancing")).toBe("keeping sides even");
    expect(nounOf("spawn_immunity_timer")).toBe("spawn protection");
    expect(searchWordsOf("population")).toContain("verylow");
    expect(searchWordsOf("map_name")).toBe("");
  });

  it("says values in words", () => {
    const { config } = openRound([]);
    expect(say("round_time_minutes", 1, config)).toBe("1 minute");
    expect(say("round_time_minutes", -1, config)).toBe("no time limit");
    expect(say("wave_spawn_time_seconds", 10, config)).toBe("every 10 seconds");
    expect(say("damage_split", 50, config)).toBe("50% goes back to the attacker");
    expect(say("damage_split", 0, config)).toBe("none");
    expect(say("max_player_respawns", -1, config)).toBe("unlimited");
    expect(say("minimum_players", -1, config)).toBe("no minimum");
    expect(say("allow_spectating", false, config)).toBe("not allowed");
    expect(say("faction_attacking", "British", config)).toBe("Britain");
    expect(say("population", EVERY, config)).toBe("any number of players");
    expect(say("map_name_override", "Hill 7", config)).toBe("“Hill 7”");
    expect(say("frontlines_mode", true, config)).toBe("Frontlines");
    expect(say("server_region", "southkorea", config)).toBe("South Korea");
  });

  it("counts the ships of both sides", () => {
    const { config } = openRound([]);
    const ship = { ship: "Gunboat", side: "British", color: 0, place: null };
    expect(
      say(
        "ships",
        [
          { ...ship, count: 2 },
          { ...ship, count: 1 },
        ],
        config,
      ),
    ).toBe("3 ships");
    expect(say("ships", [], config)).toBe("the map's own ships");
  });

  it("hides a secret that the file repeats, and none of the words that are always there", () => {
    const config = open("server_password holder\nserver_admin_password <ADMIN_PASSWORD>\n");
    const said = (field: Field, value: unknown) =>
      sayCovered(field, value, config, coverOf(config));
    expect(said("server_welcome_message", "Ask the holder")).toBe("“Ask the ••••••••”");
    expect(said("map_name", "holder")).toBe("••••••••");
    expect(said("server_admin_password", "placeholder")).toBe("a placeholder");
  });

  it("says about a secret only what is there", () => {
    const { config } = openRound([]);
    expect(say("server_password", "typed", config)).toBe("set");
    expect(say("server_password", "held", config)).toBe("set");
    expect(say("server_password", "off", config)).toBe("none");
    expect(say("server_admin_password", "typed", config)).toBe("your own");
    expect(say("server_admin_password", "placeholder", config)).toBe("a placeholder");
    expect(say("server_admin_password", "off", config)).toBe("not set");
    expect(say("discord_webhook_warning_id", "empty", config)).toBe("empty");
  });
});

describe("isUsed", () => {
  it("follows the mode", () => {
    const conquest = round("game_mode ArmyConquest");
    expect(isUsed(conquest, "conquest_max_tickets")).toBe(true);
    expect(isUsed(conquest, "reinforcements_per_faction")).toBe(false);
    expect(isUsed(conquest, "ships")).toBe(false);

    const offensive = round("game_mode Offensive");
    expect(isUsed(offensive, "conquest_max_tickets")).toBe(true);
    expect(isUsed(offensive, "reinforcements_per_faction")).toBe(true);

    const sea = round("game_mode navalbattlefield", "sappers_attacking_starting_materials 70");
    expect(isUsed(sea, "ships")).toBe(true);
    expect(isUsed(sea, "wave_spawn_vehicle_time_seconds")).toBe(false);
    expect(isUsed(sea, "sappers_attacking_starting_materials")).toBe(false);

    expect(isUsed(round("game_mode MeleeArena"), "amount_of_rounds")).toBe(true);
    expect(isUsed(round("game_mode ArmySiege"), "amount_of_rounds")).toBe(false);
  });

  it("follows the other rules of the round", () => {
    const on = round("friendly_fire true", "faction_balancing false");
    expect(isUsed(on, "damage_split")).toBe(true);
    expect(isUsed(on, "friendly_fire_melee_bounce")).toBe(false);
    expect(isUsed(on, "faction_balancing_discrepancy_amount")).toBe(false);
    expect(isUsed(round("friendly_fire FALSE"), "friendly_fire_melee_bounce")).toBe(true);
  });

  it("counts a rule as used when the round has it and doesn't say more", () => {
    const written = round("damage_split 50", "conquest_max_tickets 100");
    expect(isUsed(written, "damage_split")).toBe(true);
    expect(isUsed(written, "conquest_max_tickets")).toBe(true);
    expect(isUsed(written, "friendly_fire_melee_bounce")).toBe(false);
    expect(isUsed(written, "ships")).toBe(false);

    const unclear = round("friendly_fire true", "friendly_fire false", "damage_split 5 # five");
    expect(isUsed(unclear, "damage_split")).toBe(true);
    const unknownMode = round("game_mode MadeUpMode", "amount_of_rounds 5");
    expect(isUsed(unknownMode, "amount_of_rounds")).toBe(true);
    expect(isUsed(unknownMode, "ships")).toBe(false);
    expect(isUsed(unknownMode, "wave_spawn_vehicle_time_seconds")).toBe(true);
  });

  it("doesn't use rules that only a missing shared file could set", () => {
    const { round } = openRound(["game_mode ArmySiege", "import rules.txt"]);
    expect(round.values.limits.state).toBe("unknown");
    expect(isUsed(round, "limits")).toBe(false);
    expect(isUsed(round, "damage_split")).toBe(false);
    expect(isUsed(round, "friendly_fire")).toBe(true);
  });

  it("only uses the rules that somebody added", () => {
    expect(isUsed(round("game_mode ArmySiege"), "melee_weapons_only")).toBe(false);
    expect(isUsed(round("melee_weapons_only false"), "melee_weapons_only")).toBe(true);
    expect(isUsed(round("spawn_override A Rifleman 4"), "limits")).toBe(true);
    expect(whyUnused("limits")).toBe("Add it under Add a rule");
  });

  it("says why not", () => {
    expect(whyUnused("damage_split")).toBe("Only used while friendly fire is on");
    expect(whyUnused("reinforcements_per_faction")).toBe("Conquest rounds use tickets instead");
    expect(whyUnused("map_voting_duration")).toBe("Only used while voting is on");
    expect(whyUnused("map_name")).toBe("");
  });
});

describe("player ranges", () => {
  const { config } = openRound([]);
  const quiet: PlayerRanges = { ...NEVER, verylow: true, low: true };

  it("uses the numbers of the config, or the game's own", () => {
    expect(rangesOf(config).map(({ label }) => label)).toEqual(["0–29", "30–49", "50–99", "100+"]);
    const own = open("population_low_min_players 20\npopulation_high_min_players 120\n");
    expect(rangesOf(own).map(({ label }) => label)).toEqual(["0–19", "20–49", "50–119", "120+"]);
  });

  it("says when a round runs", () => {
    expect(sayPlayers(EVERY, config)).toBe("any number of players");
    expect(sayPlayers(EVERY, config, "short")).toBe("");
    expect(sayPlayers(NEVER, config)).toBe("never");
    expect(sayPlayers(NEVER, config, "short")).toBe("Never runs");
    expect(sayPlayers(quiet, config)).toBe("fewer than 50 players");
    expect(sayPlayers(quiet, config, "short")).toBe("Under 50 players");
    expect(sayPlayers({ ...NEVER, high: true }, config)).toBe("100 or more players");
    expect(sayPlayers({ ...NEVER, high: true }, config, "short")).toBe("100+ players");
    const split = { ...NEVER, low: true, high: true };
    expect(sayPlayers(split, config)).toBe("30–49 players, or 100 or more players");
    expect(sayPlayers(split, config, "short")).toBe("30–49 players, 100+ players");
  });

  it("doesn't guess ranges that the file leaves out", () => {
    expect(sayPlayers({ medium: true, high: true }, config)).toBe("unknown");
    expect(sayPlayers({}, config, "short")).toBe("unknown");
  });

  it("doesn't name numbers that aren't clear", () => {
    const twice = open("population_medium_min_players 40\npopulation_medium_min_players 60\n");
    expect(sayPlayers(quiet, twice)).toBe("unknown");
    expect(sayPlayers(EVERY, twice)).toBe("any number of players");
    expect(sayPlayers(NEVER, twice)).toBe("never");
  });

  it.each([
    ["don't climb", "population_low_min_players 60\npopulation_medium_min_players 50\n"],
    ["don't climb above the usual ones", "population_high_min_players 40\n"],
    ["are the same", "population_low_min_players 50\npopulation_medium_min_players 50\n"],
    ["leave nothing for the first range", "population_low_min_players 0\n"],
    ["are set twice", "population_medium_min_players 40\npopulation_medium_min_players 60\n"],
  ])("uses the names of the ranges when their numbers %s", (_, numbers) => {
    const odd = open(numbers);
    expect(rangesOf(odd).map(({ label }) => label)).toEqual([
      "First range",
      "Second range",
      "Third range",
      "Fourth range",
    ]);
    for (const id of ["verylow", "low", "medium", "high"]) {
      expect(sayPlayers({ ...NEVER, [id]: true }, odd), id).toBe("unknown");
    }
    expect(sayPlayers(EVERY, odd)).toBe("any number of players");
    expect(sayPlayers(NEVER, odd)).toBe("never");
  });

  it("tells whether a round runs with a number of players", () => {
    const some = openRound(["population_low_playable true", "population_high_playable false"]);
    expect(runsWith(some.round, 30, some.config)).toBe("yes");
    expect(runsWith(some.round, 200, some.config)).toBe("no");
    expect(runsWith(some.round, 60, some.config)).toBe("unknown");
    expect(runsWith(round("map_name Highlands"), 60, config)).toBe("unknown");
  });
});

describe("lines without a control", () => {
  it("sums them up in plain words", () => {
    const { config, round } = openRound([
      "map_name SpanishFarm",
      "time_hour 14",
      "weather_preset Rain",
      "# Keep this one short",
      ...Array.from({ length: 120 }, (_, at) => `objects_override Barrel ${at} 0 0 0 0 0`),
      "",
      "rc delayed 60 broadcast Charge",
      "rc delayed 90 broadcast Charge again",
      "rc set characterRunSpeed 2",
      "# spawn_override A Rifleman 4",
    ]);
    const kept = keptLinesOf(round, config);
    expect(labels(kept)).toEqual([
      "120 placed objects",
      "2 timed commands",
      "1 command at the start of the round",
      "weather and time of day",
      "1 switched-off line",
      "1 comment",
    ]);
    expect(kept.map(({ kind }) => kind)).toEqual([
      ...Array.from({ length: 4 }, () => "rule"),
      "off",
      "comment",
    ]);
    expect(kept[3]).toEqual({
      id: "weather",
      kind: "rule",
      label: "weather and time of day",
      places: [
        { file: "main.txt", line: 2 },
        { file: "main.txt", line: 3 },
      ],
      shared: null,
      isUnknown: false,
      isMisplaced: false,
      code: ["time_hour 14", "weather_preset Rain"],
    });
  });

  it("puts lines that nobody knows into one entry, before the others", () => {
    const { config, round } = openRound([
      "sappers_buildlimit ExplosiveBarrel attacking 2",
      "regiment_halftime_marker second-half",
      "12 34 56",
    ]);
    const [unknown, ...others] = keptLinesOf(round, config);
    expect(unknown).toMatchObject({
      label: "2 lines not recognised",
      isUnknown: true,
      code: ["regiment_halftime_marker second-half", "12 34 56"],
    });
    expect(labels(others)).toEqual(["1 build limit for sappers"]);
  });

  it("leaves out what a control shows", () => {
    const { config, round } = openRound([
      "map_name Highlands",
      "import rules.txt",
      "# Spawn A: attackers",
      "spawn_override A Rifleman 4",
      "Friendly_Fire true",
      "friendly_fire false",
    ]);
    expect(keptLinesOf(round, config)).toEqual([]);
  });

  it("keeps the lines of a shared file apart", () => {
    const { config, round } = openRound(["time_hour 8", "import shared/rules.txt"], {
      "shared/rules.txt": "# Our rules\ntime_dynamic true\nfriendly_fire true\n",
    });
    expect(
      keptLinesOf(round, config).map(({ label, shared, places }) => [label, shared, places]),
    ).toEqual([
      ["weather and time of day", null, [{ file: "main.txt", line: 1 }]],
      ["weather and time of day", "shared/rules.txt", [{ file: "shared/rules.txt", line: 1 }]],
      ["1 comment", "shared/rules.txt", [{ file: "shared/rules.txt", line: 0 }]],
    ]);
    const ids = keptLinesOf(round, config).map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("shows settings that stand in the wrong part of the file", () => {
    const config = open(
      [
        "round_time_minutes 20",
        "server_port 20100",
        "!map_rotation start",
        "server_region usa",
        "!map_rotation end",
        "",
        "server_name Late",
        "maximum_queue_size 10",
        "import more.txt",
        "",
        "# The second half",
        "!map_rotation start",
        "!map_rotation end",
        "# The end",
        "",
      ].join("\n"),
    );
    const told = (kept: readonly KeptLines[]) =>
      kept.map(({ label, isMisplaced }) => [label, isMisplaced]);
    expect(told(keptLinesOf(config.rounds[0]!, config))).toEqual([
      ["1 setting for the whole server, inside this round", true],
    ]);
    expect(told(serverKeptLinesOf(config))).toEqual([
      ["1 round setting outside the rounds", true],
      ["2 settings for the whole server, after the first round", true],
      ["1 shared file outside the rounds", true],
      ["network ports", false],
      ["1 comment", false],
    ]);
  });

  it("mentions the modes in the vote only when they aren't those of the rounds", () => {
    const rounds = "!map_rotation start\ngame_mode ArmySiege\n!map_rotation end\n".repeat(2);
    const kept = (modes: string) =>
      labels(serverKeptLinesOf(open(`map_voting_gameplay_modes ${modes}\n${rounds}`)));
    expect(kept("ArmySiege")).toEqual([]);
    expect(kept("ArmySiege ArmyConquest")).toEqual(["modes in the vote"]);
  });

  it("doesn't mention the name at the top of a file that was made here", () => {
    const text = "# Friday Lineup\n\nserver_name Friday\n";
    expect(serverKeptLinesOf(open(text, {}, true))).toEqual([]);
    expect(labels(serverKeptLinesOf(open(text)))).toEqual(["1 comment"]);
  });

  it("never shows a secret", () => {
    const config = open(
      [
        "server_admin_password not-a-real-password-1",
        "#server_password not-a-real-password-2",
        "# Tell them not-a-real-password-1",
        "",
        "!map_rotation start",
        "rc login not-a-real-password-3",
        "server_password not-a-real-password-4",
        "#server_admin_password not-a-real-password-5",
        "odd_setting not-a-real-password-1",
        "!map_rotation end",
        "discord_webhook_warning_token not-a-real-token",
        "",
      ].join("\n"),
    );
    const kept = [...serverKeptLinesOf(config), ...keptLinesOf(config.rounds[0]!, config)];
    expect(labels(kept)).toEqual([
      "1 setting for the whole server, after the first round",
      "1 comment",
      "1 line not recognised",
      "1 setting for the whole server, inside this round",
      "1 command at the start of the round",
      "1 switched-off line",
    ]);
    expect(JSON.stringify(kept)).not.toContain("not-a-real");
    for (const { code, places } of kept) expect(code).toHaveLength(places.length);
  });
});
