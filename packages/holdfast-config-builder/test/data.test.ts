import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CLASSES,
  classOf,
  isKnownName,
  isListed,
  knownAs,
  mapOf,
  MAPS,
  modeOf,
  MODES,
  REGIONS,
  SHIPS,
  sideOf,
  SIDES,
} from "../src/core/data/game";
import { MAPS as KNOWN_MAPS } from "../src/core/data/generated/maps";
import { NAMES, type NameFacts } from "../src/core/data/generated/names";
import { SETTINGS } from "../src/core/data/generated/settings";
import { KEPT_GROUPS, keptGroupOf } from "../src/core/data/kept";
import { KNOWLEDGE, settingOf } from "../src/core/data/settings";
import { ROUND_FIELDS, SERVER_FIELDS, SHOWN } from "../src/core/fields";
import { SECRET_SETTINGS } from "../src/core/secrets";

const GENERATED = new URL("../src/core/data/generated/", import.meta.url);
const ALL_SETTINGS = SETTINGS.map(({ name }) => settingOf(name)!);

describe("settings", () => {
  it("knows every documented setting", () => {
    expect(KNOWLEDGE).toEqual({ version: "v1", game: "5.20" });
    expect(ALL_SETTINGS).toHaveLength(186);
  });

  it("finds a setting in any letter case and gives its documented spelling", () => {
    expect(settingOf("Friendly_FIRE")).toMatchObject({
      name: "friendly_fire",
      scope: "rotation",
      kind: "switch",
      repeats: false,
      isSecret: false,
      isText: false,
      isVerified: true,
    });
    expect(settingOf("spawn_override")?.repeats).toBe(true);
    expect(settingOf("wind_strength")).toMatchObject({ repeats: null, isVerified: false });
    expect(settingOf("regiment_halftime_marker")).toBeUndefined();
  });

  it("knows which settings are secret", () => {
    const secret = ALL_SETTINGS.filter(({ isSecret }) => isSecret).map(({ name }) => name);
    expect(secret.sort()).toEqual([...SECRET_SETTINGS].sort());
  });

  it("knows which settings are text to the end of the line, where a # is a part of it", () => {
    const text = ALL_SETTINGS.filter(({ isText }) => isText).map(({ name }) => name);
    expect(text).toEqual([
      "map_name_override",
      "rc",
      "server_autorestart_broadcasted_message",
      "server_autoshutdown_broadcasted_message",
      "server_intro_body",
      "server_intro_title",
      "server_name",
      "server_welcome_message",
    ]);
  });

  it("has only the limits that are documented", () => {
    const limited = ALL_SETTINGS.filter(({ min, max }) => min !== undefined || max !== undefined);
    expect(limited.map(({ name, min, max }) => [name, min, max])).toEqual([
      ["all_charge_percent_players_trigger", 0, 1],
      ["map_voting_max_choices", 2, 4],
      ["maximum_queue_size", 0, 50],
      ["spawn_immunity_timer", undefined, 5],
    ]);
  });

  it("has the limits of single words at their places", () => {
    const parts = ALL_SETTINGS.flatMap(({ name, parts }) =>
      (parts ?? []).map(({ after, at, min, max }) => [name, after, at, min, max]),
    );
    // Official examples: `artillery_spawn_override 0 FieldGun`,
    // `objects_override WeaponRack 1 2 3 7 8 9 Rifle_Pattern1800Infantry 4` and
    // `objects_override firearmammobox 1 2 3 7 8 9 Rifle_Pattern1800Infantry 20 2 1`.
    expect(parts).toEqual([
      ["artillery_spawn_override", undefined, 0, 0, undefined],
      ["objects_override", "WeaponRack", 8, 0, 255],
      ["objects_override", "firearmammobox", 8, 0, 255],
      ["objects_override", "firearmammobox", 9, 0, 255],
      ["objects_override", "firearmammobox", 10, 0, 255],
    ]);
  });

  it("knows the short lists of words, and which numbers can have a fraction", () => {
    const lists = ALL_SETTINGS.flatMap(({ name, words }) => (words ? [[name, ...words]] : []));
    expect(lists).toEqual([
      ["all_charge_auto_trigger_mode", "none", "time_only", "percent_only", "percent_or_time"],
      ["faction_randomiser", "both", "attacker", "defender"],
      ["network_broadcast_mode", "Standard", "Competitive"],
      ["server_platform", "None", "Steam", "Xbox", "PSN"],
    ]);
    const decimals = ALL_SETTINGS.filter(({ kind }) => kind === "decimal").map(({ name }) => name);
    expect(decimals).toEqual([
      "all_charge_percent_players_trigger",
      "all_charge_time_trigger",
      "all_charge_trigger_delay",
      "fol_fire_block_duration",
      "fol_ghost_duration",
      "fol_skirmish_distance_threshold",
      "fol_slap_damage",
    ]);
  });

  it("knows which words of a line name something in the game", () => {
    const namesIn = ALL_SETTINGS.flatMap(({ name, names }) =>
      names ? [[name, ...names.map(({ kind, at }) => `${kind} ${at}`)]] : [],
    );
    expect(namesIn).toEqual([
      ["artillery_spawn_override", "artillery 1"],
      ["faction_attacking", "side all"],
      ["faction_defending", "side all"],
      ["firearm_ammo_override", "side 0", "class 1"],
      ["fol_class", "class 0"],
      ["game_mode", "mode all"],
      ["map_name", "map all"],
      ["map_voting_gameplay_modes", "mode each"],
      ["server_region", "region all"],
      ["ships_health_detail_override", "ship 0", "side 1"],
      ["ships_spawn", "ship 0", "side 2"],
      ["ships_spawn_detail_override", "ship 0", "side 1", "class 2"],
      ["spawn_override", "class 1"],
      ["starting_weapons_bayonet_enabled", "side 0", "class 1"],
      ["starting_weapons_selection_override", "side 0", "class 1"],
      ["weapon_class_ammo_override", "side 0", "class 1"],
    ]);
  });

  it("offers only verified settings, each in the part of the file where it belongs", () => {
    for (const [fields, scope] of [
      [ROUND_FIELDS, "rotation"],
      [SERVER_FIELDS, "global"],
    ] as const) {
      for (const name of fields.flatMap(({ settings }) => settings)) {
        const setting = settingOf(name);
        expect(setting, name).toMatchObject({ name, isVerified: true });
        expect([scope, "both"], name).toContain(setting?.scope);
      }
    }
  });
});

