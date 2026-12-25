import type { ConfigFiles } from "./files";
import { type NewConfig, type NewRound, writeConfig } from "./write";

export interface Preset {
  readonly id: string;
  readonly name: string;
  readonly about: string;
  /** Maps for its pictures. */
  readonly maps: readonly string[];
  /** The name of the config that it makes. */
  readonly configName: string;
  readonly files: () => ConfigFiles;
}

/** From 50 players on. */
const BIG = { verylow: false, low: false, medium: true, high: true };

const round = (
  map_name: string,
  game_mode: string,
  faction_attacking: string,
  faction_defending: string,
  more: Partial<NewRound> = {},
): NewRound => ({ map_name, game_mode, faction_attacking, faction_defending, ...more });

const preset = (
  info: Omit<Preset, "files" | "configName"> & { readonly configName?: string },
  config: NewConfig,
): Preset => {
  const configName = info.configName ?? info.name;
  return { ...info, configName, files: () => writeConfig(configName, config) };
};

const LINE_BATTLE = {
  round_time_minutes: 30,
  friendly_fire: true,
  allow_faction_switching: false,
  faction_balancing: false,
};
const NAVAL = {
  round_time_minutes: 25,
  friendly_fire: true,
  damage_split: 50,
  maximum_players: 80,
};
const FRONTLINES = { round_time_minutes: 30, reinforcements_per_faction: 600 };

/** Ways to start a new config. */
export const PRESETS: readonly Preset[] = [
  preset(
    {
      id: "public",
      name: "Public rotation",
      about: "Six land maps on a loop, with two bigger ones that wait for 50 players.",
      maps: ["SpanishFarm", "Linburg", "Sharpton"],
    },
    {
      server: { server_name: "My Public Server" },
      rounds: [
        round("SpanishFarm", "ArmyBattlefield", "French", "British"),
        round("Linburg", "ArmyBattlefield", "Prussian", "French"),
        round("Highlands", "ArmyConquest", "British", "French", { population: BIG }),
        round("Sharpton", "ArmyBattlefield", "French", "British"),
        round("FortChristiana", "ArmySiege", "British", "French", {
          round_time_minutes: 25,
          population: BIG,
        }),
        round("BlackForest", "ArmyBattlefield", "Russian", "French"),
      ],
    },
  ),
  preset(
    {
      id: "line",
      name: "Line battle",
      about: "One open field, played twice with the sides swapped and friendly fire on.",
      maps: ["Westmillbrook", "EdenCreek", "Champsdambre"],
    },
    {
      server: { server_name: "My Line Battle" },
      rounds: [
        round("Westmillbrook", "ArmyAssault", "French", "British", LINE_BATTLE),
        round("Westmillbrook", "ArmyAssault", "British", "French", LINE_BATTLE),
      ],
    },
  ),
  preset(
    {
      id: "naval",
      name: "Naval event",
      about: "Two sea battles with frigates and schooners on both sides.",
      maps: ["RandomWaters", "Caribbean", "HaroutiIslands"],
    },
    {
      server: { server_name: "My Naval Event" },
      rounds: [
        round("RandomWaters", "NavalBattlefield", "French", "British", NAVAL),
        round("HaroutiIslands", "NavalBattlefield", "British", "French", NAVAL),
      ],
    },
  ),
  preset(
    {
      id: "ww1",
      name: "Frontlines",
      about: "Three First World War rounds, which switch the whole server to Frontlines.",
      maps: ["Countryside", "Foxhole", "HeroesLanding"],
      configName: "Frontlines night",
    },
    {
      server: { server_name: "My Frontlines Server", frontlines_mode: true },
      rounds: [
        round("Countryside", "Offensive", "Allied", "Central", FRONTLINES),
        round("Foxhole", "Offensive", "Allied", "Central", FRONTLINES),
        round("HeroesLanding", "Invasion", "Allied", "Central", FRONTLINES),
      ],
    },
  ),
];

/** What the editor shows when it is opened without files. */
export function sampleConfig(): { name: string; files: ConfigFiles } {
  const name = "Friday Lineup";
  const files = writeConfig(name, {
    server: {
      server_name: "Friday Night Battle (sample)",
      server_welcome_message: "Welcome! Stay with your officer.",
    },
    rounds: [
      round("SpanishFarm", "ArmyBattlefield", "French", "British"),
      round("Highlands", "ArmyBattlefield", "Prussian", "French", { round_time_minutes: 25 }),
      round("FortChristiana", "ArmySiege", "British", "French", {
        round_time_minutes: 25,
        wave_spawn_time_seconds: 15,
        reinforcements_per_faction: 390,
        friendly_fire: true,
        damage_split: 50,
      }),
      round("Causeways", "ArmyConquest", "British", "French", {
        wave_spawn_time_seconds: 12,
        // More than the game allows, so that people see how a problem is shown and fixed.
        spawn_immunity_timer: 8,
        conquest_max_tickets: 2500,
        conquest_tickets_per_capture: 150,
        conquest_tick_reward: 1,
        population: BIG,
      }),
    ],
  });
  return { name, files };
}

const LONG_MAPS = [
  "SpanishFarm",
  "Highlands",
  "FortChristiana",
  "Causeways",
  "Linburg",
  "BlackForest",
  "AutumnWatch",
  "FortPierre",
  "Marquette",
  "DesertRuins",
  "Sharpton",
  "ArendanRiver",
  "KingGeorge",
  "FortSchwarz",
  "Canyon",
  "LamarshFen",
  "Heartmound",
  "CrossHills",
  "FortSalettes",
  "Portnile",
  "ErnestRidge",
  "CampSalamanca",
  "AunbyValley",
  "FortWinston",
  "Glacier",
  "Ravenstone",
  "Vestiges",
  "DomontGardens",
  "SpanishFarm",
  "Causeways",
];
const LONG_SIDES = [
  ["French", "British"],
  ["Prussian", "French"],
  ["British", "French"],
  ["Russian", "French"],
  ["French", "Austrian"],
  ["Italian", "British"],
] as const;
const LONG_TIMES = [20, 25, 25, 20, 15];

/** 30 rounds, for trying a long rotation. */
export function longSample(): { name: string; files: ConfigFiles } {
  const name = "Weekend marathon";
  const files = writeConfig(name, {
    server: { server_name: "Weekend Marathon (sample)" },
    rounds: LONG_MAPS.map((map, index) => {
      const isFort = map.startsWith("Fort");
      const isBig = index % 5 === 3;
      const mode = isFort ? "ArmySiege" : isBig ? "ArmyConquest" : "ArmyBattlefield";
      const [attacker, defender] = LONG_SIDES[index % LONG_SIDES.length] ?? LONG_SIDES[0];
      return round(map, mode, attacker, defender, {
        round_time_minutes: LONG_TIMES[index % LONG_TIMES.length],
        population: isBig ? BIG : { verylow: !isFort, low: true, medium: true, high: true },
      });
    }),
  });
  return { name, files };
}
