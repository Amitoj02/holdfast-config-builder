/** The maps, modes, sides and so on that the editor offers, with the words that it uses for them. */
import { MAPS as KNOWN_MAPS } from "./generated/maps";
import { NAMES, WITHOUT_ID } from "./generated/names";

/** `naw` is Nations at War, with the sides of the Napoleonic era. `ww1` is Frontlines. */
export type Era = "naw" | "ww1";

export interface ModeInfo {
  readonly id: string;
  readonly name: string;
  readonly era: Era;
  readonly about: string;
  readonly isSea: boolean;
  readonly isArena: boolean;
  /** Whether points are held for tickets. */
  readonly hasTickets: boolean;
}

const mode = (
  id: string,
  name: string,
  era: Era,
  about: string,
  more: Partial<Pick<ModeInfo, "isSea" | "isArena" | "hasTickets">> = {},
): ModeInfo => ({ id, name, era, about, isSea: false, isArena: false, hasTickets: false, ...more });

export const MODES: readonly ModeInfo[] = [
  mode(
    "ArmyBattlefield",
    "Army Battlefield",
    "naw",
    "Two armies meet in the open with infantry, cavalry and guns.",
  ),
  mode(
    "ArmyConquest",
    "Army Conquest",
    "naw",
    "Take points and keep them. Your score climbs while you hold them.",
    { hasTickets: true },
  ),
  mode(
    "ArmySiege",
    "Army Siege",
    "naw",
    "One side storms a fortified position, the other holds it.",
  ),
  mode(
    "ArmyAssault",
    "Army Assault",
    "naw",
    "Players get few lives. Popular for organised events.",
  ),
  mode("ArmyDeathmatch", "Army Deathmatch", "naw", "Kills decide it. There are no objectives."),
  mode("MeleeArena", "Melee Arena", "naw", "Quick hand-to-hand rounds in a walled arena.", {
    isArena: true,
  }),
  mode("NavalBattlefield", "Naval Battlefield", "naw", "Two fleets fight it out at sea.", {
    isSea: true,
  }),
  mode(
    "NavalAssault",
    "Naval Assault",
    "naw",
    "Fleet against fleet. Sunk ships do not come back.",
    {
      isSea: true,
    },
  ),
  mode("CoastalSiege", "Coastal Siege", "naw", "An attack from the water on a defended shore.", {
    isSea: true,
  }),
  mode(
    "Offensive",
    "Offensive",
    "ww1",
    "Both sides fight over one objective after another along the front.",
    { hasTickets: true },
  ),
  mode("Invasion", "Invasion", "ww1", "The attackers have to break through stage by stage."),
];

/** Modes that a file can have and that are not offered. */
const OTHER_MODES: readonly ModeInfo[] = [
  mode("FrontlinesOffensive", "Offensive (old name)", "ww1", "", { hasTickets: true }),
];

export type MapKind = "battlefield" | "fort" | "line" | "sea" | "arena" | "ww1";

export const MAP_KINDS: Readonly<Record<MapKind, string>> = {
  battlefield: "Battlefields",
  fort: "Forts",
  line: "Open plains for line battles",
  sea: "Sea and coast",
  arena: "Melee arenas",
  ww1: "Frontlines",
};

export interface MapInfo {
  readonly id: string;
  /** The name that players see. */
  readonly name: string;
  readonly kind: MapKind;
  readonly era: Era;
  /** The modes that official pages list for it, the usual one first. */
  readonly modes: readonly string[];
}

const SHORT_MODES = {
  AB: "ArmyBattlefield",
  AC: "ArmyConquest",
  AS: "ArmySiege",
  AA: "ArmyAssault",
  AD: "ArmyDeathmatch",
  MA: "MeleeArena",
  NB: "NavalBattlefield",
  NA: "NavalAssault",
  CS: "CoastalSiege",
  Off: "Offensive",
  Inv: "Invasion",
};

type MapRow = readonly [id: string, name: string, modes: readonly (keyof typeof SHORT_MODES)[]];

const LAND = ["AB", "AC", "AA", "AD"] as const;
/** Maps that the official pages list for land battles without naming Army Assault. */
const OPEN = ["AB", "AC", "AD"] as const;
const SIEGE = ["AB", "AC", "AS", "AA", "AD"] as const;
const FLEET = ["NB", "NA"] as const;
const ARENA = ["MA", "AB", "AC", "AA", "AD"] as const;