describe("the order in which people see the fields", () => {
  it("has every field once, because one without a place would come first", () => {
    const fields = [...ROUND_FIELDS, ...SERVER_FIELDS].map(({ id }) => id);
    expect(SHOWN.toSorted()).toEqual(fields.toSorted());
  });
});

describe("words for lines without a control", () => {
  const withControl = [...ROUND_FIELDS, ...SERVER_FIELDS].flatMap(({ settings }) => settings);

  it("has them for every setting that has no control", () => {
    expect(withControl).toHaveLength(60);
    const without = ALL_SETTINGS.map(({ name }) => name).filter(
      // The editor shows shared files in a place of their own.
      (name) => !withControl.includes(name) && name !== "import",
    );
    expect(without).toHaveLength(125);
    expect(without.filter((name) => keptGroupOf(name, "") === undefined)).toEqual([]);
  });

  it("has none for a setting that has a control or that is not documented", () => {
    const names = KEPT_GROUPS.flatMap(({ settings }) => settings);
    expect(names.filter((name) => settingOf(name)?.name !== name)).toEqual([]);
    expect(names.filter((name) => withControl.includes(name))).toEqual([]);
  });

  it("tells spawn areas from objects, and timed commands from others", () => {
    expect(keptGroupOf("objects_override", "Barrel 1 2 3 0 0 0")?.id).toBe("objects");
    expect(keptGroupOf("objects_override", "spawnsection 1 2 3 0 0 0 10,Hill")?.id).toBe(
      "spawn-areas",
    );
    expect(keptGroupOf("RC", "delayed 60 broadcast Charge")?.id).toBe("timed-commands");
    expect(keptGroupOf("rc", "set characterGodMode 0")?.id).toBe("commands");
  });
});

