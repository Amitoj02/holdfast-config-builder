// Written by scripts/generate-data.ts. Change that file, not this one.

/** The maps are in a file of their own. */
export type ListedKind = "map" | "mode" | "side" | "class" | "ship" | "region" | "artillery";

export interface NameFacts {
  readonly id: string;
  /** What the game shows. Null when it isn't documented. */
  readonly name: string | null;
  readonly status: string;
  readonly ruleset: "NationsAtWar" | "Frontlines" | "AmericanRevolution" | "any" | "unknown";
}

export const NAMES: Readonly<Record<Exclude<ListedKind, "map">, readonly NameFacts[]>> = {
  mode: [
    {"id":"ArmyAssault","name":"Army Assault","status":"verified","ruleset":"NationsAtWar"},
    {"id":"ArmyBattlefield","name":"Army Battlefield","status":"verified","ruleset":"NationsAtWar"},
    {"id":"ArmyConquest","name":"Army Conquest","status":"verified","ruleset":"NationsAtWar"},
    {"id":"ArmyDeathmatch","name":"Army Deathmatch","status":"verified","ruleset":"NationsAtWar"},
    {"id":"ArmySiege","name":"Army Siege","status":"verified","ruleset":"NationsAtWar"},
    {"id":"NavalAssault","name":"Naval Assault","status":"verified","ruleset":"NationsAtWar"},
    {"id":"NavalBattlefield","name":"Naval Battlefield","status":"verified","ruleset":"NationsAtWar"},
    {"id":"CoastalSiege","name":"Coastal Siege","status":"verified","ruleset":"NationsAtWar"},
    {"id":"MeleeArena","name":"Melee Arena","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Offensive","name":"Offensive","status":"verified","ruleset":"Frontlines"},
    {"id":"Invasion","name":"Invasion","status":"verified","ruleset":"Frontlines"},
    {"id":"FrontlinesOffensive","name":"Offensive (legacy token)","status":"deprecated","ruleset":"Frontlines"},
    {"id":"ARInvasion","name":"Invasion (American Revolution)","status":"verified","ruleset":"AmericanRevolution"},
    {"id":"AROffensive","name":"Offensive (American Revolution)","status":"verified","ruleset":"AmericanRevolution"},
  ],
  side: [
    {"id":"British","name":"British Empire","status":"verified","ruleset":"NationsAtWar"},
    {"id":"French","name":"French Empire","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Prussian","name":"Kingdom of Prussia","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Russian","name":"Russian Empire","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Italian","name":"Kingdom of Italy","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Austrian","name":"Austrian Empire","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Allied","name":"Allied Powers","status":"verified","ruleset":"Frontlines"},
    {"id":"Central","name":"Central Powers","status":"verified","ruleset":"Frontlines"},
    {"id":"ARBritish","name":"British (American Revolution)","status":"verified","ruleset":"AmericanRevolution"},
    {"id":"ARAmerican","name":"American (American Revolution)","status":"verified","ruleset":"AmericanRevolution"},
  ],
  class: [
    {"id":"ArmyInfantryOfficer","name":"Infantry Officer","status":"verified","ruleset":"any"},
    {"id":"ArmyLineInfantry","name":"Line Infantry","status":"verified","ruleset":"any"},
    {"id":"Grenadier","name":"Grenadier","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Guard","name":"Guard","status":"verified","ruleset":"NationsAtWar"},
    {"id":"LightInfantry","name":"Light Infantry","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Rifleman","name":"Rifleman","status":"verified","ruleset":"NationsAtWar"},
    {"id":"FlagBearer","name":"Flag Bearer","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Musician","name":"Drummer, Fifer, Bagpiper and Violinist","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Surgeon","name":"Surgeon","status":"verified","ruleset":"any"},
    {"id":"Sergeant","name":"Sergeant","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Sapper","name":"Sapper","status":"verified","ruleset":"any"},
    {"id":"Cannoneer","name":"Cannoneer","status":"conflicting","ruleset":"any"},
    {"id":"Rocketeer","name":"Rocketeer","status":"conflicting","ruleset":"NationsAtWar"},
    {"id":"NavalCaptain","name":"Captain","status":"verified","ruleset":"NationsAtWar"},
    {"id":"NavalMarine","name":"Marine","status":"verified","ruleset":"NationsAtWar"},
    {"id":"NavalSailor","name":"Sailor","status":"verified","ruleset":"NationsAtWar"},
    {"id":"NavalSailor2","name":"Adept Sailor","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Carpenter","name":"Carpenter","status":"verified","ruleset":"any"},
    {"id":"CoastGuard","name":"Coast Guard","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Customs","name":"Customs","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Hussar","name":"Hussar","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Dragoon","name":"Cuirassier or Dragoon","status":"verified","ruleset":"NationsAtWar"},
    {"id":"CuirassierDragoon","name":null,"status":"obsolete","ruleset":"NationsAtWar"},
    {"id":"Drummer","name":null,"status":"obsolete","ruleset":"unknown"},
    {"id":"Fifer","name":null,"status":"obsolete","ruleset":"unknown"},
    {"id":"Bagpiper","name":null,"status":"obsolete","ruleset":"unknown"},
    {"id":"ArmyLineInfantry2","name":null,"status":"unverified","ruleset":"unknown"},
  ],
  ship: [
    {"id":"Frigate50gun","name":"50-Gun Frigate","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Brigsloop13gun","name":"13-Gun Brig-Sloop","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Schooner8gun","name":"8-Gun Schooner","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Schooner2gun","name":"2-Gun Schooner","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Rocketboat","name":"Rocketboat","status":"verified","ruleset":"NationsAtWar"},
    {"id":"Gunboat","name":"Gunboat","status":"verified","ruleset":"NationsAtWar"},
  ],
  region: [
    {"id":"europe","name":"Europe","status":"verified","ruleset":"unknown"},
    {"id":"usa","name":"USA","status":"verified","ruleset":"unknown"},
    {"id":"usaeast","name":"USA East","status":"verified","ruleset":"unknown"},
    {"id":"usawest","name":"USA West","status":"verified","ruleset":"unknown"},
    {"id":"australia","name":"Australia","status":"verified","ruleset":"unknown"},
    {"id":"china","name":"China","status":"verified","ruleset":"unknown"},
    {"id":"japan","name":"Japan","status":"verified","ruleset":"unknown"},
    {"id":"russia","name":"Russia","status":"verified","ruleset":"unknown"},
    {"id":"southkorea","name":"South Korea","status":"verified","ruleset":"unknown"},
    {"id":"brazil","name":"Brazil","status":"verified","ruleset":"unknown"},
  ],
  artillery: [
    {"id":"FieldGun","name":null,"status":"verified","ruleset":"unknown"},
    {"id":"Howitzer","name":null,"status":"verified","ruleset":"unknown"},
    {"id":"RocketLauncher","name":null,"status":"verified","ruleset":"unknown"},
    {"id":"Mortar","name":null,"status":"verified","ruleset":"unknown"},
    {"id":"None","name":null,"status":"verified","ruleset":"unknown"},
    {"id":"Random","name":null,"status":"verified","ruleset":"unknown"},
    {"id":"RandomSymmetric","name":null,"status":"verified","ruleset":"unknown"},
  ],
};

/** Maps and classes that the game has without anybody having published how config files name them. */
export const WITHOUT_ID: readonly { readonly name: string }[] = [
  {"name":"Empire"},
  {"name":"Boston"},
  {"name":"Delaware"},
  {"name":"Bunker Hill"},
  {"name":"Saratoga"},
  {"name":"Fort Ticonderoga"},
  {"name":"Camden"},
  {"name":"Patriot Farm"},
  {"name":"Lexington"},
  {"name":"Brooklyn Heights"},
  {"name":"Artilleryman"},
  {"name":"Midshipman"},
  {"name":"Violinist"},
];