const MAP_ROWS: Readonly<Record<MapKind, readonly MapRow[]>> = {
  battlefield: [
    ["ArendanRiver", "Arendan River", SIEGE],
    ["AunbyValley", "Aunby Valley", LAND],
    ["AutumnWatch", "Autumn Watch", LAND],
    ["BlackForest", "Black Forest", LAND],
    ["BucklandBanks", "Buckland Banks", OPEN],
    ["CampSalamanca", "Camp Salamanca", LAND],
    ["Canyon", "Canyon", LAND],
    ["Causeways", "Causeways", LAND],
    ["Convoy", "Convoy", OPEN],
    ["CrossHills", "Crosshills", LAND],
    ["Crossroads", "Crossroads", OPEN],
    ["DesertRuins", "Desert Ruins", LAND],
    ["DomontGardens", "Domont Gardens", OPEN],
    ["ErnestRidge", "Ernest Ridge", LAND],
    ["Glacier", "Glacier", SIEGE],
    ["Heartmound", "Heartmound", LAND],
    ["Highlands", "Highlands", SIEGE],
    ["HillsOfTyrol", "Hills of Tyrol", OPEN],
    ["IsleOfWake", "Isle of Wake", OPEN],
    ["KingGeorge", "King George", LAND],
    ["LamarshFen", "Lamarsh Fen", LAND],
    ["Linburg", "Linburg", LAND],
    ["Lindisfarne", "Lindisfarne", OPEN],
    ["Marquette", "Marquette", LAND],
    ["Portnile", "Port Nile", LAND],
    ["Ravenstone", "Ravenstone", OPEN],
    ["Ryhallvale", "Ryhall Vale", OPEN],
    ["SacredValley", "Sacred Valley", OPEN],
    ["Sharpton", "Sharpton", SIEGE],
    ["SpanishFarm", "Spanish Farm", LAND],
    ["Tropics", "Tropics", OPEN],
    ["Vestiges", "Vestiges", OPEN],
  ],
  fort: [
    ["FortAlFarid", "Fort Al-Farid", ["AS"]],
    ["FortChristiana", "Fort Christina", SIEGE],
    ["FortDarial", "Fort Darial", ["AS"]],
    ["FortPierre", "Fort Pierre", SIEGE],
    ["FortSalettes", "Fort Salettes", SIEGE],
    ["FortSchwarz", "Fort Schwarz", SIEGE],
    ["FortWinston", "Fort Winston", SIEGE],
  ],
  line: [
    ["AlKimarPyramids", "Al Kimar Pyramids", LAND],
    ["AlUddinRuins", "Al Uddin Ruins", LAND],
    ["Antiquity", "Antiquity", LAND],
    ["Avignon", "Avignon", LAND],
    ["Champsdambre", "Champs D'Ambre", LAND],
    ["CostaRelitto", "Costa Relitto", LAND],
    ["DedborgExpanse", "Dedborg Expanse", LAND],
    ["EdenCreek", "Eden Creek", LAND],
    ["FausbergForest", "Fausberg Forest", LAND],
    ["HudreeMarsh", "Hudree Marsh", LAND],
    ["KinglyLakes", "Kingly Lakes", LAND],
    ["NorstenGorge", "Norsten Gorge", LAND],
    ["Oasis", "Oasis", LAND],
    ["MontePilleronePass", "Pillerone Pass", LAND],
    ["PinefieldMarsh", "Pinefield Marsh", LAND],
    ["PolarWoods", "Polar Woods", LAND],
    ["Egypt", "Tahir Desert", LAND],
    ["VanoiseHeights", "Vanoise Heights", LAND],
    ["Westmillbrook", "Westmill Brook", LAND],
  ],
  sea: [
    ["BalamorBay", "Balamor Bay", ["CS"]],
    ["Caribbean", "Caribbean", FLEET],
    ["FortNational", "Fort Imperial", ["CS"]],
    ["HaroutiIslands", "Harouti Islands", FLEET],
    ["MartelloTower", "Martello Tower", ["NB", "NA", "CS"]],
    ["RandomWaters", "Open Waters", FLEET],
    ["SouthSeaCastle", "South Sea Castle", ["AB", "AA", "AD", "CS"]],
  ],
  arena: [
    ["CastleArena", "Castle Arena", ARENA],
    ["FortArena", "Fort Arena", ARENA],
    ["GarrisonArena", "Garrison Arena", ARENA],
    ["PalisadeArena", "Palisade Arena", ARENA],
    ["SacredArena", "Sacred Arena", ARENA],
    ["WatchtowerArena", "Watchtower Arena", ARENA],
  ],
  ww1: [
    ["BerktonGreen", "Berkton Green", ["Off"]],
    ["Countryside", "Countryside", ["Off"]],
    ["FortImraan", "Fort Imraan", ["Inv"]],
    ["Foxhole", "Foxhole", ["Off"]],
    ["HeroesLanding", "Heroes Landing", ["Inv"]],
    ["Mansion", "Mansion", ["Off"]],
    ["Sacrifice", "Sacrifice", ["Off"]],
    ["StPeters", "St. Peter's", ["Off"]],
    ["Wasteland", "Wasteland", ["Off"]],
  ],
};