describe("what the editor offers, next to what is documented", () => {
  const LAND_MODES = ["ArmyAssault", "ArmyBattlefield", "ArmyConquest", "ArmyDeathmatch"];

  it("has the same names and modes for the maps, except for these", () => {
    const differences: Record<string, { more?: string[]; less?: string[] }> = {};
    for (const { id, name, modes } of MAPS) {
      const known = KNOWN_MAPS.find((map) => map.id === id);
      expect(known, id).toMatchObject({ name, status: "verified" });
      const more = modes.filter((mode) => !known!.modes.includes(mode)).sort();
      const less = known!.modes.filter((mode) => !modes.includes(mode)).sort();
      if (more.length + less.length > 0) {
        differences[id] = { ...(more.length && { more }), ...(less.length && { less }) };
      }
    }
    // The page about game modes lists these for land battles. The table of maps has no modes for them.
    const fromOtherPage = { more: ["ArmyBattlefield", "ArmyConquest", "ArmyDeathmatch"] };
    // Frontlines switches the whole server, so its maps are only offered with its own modes.
    const frontlinesOnly = { less: LAND_MODES };
    expect(differences).toEqual({
      BucklandBanks: fromOtherPage,
      Convoy: fromOtherPage,
      Crossroads: fromOtherPage,
      DomontGardens: fromOtherPage,
      HillsOfTyrol: fromOtherPage,
      IsleOfWake: fromOtherPage,
      Lindisfarne: fromOtherPage,
      Ravenstone: fromOtherPage,
      Ryhallvale: fromOtherPage,
      SacredValley: fromOtherPage,
      Tropics: fromOtherPage,
      Vestiges: fromOtherPage,
      BerktonGreen: frontlinesOnly,
      Countryside: frontlinesOnly,
      Foxhole: frontlinesOnly,
      Mansion: frontlinesOnly,
      Sacrifice: frontlinesOnly,
      StPeters: frontlinesOnly,
      Wasteland: frontlinesOnly,
      FortImraan: { less: ["ArmySiege"] },
      // The official table contradicts the official lists of arenas and coastal maps here.
      Canyon: { less: ["MeleeArena"] },
      WatchtowerArena: { more: ["MeleeArena"], less: ["CoastalSiege"] },
    });
  });

  it("leaves out the official maps that no page gives a mode", () => {
    expect(MAPS).toHaveLength(80);
    const left = KNOWN_MAPS.filter(({ id, status }) => status === "verified" && !mapOf(id));
    expect(left.flatMap(({ modes }) => modes)).toEqual([]);
    expect(left.map(({ id }) => id)).toEqual([
      "Archipelago",
      "Charleville",
      "Depot",
      "DrillGrounds",
      "Estate",
      "Junction",
      "KingsmanBay",
      "Lisartvalley",
      // The place that a map from a mod takes.
      "ModMap",
      "OverTheTop",
      "RedTides",
      "Requiem",
      "Shellshock",
      "Stalemate",
    ]);
  });

  it("gives every map modes of its own era", () => {
    for (const { id, era, modes } of MAPS) {
      expect(modes.length, id).toBeGreaterThan(0);
      expect(new Set(modes.map((mode) => modeOf(mode)?.era)), id).toEqual(new Set([era]));
    }
  });

  function compare(offered: readonly { id: string; name: string }[], facts: readonly NameFacts[]) {
    for (const { id } of offered) {
      expect(facts.find((known) => known.id === id)?.status, id).toBe("verified");
    }
    return {
      renamed: offered
        .filter(({ id, name }) => facts.find((known) => known.id === id)?.name !== name)
        .map(({ id }) => id),
      left: facts.filter(({ id }) => !offered.some((item) => item.id === id)).map(({ id }) => id),
    };
  }

  it("has the same names for everything else, except for these", () => {
    expect(compare(MODES, NAMES.mode)).toEqual({
      renamed: [],
      left: ["FrontlinesOffensive", "ARInvasion", "AROffensive"],
    });
    // The countries read better in a sentence than names such as Kingdom of Prussia.
    expect(compare(SIDES, NAMES.side)).toEqual({
      renamed: ["French", "British", "Prussian", "Russian", "Italian", "Austrian"],
      left: ["ARBritish", "ARAmerican"],
    });
    expect(compare(CLASSES, NAMES.class)).toEqual({
      renamed: ["Musician"],
      left: [
        // Merged into one class whose name isn't published.
        "Cannoneer",
        "Rocketeer",
        "CuirassierDragoon",
        "Drummer",
        "Fifer",
        "Bagpiper",
        "ArmyLineInfantry2",
      ],
    });
    expect(compare(SHIPS, NAMES.ship)).toEqual({ renamed: [], left: [] });
    expect(compare(REGIONS, NAMES.region)).toEqual({ renamed: [], left: [] });
  });

  it("finds names in any letter case and gives the documented spelling", () => {
    expect(knownAs("side", "french")).toEqual(expect.objectContaining({ id: "French" }));
    expect(knownAs("map", "SPANISHFARM")?.id).toBe("SpanishFarm");
    expect(sideOf("ALLIED")).toMatchObject({ id: "Allied", era: "ww1", isPlural: true });
    expect(classOf("sapper")?.frontlinesName).toBe("Engineer");
    expect(knownAs("map", "MadeUpValley")).toBeUndefined();
  });

  it("has names for things that a file can have and that are not offered", () => {
    expect(mapOf("DrillGrounds")).toBeUndefined();
    expect(knownAs("map", "DrillGrounds")?.name).toBe("Drill Grounds");
    expect(knownAs("mode", "FrontlinesOffensive")?.name).toBe("Offensive (old name)");
    expect(knownAs("side", "ARBritish")?.name).toBe("Britain (American Revolution)");
  });

  it("lists the types of artillery without taking them for names that are never hidden", () => {
    expect(NAMES.artillery.map(({ id }) => id)).toEqual([
      "FieldGun",
      "Howitzer",
      "RocketLauncher",
      "Mortar",
      "None",
      "Random",
      "RandomSymmetric",
    ]);
    // A password can be such a word.
    expect(NAMES.artillery.filter(({ id }) => isKnownName(id))).toEqual([]);
    expect(NAMES.artillery.filter(({ id }) => !isListed(id.toUpperCase()))).toEqual([]);
  });
});

describe("the generated files", () => {
  const textsIn = (value: unknown): readonly string[] =>
    typeof value === "string"
      ? [value]
      : typeof value === "object" && value !== null
        ? Object.values(value).flatMap(textsIn)
        : [];

  it("hold facts, and no texts or sources", () => {
    for (const file of readdirSync(GENERATED)) {
      const rows = readFileSync(new URL(file, GENERATED), "utf8")
        .split("\n")
        .filter((line) => /^ +\{/.test(line));
      expect(rows.length, file).toBeGreaterThan(0);
      for (const row of rows) {
        const facts: unknown = JSON.parse(row.trim().replace(/,$/, ""));
        for (const text of textsIn(facts)) expect(text).toMatch(/^[\w .,'()+-]{1,60}$/);
      }
    }
  });
});