/**
 * The maps that are offered: those with at least one mode on an official page. The others are left out,
 * because nobody has documented a mode that they work with.
 */
export const MAPS: readonly MapInfo[] = (Object.keys(MAP_KINDS) as MapKind[]).flatMap((kind) =>
  MAP_ROWS[kind].map(([id, name, modes]) => ({
    id,
    name,
    kind,
    era: kind === "ww1" ? "ww1" : "naw",
    modes: modes.map((short) => SHORT_MODES[short]),
  })),
);

interface SideInfo {
  readonly id: string;
  /** The country, which reads better in a sentence than the name that the game shows. */
  readonly name: string;
  readonly era: Era;
  /** Whether it has ships. */
  readonly isSea: boolean;
  /** `Allied Powers attack`, but `France attacks`. */
  readonly isPlural: boolean;
}

const side = (
  id: string,
  name: string,
  more: Partial<Omit<SideInfo, "id" | "name">> = {},
): SideInfo => ({ id, name, era: "naw", isSea: false, isPlural: false, ...more });

export const SIDES: readonly SideInfo[] = [
  side("French", "France", { isSea: true }),
  side("British", "Britain", { isSea: true }),
  side("Prussian", "Prussia"),
  side("Russian", "Russia"),
  side("Italian", "Italy"),
  side("Austrian", "Austria"),
  side("Allied", "Allied Powers", { era: "ww1", isPlural: true }),
  side("Central", "Central Powers", { era: "ww1", isPlural: true }),
];

export interface ClassInfo {
  readonly id: string;
  readonly name: string;
  readonly many: string;
  readonly where: "land" | "sea" | "both";
  /** What Frontlines calls it. Null for a class that Frontlines doesn't have. */
  readonly frontlinesName: string | null;
  readonly frontlinesMany: string | null;
}

const soldier = (
  id: string,
  name: string,
  many: string,
  where: ClassInfo["where"],
  frontlinesName: string | null = null,
  frontlinesMany = frontlinesName && `${frontlinesName}s`,
): ClassInfo => ({ id, name, many, where, frontlinesName, frontlinesMany });

export const CLASSES: readonly ClassInfo[] = [
  soldier(
    "ArmyInfantryOfficer",
    "Infantry Officer",
    "Infantry Officers",
    "land",
    "Infantry Officer",
  ),
  soldier("ArmyLineInfantry", "Line Infantry", "Line Infantry", "land", "Rifleman", "Riflemen"),
  soldier("Grenadier", "Grenadier", "Grenadiers", "land"),
  soldier("Guard", "Guard", "Guards", "land"),
  soldier("LightInfantry", "Light Infantry", "Light Infantry", "land"),
  soldier("Rifleman", "Rifleman", "Riflemen", "land"),
  soldier("Sergeant", "Sergeant", "Sergeants", "land"),
  soldier("FlagBearer", "Flag Bearer", "Flag Bearers", "land"),
  soldier("Musician", "Musician", "Musicians", "both"),
  soldier("Surgeon", "Surgeon", "Surgeons", "both", "Medic"),
  soldier("Sapper", "Sapper", "Sappers", "land", "Engineer"),
  soldier("Carpenter", "Carpenter", "Carpenters", "both", "Trench Raider"),
  soldier("Hussar", "Hussar", "Hussars", "land"),
  soldier("Dragoon", "Cuirassier or Dragoon", "Cuirassiers or Dragoons", "land"),
  soldier("NavalCaptain", "Captain", "Captains", "sea"),
  soldier("NavalMarine", "Marine", "Marines", "sea"),
  soldier("NavalSailor", "Sailor", "Sailors", "sea"),
  soldier("NavalSailor2", "Adept Sailor", "Adept Sailors", "sea"),
  soldier("CoastGuard", "Coast Guard", "Coast Guards", "sea"),
  soldier("Customs", "Customs", "Customs", "sea"),
];

interface ShipInfo {
  readonly id: string;
  readonly name: string;
  readonly crew: number;
}

export const SHIPS: readonly ShipInfo[] = [
  { id: "Frigate50gun", name: "50-Gun Frigate", crew: 37 },
  { id: "Brigsloop13gun", name: "13-Gun Brig-Sloop", crew: 18 },
  { id: "Schooner8gun", name: "8-Gun Schooner", crew: 10 },
  { id: "Schooner2gun", name: "2-Gun Schooner", crew: 8 },
  { id: "Rocketboat", name: "Rocketboat", crew: 5 },
  { id: "Gunboat", name: "Gunboat", crew: 5 },
];

/** The only preset that official pages describe. It leaves the ships to the `ships_spawn` lines. */
export const SHIPS_PRESET = 37;

interface RegionInfo {
  readonly id: string;
  readonly name: string;
}

export const REGIONS: readonly RegionInfo[] = [
  { id: "europe", name: "Europe" },
  { id: "usa", name: "USA" },
  { id: "usaeast", name: "USA East" },
  { id: "usawest", name: "USA West" },
  { id: "australia", name: "Australia" },
  { id: "brazil", name: "Brazil" },
  { id: "china", name: "China" },
  { id: "japan", name: "Japan" },
  { id: "russia", name: "Russia" },
  { id: "southkorea", name: "South Korea" },
];

export type NameKind = "map" | "mode" | "side" | "class" | "ship" | "region";

interface Named {
  readonly id: string;
  readonly name: string;
}

/** Names that the registry has in another way than people should read them. */
const OTHER_NAMES: readonly Named[] = [
  { id: "ARBritish", name: "Britain (American Revolution)" },
  { id: "ARAmerican", name: "America (American Revolution)" },
  { id: "TeacsaIsle", name: "Teacsa Isle" },
  { id: "ModMap", name: "Map from a mod" },
];

function index<T extends { readonly id: string }>(items: readonly T[]): ReadonlyMap<string, T> {
  return new Map(items.map((item) => [item.id.toLowerCase(), item]));
}

const MODE_INDEX = index([...MODES, ...OTHER_MODES]);
const MAP_INDEX = index(MAPS);
const SIDE_INDEX = index(SIDES);
const CLASS_INDEX = index(CLASSES);

/** What the editor knows about a mode, in any letter case. The same for the others below. */
export const modeOf = (id: string): ModeInfo | undefined => MODE_INDEX.get(id.toLowerCase());
export const mapOf = (id: string): MapInfo | undefined => MAP_INDEX.get(id.toLowerCase());
export const sideOf = (id: string): SideInfo | undefined => SIDE_INDEX.get(id.toLowerCase());
export const classOf = (id: string): ClassInfo | undefined => CLASS_INDEX.get(id.toLowerCase());

/** What the editor offers comes last, because its names win over the registry's. */
const known = (
  registry: readonly { readonly id: string; readonly name: string | null }[],
  offered: readonly Named[],
): ReadonlyMap<string, Named> =>
  index([
    ...registry.map(({ id, name }) => ({ id, name: name ?? id })),
    ...OTHER_NAMES.filter(({ id }) => registry.some((facts) => facts.id === id)),
    ...offered,
  ]);

const KNOWN: Readonly<Record<NameKind, ReadonlyMap<string, Named>>> = {
  map: known(KNOWN_MAPS, MAPS),
  mode: known(NAMES.mode, [...MODES, ...OTHER_MODES]),
  side: known(NAMES.side, SIDES),
  class: known(NAMES.class, CLASSES),
  ship: known(NAMES.ship, SHIPS),
  region: known(NAMES.region, REGIONS),
};

/** The registry's spelling and the name of something that is known in any letter case. */
export function knownAs(kind: NameKind, text: string): Named | undefined {
  return KNOWN[kind].get(text.toLowerCase());
}

const plain = (name: string) => name.toLowerCase().replace(/[^a-z\d]/g, "");
const SHOWN = Object.fromEntries(
  Object.entries({ map: MAPS, mode: MODES, side: SIDES }).map(([kind, items]) => [
    kind,
    new Map(items.map((item: Named) => [plain(item.name), item])),
  ]),
);

/** What people know under a name that isn't the one for files: `TahirDesert` is the map `Egypt`. */
export function shownAs(kind: NameKind, name: string): Named | undefined {
  return knownAs(kind, name) ? undefined : SHOWN[kind]?.get(plain(name));
}

/** The names of all these things in small letters, whatever kind of thing it is. */
export const KNOWN_NAMES: ReadonlySet<string> = new Set(
  Object.values(KNOWN).flatMap((names) => [...names.keys()]),
);

export function isKnownName(text: string): boolean {
  return KNOWN_NAMES.has(text.toLowerCase());
}

const ARTILLERY = index(NAMES.artillery);
const NAMED = new Set(WITHOUT_ID.map(({ name }) => plain(name)));

/**
 * Whether the registry has a name anywhere. The types of artillery only count here, because what
 * `isKnownName` knows isn't hidden, and `Random` or `Mortar` can be somebody's password.
 */
export function isListed(name: string): boolean {
  return isKnownName(name) || ARTILLERY.has(name.toLowerCase()) || NAMED.has(plain(name));
}
