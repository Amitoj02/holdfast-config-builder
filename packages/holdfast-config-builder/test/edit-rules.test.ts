import { describe, expect, it } from "vitest";
import {
  addRule,
  removeRule,
  setHere,
  setLimits,
  setRange,
  setRangeStart,
  setRule,
  setSecret,
  setServer,
  setShips,
  swapSides,
  whyLocked,
} from "../src/core/edit/rules";
import { changeLines, spelledLike } from "../src/core/edit/text";
import { ROUND_FIELDS } from "../src/core/fields";
import { fileOf, readConfigFile, type ConfigFile } from "../src/core/files";
import { openDoc, readConfig, valueOf } from "../src/core/read";
import type { ClassLimit, Doc, EditResult, RoundField, ShipLine, Value } from "../src/core/types";
import { writeConfig } from "../src/core/write";

type SetValue = Extract<Value<unknown>, { state: "set" }>;

const MAIN = "main.txt";
const RULES = "shared/rules.txt";

function open(text: string, shared: Record<string, string> = {}): Doc {
  const files: ConfigFile[] = Object.entries({ [MAIN]: text, ...shared }).map(([name, text]) => ({
    name,
    text,
  }));
  return openDoc({ entry: MAIN, files });
}

const textOf = (doc: Doc, file = MAIN) => fileOf(doc.files, file)!.text;
const idOf = (doc: Doc, number = 1) => doc.rounds[number - 1]!.id;
/** What a round says about a setting that it has. */
function setIn(doc: Doc, number: number, field: RoundField): SetValue {
  const value: Value<unknown> = roundOf(doc, number).values[field];
  if (value.state !== "set") throw new Error(`${field} is ${value.state}.`);
  return value;
}
const roundOf = (doc: Doc, number = 1) => readConfig(doc).rounds[number - 1]!;

function done(result: EditResult): Extract<EditResult, { kind: "done" }> {
  if (result.kind !== "done") throw new Error(`Not done: ${JSON.stringify(result)}`);
  return result;
}
const after = (result: EditResult) => textOf(done(result).doc);

const round = (...lines: string[]) =>
  ["!map_rotation start", ...lines, "!map_rotation end", ""].join("\n");

/** The same lines with other endings, in turn. */
function withEndings(text: string, ...endings: string[]): string {
  let at = 0;
  return text.replace(/\n/g, () => endings[at++ % endings.length]!);
}

/** The lines of a text with their endings. */
const linesOf = (text: string) => text.match(/[^\r\n]*(?:\r\n|\n|\r|$)/g)!.filter(Boolean);

/** The lines that are only in one of two texts, when nothing else is different. */
function differences(before: string, now: string): { gone: string[]; added: string[] } {
  const [a, b] = [linesOf(before), linesOf(now)];
  while (a.length > 0 && b.length > 0 && a[0] === b[0]) {
    a.shift();
    b.shift();
  }
  while (a.length > 0 && b.length > 0 && a.at(-1) === b.at(-1)) {
    a.pop();
    b.pop();
  }
  return { gone: a, added: b };
}

const FULL = writeConfig("Friday Lineup", {
  server: { server_name: "Friday Night Battle", map_voting_enabled: true },
  rounds: [
    {
      map_name: "SpanishFarm",
      game_mode: "ArmyConquest",
      sappers_attacking_starting_materials: 70,
      sappers_defending_starting_materials: 70,
      melee_weapons_only: true,
      map_name_override: "Old farm",
      limits: [
        { point: "A", class: "Rifleman", count: 4, usedBy: "attackers", place: null },
        { point: "B", class: "Surgeon", count: 2, usedBy: "defenders", place: null },
      ],
    },
    { map_name: "FortChristiana", game_mode: "ArmySiege", friendly_fire: true },
    { map_name: "RandomWaters", game_mode: "NavalBattlefield" },
    { map_name: "CastleArena", game_mode: "MeleeArena" },
  ],
}).files[0]!.text;

const LAYOUTS: Readonly<Record<string, (text: string) => string>> = {
  "Windows line endings": (text) => withEndings(text, "\r\n"),
  "Unix line endings": (text) => text,
  "old Mac line endings": (text) => withEndings(text, "\r"),
  "mixed line endings": (text) => withEndings(text, "\r\n", "\n", "\r", "\n"),
  "no ending on the last line": (text) => text.slice(0, -1),
  "a byte order mark": (text) => `\uFEFF${withEndings(text, "\r\n")}`,
  "blanks around the values": (text) =>
    text.replace(/^(\w+) (.*)$/gm, (_, name, value) => `\t ${name} \t  ${value} \t`),
  "names in capital letters": (text) => text.replace(/^\w+(?= )/gm, (name) => name.toUpperCase()),
};

const RULE_EDITS: readonly [RoundField, number, unknown, string][] = [
  ["map_name", 2, "Linburg", "set map to Linburg in round 2"],
  ["map_name_override", 1, "New farm", "set name shown to players to “New farm” in round 1"],
  ["round_time_minutes", 1, 25, "set round time to 25 minutes in round 1"],
  ["round_time_minutes", 1, -1, "set round time to no time limit in round 1"],
  ["faction_attacking", 1, "Prussian", "set attackers to Prussia in round 1"],
  ["faction_defending", 1, "Russian", "set defenders to Russia in round 1"],
  ["reinforcements_per_faction", 2, 390, "set reinforcements to 390 per side in round 2"],
  ["wave_spawn_time_seconds", 1, 15, "set respawn to every 15 seconds in round 1"],
  ["wave_spawn_vehicle_time_seconds", 1, 30, "set cavalry respawn to every 30 seconds in round 1"],
  ["spawn_immunity_timer", 1, 1, "set spawn protection to 1 second in round 1"],
  ["max_player_respawns", 1, 3, "set respawns per player to 3 in round 1"],
  ["allow_midround_spawning", 1, false, "turn off joining after the start in round 1"],
  ["faction_balancing", 1, false, "turn off keeping sides even in round 1"],
  ["faction_balancing_discrepancy_amount", 1, 1, "set allowed difference to 1 player in round 1"],
  ["allow_faction_switching", 1, false, "set changing sides to not allowed in round 1"],
  ["allow_spectating", 1, false, "set spectators to not allowed in round 1"],
  ["minimum_players", 1, 10, "set fewest players to 10 players in round 1"],
  ["maximum_players", 1, 200, "set most players to 200 players in round 1"],
  ["friendly_fire", 1, true, "turn on friendly fire in round 1"],
  ["damage_split", 2, 50, "set damage sent back to 50% goes back to the attacker in round 2"],
  ["friendly_fire_melee_bounce", 1, true, "turn on blade bounce in round 1"],
  ["melee_weapons_only", 1, false, "turn off melee weapons only in round 1"],
  ["conquest_tick_reward", 1, 1, "set tickets per tick to 1 in round 1"],
  ["conquest_max_tickets", 1, 2500, "set ticket limit to 2500 tickets in round 1"],
  ["conquest_ticker_time_seconds", 1, 2, "set time between ticks to 2 seconds in round 1"],
  ["conquest_tickets_per_capture", 1, 150, "set tickets per capture to 150 in round 1"],
  [
    "conquest_territory_lock_time_seconds",
    1,
    30,
    "set lock after a capture to 30 seconds in round 1",
  ],
  ["amount_of_rounds", 4, 3, "set rounds to win to 3 in round 4"],
  [
    "round_spawn_close_timer_seconds",
    4,
    45,
    "set time to join the first round to 45 seconds in round 4",
  ],
  [
    "sappers_attacking_starting_materials",
    1,
    90,
    "set supplies for attacking sappers to 90 in round 1",
  ],
  [
    "sappers_defending_starting_materials",
    1,
    90,
    "set supplies for defending sappers to 90 in round 1",
  ],
];

const setAny = setRule as (
  doc: Doc,
  round: string,
  field: RoundField,
  value: unknown,
) => EditResult;

describe("changing one rule", () => {
  it("has a case for every rule with one value", () => {
    const others = ["population", "ships", "limits", "game_mode"];
    const tested = new Set(RULE_EDITS.map(([field]) => field));

    expect(ROUND_FIELDS.map(({ id }) => id).filter((id) => !tested.has(id))).toEqual(
      expect.arrayContaining(others),
    );
    expect(tested.size + others.length).toBe(ROUND_FIELDS.length);
  });

  describe.each(Object.keys(LAYOUTS))("in a file with %s", (layout) => {
    const text = LAYOUTS[layout]!(FULL);

    it.each(RULE_EDITS)("%s in round %i to %s", (field, number, value, label) => {
      const doc = open(text);
      const { value: old, raw, places } = setIn(doc, number, field);
      const own = places[0]!.line;
      const result = done(setAny(doc, idOf(doc, number), field, value));

      expect(result.label).toBe(label);
      expect(result.touched).toEqual([idOf(doc, number)]);
      expect(setIn(result.doc, number, field).value).toBe(value);

      // One line for the setting, and one for the comment of the builder when that has to follow.
      const lines = linesOf(textOf(result.doc));
      const changed = linesOf(text).flatMap((line, at) => (line === lines[at] ? [] : [at]));
      expect(lines).toHaveLength(linesOf(text).length);
      const { from } = roundOf(doc, number);
      const isInComment = field === "map_name" || field === "faction_attacking";
      expect(changed).toEqual(isInComment ? [from, own] : [own]);
      const line = linesOf(text)[own]!;
      const at = line.lastIndexOf(raw);
      const next = String(value);
      expect(lines[own]).toBe(line.slice(0, at) + next + line.slice(at + raw.length));

      const back = done(setAny(result.doc, idOf(doc, number), field, old));
      expect(textOf(back.doc)).toBe(text);
    });
  });

  it("does nothing when the round has that value already", () => {
    const doc = open(round("friendly_fire FALSE", "faction_attacking french"));

    expect(setRule(doc, idOf(doc), "friendly_fire", false)).toEqual({ kind: "same" });
    expect(setRule(doc, idOf(doc), "faction_attacking", "French")).toEqual({ kind: "same" });
  });

  it("writes a name in the manner of the old one", () => {
    const lines = ["map_name spanishfarm", "game_mode ARMYSIEGE", "faction_attacking french"];
    const doc = open(round(...lines, "friendly_fire TRUE", "allow_spectating True"));
    const id = idOf(doc);

    expect(after(setRule(doc, id, "map_name", "Linburg"))).toContain("map_name linburg\n");
    expect(after(setRule(doc, id, "game_mode", "ArmyAssault"))).toContain("ARMYASSAULT\n");
    expect(after(setRule(doc, id, "faction_attacking", "Prussian"))).toContain(" prussian\n");
    expect(after(setRule(doc, id, "friendly_fire", false))).toContain("friendly_fire FALSE\n");
    expect(after(setRule(doc, id, "allow_spectating", false))).toContain("spectating False\n");
  });

  it("keeps a name for players as it is typed", () => {
    const doc = open(round("map_name_override old farm"));

    const result = setRule(doc, idOf(doc), "map_name_override", "  The Old Farm # 2 ");
    expect(after(result)).toBe(round("map_name_override The Old Farm # 2"));
  });

  it("takes the line of an empty name for players away", () => {
    const doc = open(round("map_name Linburg", "map_name_override Old farm", "friendly_fire true"));

    const result = done(setRule(doc, idOf(doc), "map_name_override", " "));
    expect(textOf(result.doc)).toBe(round("map_name Linburg", "friendly_fire true"));
    expect(result.label).toBe("set name shown to players to not set in round 1");
    expect(setRule(result.doc, idOf(doc), "map_name_override", "")).toEqual({ kind: "same" });
  });

  it.each(["\n", "\r", "\r\n"])("refuses a line break in a text", (lineBreak) => {
    const doc = open(round("map_name_override Farm"));
    const text = `Farm${lineBreak}server_password not-a-real-password-1`;

    expect(setRule(doc, idOf(doc), "map_name_override", text)).toEqual({
      kind: "refused",
      why: "This has to fit on one line.",
    });
  });

  it.each([NaN, 1.5, Infinity, 1e21])("refuses %d, which isn't a whole number", (value) => {
    const doc = open(round("round_time_minutes 20"));

    expect(setRule(doc, idOf(doc), "round_time_minutes", value).kind).toBe("refused");
  });

  it("refuses a character that the file can't hold", () => {
    const text = round("map_name_override Caf\u00e9");
    const bytes = Uint8Array.from(text, (character) => character.charCodeAt(0));
    const files = { entry: MAIN, files: [readConfigFile(MAIN, bytes)] };
    const doc = openDoc(files);

    expect(after(setRule(doc, idOf(doc), "map_name_override", "Été"))).toContain("Été");
    expect(setRule(doc, idOf(doc), "map_name_override", "Wrocław")).toEqual({
      kind: "refused",
      why: "main.txt is an old kind of text file that can't hold one of these characters. Plain letters, numbers and signs work.",
    });
  });

  it("refuses a character that makes a file one that nobody can open here", () => {
    const doc = open(round("map_name_override Farm"));

    expect(setRule(doc, idOf(doc), "map_name_override", "Farm\0")).toEqual({
      kind: "refused",
      why: "One of these characters can't stand in a config file. Type the text instead of pasting it.",
    });
  });

  it("hides a password that somebody types into a name for players", () => {
    const password = "server_password not-a-real-password-1\n";
    const doc = open(password + round("map_name_override Farm"));

    const { label } = done(
      setRule(doc, idOf(doc), "map_name_override", "Use not-a-real-password-1"),
    );
    expect(label).not.toContain("not-a-real");
    expect(label).toContain("“Use ");
  });

  it("refuses everything while the rounds can't be told apart", () => {
    const doc = open("!map_rotation start\nfriendly_fire true\nserver_name Test\n");
    const id = idOf(doc);
    const why = "The rounds in this file can't be told apart. Fix it under Edit as text first.";
    const results = [
      setRule(doc, id, "friendly_fire", false),
      swapSides(doc, id),
      setRange(doc, id, "low", true),
      setHere(doc, id, "round_time_minutes"),
      setLimits(doc, id, [], "remove Riflemen at spawn A"),
      setShips(doc, id, []),
      addRule(doc, id, "melee"),
      removeRule(doc, id, "melee"),
      setServer(doc, "server_region", "usa"),
      setSecret(doc, "server_password", "not-a-real-password-1"),
      setRangeStart(doc, "low", 10),
    ];

    expect(results).toEqual(results.map(() => ({ kind: "refused", why })));
  });
});

describe("a rule that the file doesn't set", () => {
  const put = (lines: string[], field: RoundField, value: unknown) => {
    const doc = open(round(...lines));
    return after(setAny(doc, idOf(doc), field, value));
  };

  it("comes behind the nearest rule that a new round has before it", () => {
    const lines = ["friendly_fire true", "round_time_minutes 20", "population_low_playable true"];

    expect(put(lines, "faction_attacking", "French")).toBe(
      round(lines[0]!, lines[1]!, "faction_attacking French", lines[2]!),
    );
  });

  it("comes before the nearest one behind it when there is none before it", () => {
    const lines = ["objects_override something", "friendly_fire true"];

    expect(put(lines, "map_name", "Linburg")).toBe(round(lines[0]!, "map_name Linburg", lines[1]!));
  });

  it("comes first in a round without any rule that the builder knows", () => {
    expect(put(["# Ours", "objects_override something"], "friendly_fire", true)).toBe(
      round("friendly_fire true", "# Ours", "objects_override something"),
    );
  });

  it("doesn't come between class limits and the comment that says who they are for", () => {
    const lines = ["# Spawn A: attackers", "spawn_override A Rifleman 4"];

    expect(put(lines, "friendly_fire", true)).toBe(round("friendly_fire true", ...lines));
  });

  it("takes the blanks and the line ending of its neighbour", () => {
    const text = "!map_rotation start\n\t  map_name Linburg\r\nfoo bar\n!map_rotation end";
    const doc = open(text);

    expect(after(setRule(doc, idOf(doc), "game_mode", "ArmySiege"))).toBe(
      "!map_rotation start\n\t  map_name Linburg\r\n\t  game_mode ArmySiege\r\nfoo bar\n!map_rotation end",
    );
  });

  it("stays in its own round", () => {
    const doc = open(round("map_name Linburg") + round("map_name Sharpton"));

    expect(after(setRule(doc, idOf(doc, 2), "friendly_fire", true))).toBe(
      round("map_name Linburg") + round("map_name Sharpton", "friendly_fire true"),
    );
  });

  it("starts with what a new round has", () => {
    const doc = open(round("map_name Linburg", "game_mode ArmyBattlefield"));

    const result = done(setHere(doc, idOf(doc), "wave_spawn_time_seconds"));
    expect(textOf(result.doc)).toBe(
      round("map_name Linburg", "game_mode ArmyBattlefield", "wave_spawn_time_seconds 10"),
    );
    expect(result.label).toBe("set respawn to every 10 seconds in round 1");
    expect(setHere(result.doc, idOf(doc), "wave_spawn_time_seconds")).toEqual({ kind: "same" });
  });

  it("gives a round two different sides", () => {
    const doc = open(round("game_mode ArmyBattlefield", "faction_defending french"));

    expect(after(setHere(doc, idOf(doc), "faction_attacking"))).toBe(
      round("game_mode ArmyBattlefield", "faction_attacking British", "faction_defending french"),
    );
  });

  it("starts with all player ranges on, and with ships on both sides", () => {
    const doc = open(round("game_mode NavalBattlefield"));

    const ranges = done(setHere(doc, idOf(doc), "population"));
    expect(ranges.label).toBe("run round 1 with any number of players");
    expect(differences(textOf(doc), textOf(ranges.doc))).toEqual({
      gone: [],
      added: ["verylow", "low", "medium", "high"].map((id) => `population_${id}_playable true\n`),
    });

    const ships = done(setHere(doc, idOf(doc), "ships"));
    expect(ships.label).toBe("set ships to 6 ships in round 1");
    const { added } = differences(textOf(doc), textOf(ships.doc));
    expect(added.slice(0, 3)).toEqual([
      "ships_preset 37\n",
      "ships_spawn Frigate50gun 2 British 0\n",
      "ships_spawn Frigate50gun 2 French 4\n",
    ]);
  });

  it("isn't written when the mode has no use for it", () => {
    const doc = open(round("game_mode ArmyBattlefield"));

    expect(setHere(doc, idOf(doc), "ships")).toEqual({
      kind: "refused",
      why: "Only used in sea battles.",
    });
  });

  it("isn't written while a shared file that may set it is missing", () => {
    const doc = open(round("map_name Linburg", "import shared/rules.txt"));
    const why = "Not in this file. It may be set in shared/rules.txt.";

    expect(setRule(doc, idOf(doc), "friendly_fire", true)).toEqual({ kind: "refused", why });
    expect(setHere(doc, idOf(doc), "friendly_fire")).toEqual({ kind: "refused", why });
    expect(setRange(doc, idOf(doc), "low", true)).toEqual({ kind: "refused", why });
    expect(addRule(doc, idOf(doc), "melee")).toEqual({ kind: "refused", why });
    expect(setRule(doc, idOf(doc), "map_name", "Sharpton").kind).toBe("done");
  });
});

describe("a rule that nobody can read", () => {
  const why = (lines: string[], field: RoundField, shared?: Record<string, string>) => {
    const doc = open(round(...lines), shared);
    const result = setHere(doc, idOf(doc), field);
    expect(result.kind).toBe("refused");
    expect(whyLocked(readConfig(doc), field, roundOf(doc).values[field])).toBe(
      result.kind === "refused" && result.why,
    );
    return result.kind === "refused" && result.why;
  };

  it("says that a round sets it twice", () => {
    const twice = ["wave_spawn_time_seconds 10", "wave_spawn_time_seconds 15"];
    expect(why(twice, "wave_spawn_time_seconds")).toBe(
      "This round sets it twice, to 10 and to 15 seconds. Which one counts is not documented.",
    );
    expect(why([...twice, twice[0]!], "wave_spawn_time_seconds")).toBe(
      "This round sets it 3 times, to 10, to 15 and to 10 seconds. Which one counts is not documented.",
    );
    expect(why(["friendly_fire true", "friendly_fire false"], "friendly_fire")).toBe(
      "This round sets it twice, to true and to false. Which one counts is not documented.",
    );
  });

  it("says that a shared file sets it too", () => {
    const lines = ["wave_spawn_time_seconds 20", `import ${RULES}`];
    expect(why(lines, "wave_spawn_time_seconds", { [RULES]: "wave_spawn_time_seconds 30\n" })).toBe(
      "This round sets it to 20, and shared/rules.txt to 30. Which one counts is not documented.",
    );
  });

  it("says that a round reads the file twice that sets it once", () => {
    const doc = open(
      round("import a.txt", "import a.txt", "import a.txt") + round("import a.txt"),
      {
        "a.txt": "friendly_fire true\n",
      },
    );
    expect(setRule(doc, idOf(doc), "friendly_fire", false)).toEqual({
      kind: "refused",
      why: "This round reads a.txt 3 times. Remove the extra lines under Edit as text.",
    });
    const both = open(round("import a.txt", "friendly_fire false", "import a.txt"), {
      "a.txt": "friendly_fire true\n",
    });
    expect(setRule(both, idOf(both), "friendly_fire", false)).toEqual({
      kind: "refused",
      why: "a.txt sets it to true, and this round to false. Which one counts is not documented.",
    });
  });

  it("says what stands behind the value", () => {
    expect(why(["wave_spawn_time_seconds 30 # event"], "wave_spawn_time_seconds")).toBe(
      "The file says “30 # event”. Whether the server reads past the # is not documented.",
    );
    expect(why(["wave_spawn_time_seconds 30 // event"], "wave_spawn_time_seconds")).toBe(
      "The file says “30 // event”. Whether the server reads past the // is not documented.",
    );
  });

  it("says what isn't a value", () => {
    expect(why(["friendly_fire maybe"], "friendly_fire")).toBe(
      "The file says “maybe”, and the builder can't tell what that means.",
    );
    expect(why(["friendly_fire"], "friendly_fire")).toBe(
      "The file has this setting without a value.",
    );
  });
});

describe("the sides of a round", () => {
  const sides = (attacking: string, defending: string) =>
    round(`faction_attacking ${attacking}`, "friendly_fire true", `faction_defending ${defending}`);

  it("swap, each in the manner of its own line", () => {
    const doc = open(sides("french", "British"));

    const result = done(swapSides(doc, idOf(doc)));
    expect(textOf(result.doc)).toBe(sides("british", "French"));
    expect(result.label).toBe("swap sides in round 1");
    expect(after(swapSides(result.doc, idOf(doc)))).toBe(textOf(doc));
  });

  it("swap when one side gets the nation of the other", () => {
    const doc = open(sides("French", "British"));

    for (const result of [
      setRule(doc, idOf(doc), "faction_attacking", "British"),
      setRule(doc, idOf(doc), "faction_defending", "French"),
    ]) {
      expect(done(result).label).toBe("swap sides in round 1");
      expect(after(result)).toBe(sides("British", "French"));
    }
  });

  it("swap as they are written when nobody knows them", () => {
    const doc = open(sides("Spartan", "French"));

    expect(after(swapSides(doc, idOf(doc)))).toBe(sides("French", "Spartan"));
  });

  it("don't swap when one of them isn't there or isn't clear", () => {
    const missing = open(round("faction_attacking French"));
    expect(swapSides(missing, idOf(missing))).toEqual({
      kind: "refused",
      why: "The sides can't be swapped, because this file doesn't set both of them.",
    });

    const twice = open(
      sides("French", "British").replace("friendly_fire true", "faction_defending Russian"),
    );
    expect(swapSides(twice, idOf(twice))).toEqual({
      kind: "refused",
      why: "This round sets it twice, to Russian and to British. Which one counts is not documented.",
    });
  });

  it("change the comment that the builder wrote, and no other one", () => {
    const rest = sides("French", "British").replace("start\n", "start\nmap_name SpanishFarm\n");
    const doc = open(`# Round 1: Spanish Farm, France attacks\n${rest}`);
    const byHand = open(`# Round 1: Spanish Farm, France attacks again\n${rest}`);

    const swapped = done(swapSides(doc, idOf(doc)));
    expect(textOf(swapped.doc)).toMatch(/^# Round 1: Spanish Farm, Britain attacks\n/);
    expect(after(swapSides(swapped.doc, idOf(doc)))).toBe(textOf(doc));
    expect(after(swapSides(byHand, idOf(byHand)))).toMatch(
      /^# Round 1: Spanish Farm, France attacks again\n/,
    );
  });

  it("ask once when only one of them comes from a shared file", () => {
    const main = round("faction_attacking French", `import ${RULES}`);
    const doc = open(main + round(`import ${RULES}`, "map_name Linburg"), {
      [RULES]: "# Ours\nfaction_defending british\n",
    });

    expect(swapSides(doc, idOf(doc))).toEqual({ kind: "ask", files: [RULES], rounds: [1, 2] });

    const everywhere = done(swapSides(doc, idOf(doc), "everywhere"));
    expect(everywhere.label).toBe("swap sides in 2 rounds");
    expect(everywhere.touched).toEqual([idOf(doc), idOf(doc, 2)]);
    expect(textOf(everywhere.doc, RULES)).toBe("# Ours\nfaction_defending french\n");
    expect(textOf(everywhere.doc)).toBe(textOf(doc).replace("French", "British"));

    const here = done(swapSides(doc, idOf(doc), "here"));
    expect(here.label).toBe("swap sides in round 1 only");
    expect(here.touched).toEqual([idOf(doc)]);
    expect(textOf(here.doc, RULES)).toBe(textOf(doc, RULES));
    expect(textOf(here.doc)).toBe(
      round("faction_attacking British", "# Ours", "faction_defending french") +
        round(`import ${RULES}`, "map_name Linburg"),
    );
  });

  it("ask about both files when each side comes from another one", () => {
    const main = round("import a.txt", "import b.txt") + round("import b.txt");
    const doc = open(main, {
      "a.txt": "faction_attacking French\n",
      "b.txt": "faction_defending British\n",
    });

    expect(swapSides(doc, idOf(doc))).toEqual({
      kind: "ask",
      files: ["a.txt", "b.txt"],
      rounds: [1, 2],
    });
    const everywhere = done(swapSides(doc, idOf(doc), "everywhere"));
    expect(everywhere.touched).toEqual([idOf(doc), idOf(doc, 2)]);
    expect(textOf(everywhere.doc, "b.txt")).toBe("faction_defending French\n");
    expect(after(swapSides(doc, idOf(doc), "here"))).toBe(
      round("faction_attacking British", "faction_defending French") + round("import b.txt"),
    );
  });
});

describe("a rule from a shared file", () => {
  const shared = "\uFEFF# Shared rules\n  friendly_fire true  \n\nround_time_minutes 20";
  const main = withEndings(
    [
      round("map_name Linburg", "import ./Shared\\Rules.txt", "game_mode ArmySiege"),
      round("map_name Sharpton"),
      round(`import ${RULES}`, "map_name Highlands"),
    ].join("\n"),
    "\r\n",
  );
  const doc = open(main, { [RULES]: shared });
  const id = idOf(doc);

  it("asks first, with every round that reads the file", () => {
    expect(setRule(doc, id, "friendly_fire", false)).toEqual({
      kind: "ask",
      files: [RULES],
      rounds: [1, 3],
    });
    expect(setRule(doc, id, "friendly_fire", true)).toEqual({ kind: "same" });
  });

  it("changes in every round", () => {
    const result = done(setRule(doc, id, "friendly_fire", false, "everywhere"));

    expect(result.label).toBe("turn off friendly fire in 2 rounds");
    expect(result.touched).toEqual([idOf(doc, 1), idOf(doc, 3)]);
    expect(textOf(result.doc)).toBe(main);
    expect(textOf(result.doc, RULES)).toBe(shared.replace("true", "false"));
  });

  it("changes in one round, which gets its own copy of the file", () => {
    const result = done(setRule(doc, id, "friendly_fire", false, "here"));

    expect(result.label).toBe("turn off friendly fire in round 1 only");
    expect(result.touched).toEqual([id]);
    expect(textOf(result.doc, RULES)).toBe(shared);
    expect(textOf(result.doc)).toBe(
      main.replace(
        "import ./Shared\\Rules.txt\r\n",
        "# Shared rules\r\n  friendly_fire false  \r\n\r\nround_time_minutes 20\r\n",
      ),
    );
    // These rules are its own now, so nobody has to be asked again.
    expect(setRule(result.doc, id, "round_time_minutes", 25).kind).toBe("done");
  });

  it("changes in one round, where a note behind the import line stays", () => {
    const noted = open(round(`import ${RULES} # our rules, do not touch`), {
      [RULES]: "friendly_fire true\n",
    });

    expect(after(setRule(noted, idOf(noted), "friendly_fire", false, "here"))).toBe(
      round("# our rules, do not touch", "friendly_fire false"),
    );
  });

  it("asks before a rule leaves the shared file", () => {
    const named = open(main, { [RULES]: "map_name_override Our farm\nfriendly_fire true\n" });

    expect(removeRule(named, idOf(named), "label").kind).toBe("ask");
    expect(done(removeRule(named, idOf(named), "label", "here")).label).toBe(
      "remove a rule from round 1 only",
    );
    const result = done(removeRule(named, idOf(named), "label", "everywhere"));
    expect(result.label).toBe("remove a rule from 2 rounds");
    expect(textOf(result.doc, RULES)).toBe("friendly_fire true\n");
  });

  it("doesn't put a character into a main file that can't hold it", () => {
    const old = openDoc({
      entry: MAIN,
      files: [
        { name: MAIN, text: `# Caf\u00e9\n${round(`import ${RULES}`)}`, encoding: "latin-1" },
        { name: RULES, text: "# Wrocław\nfriendly_fire true\n" },
      ],
    });

    expect(setRule(old, idOf(old), "friendly_fire", false, "everywhere").kind).toBe("done");
    expect(setRule(old, idOf(old), "friendly_fire", false, "here").kind).toBe("refused");
  });
});

describe("the player ranges", () => {
  const NAMES = ["verylow", "low", "medium", "high"] as const;
  const line = (id: string, isOn: boolean) => `population_${id}_playable ${isOn}`;

  it.each([
    ["verylow", "run round 1 with 30 or more players"],
    ["low", "run round 1 with fewer than 30 players, or 50 or more players"],
    ["medium", "run round 1 with fewer than 50 players, or 100 or more players"],
    ["high", "run round 1 with fewer than 100 players"],
  ] as const)("turn off one by one: %s", (range, label) => {
    const doc = open(round(...NAMES.map((id) => line(id, true))));

    const result = done(setRange(doc, idOf(doc), range, false));
    expect(result.label).toBe(label);
    expect(textOf(result.doc)).toBe(round(...NAMES.map((id) => line(id, id !== range))));
    const back = done(setRange(result.doc, idOf(doc), range, true));
    expect(back.label).toBe("run round 1 with any number of players");
    expect(textOf(back.doc)).toBe(textOf(doc));
    expect(setRange(doc, idOf(doc), range, true)).toEqual({ kind: "same" });
  });

  it("are called by their names while their numbers don't climb", () => {
    const rules = round(...NAMES.map((id) => line(id, id === "low")));
    const doc = open(`population_high_min_players 40\n${rules}`);

    expect(done(setRange(doc, idOf(doc), "high", true)).label).toBe(
      "turn on the fourth player range in round 1",
    );
  });

  it("can all be off", () => {
    const doc = open(round(...NAMES.map((id) => line(id, id === "low"))));

    expect(done(setRange(doc, idOf(doc), "low", false)).label).toBe(
      "run round 1 at no player count",
    );
  });

  const subsets = Array.from({ length: 16 }, (_, bits) =>
    NAMES.filter((_, index) => bits & (1 << index)),
  );
  it.each(subsets.map((there) => [there.join(" and ") || "none", there] as const))(
    "are written one at a time when the file has %s",
    (_, there) => {
      for (const range of NAMES) {
        const doc = open(round("map_name Linburg", ...there.map((id) => line(id, false))));
        const result = done(setRange(doc, idOf(doc), range, true));
        const now = textOf(result.doc);

        const kept = there.filter((id) => id !== range).map((id) => line(id, false));
        expect(now).not.toContain("undefined");
        expect(result.label).not.toMatch(/undefined|unknown/);
        expect(now.split("\n").filter((text) => text.startsWith("population"))).toEqual(
          expect.arrayContaining([...kept, line(range, true)]),
        );
        expect(now.split("\n").filter((text) => text.startsWith("population"))).toHaveLength(
          kept.length + 1,
        );
        expect(valueOf(roundOf(result.doc).values.population)?.[range]).toBe(true);
      }
    },
  );

  it("are in order when one is added between the others", () => {
    const doc = open(round(line("verylow", true), line("high", true)));

    const result = done(setRange(doc, idOf(doc), "low", false));
    expect(textOf(result.doc)).toBe(
      round(line("verylow", true), line("low", false), line("high", true)),
    );
    expect(result.label).toBe("turn off the second player range in round 1");
  });

  it("ask when one comes from a shared file", () => {
    const doc = open(round(line("low", true), `import ${RULES}`), {
      [RULES]: `${line("medium", true)}\n`,
    });

    expect(setRange(doc, idOf(doc), "low", false).kind).toBe("done");
    expect(setRange(doc, idOf(doc), "medium", false).kind).toBe("ask");
    const result = done(setRange(doc, idOf(doc), "medium", false, "here"));
    expect(textOf(result.doc)).toBe(round(line("low", true), line("medium", false)));
  });

  it("aren't added while a missing file may set them", () => {
    const doc = open(round(line("low", true), `import ${RULES}`));

    expect(setRange(doc, idOf(doc), "low", false).kind).toBe("done");
    expect(setRange(doc, idOf(doc), "high", false)).toEqual({
      kind: "refused",
      why: "Not in this file. It may be set in shared/rules.txt.",
    });
  });
});

describe("class limits", () => {
  const LINES = [
    "map_name Linburg",
    "# Spawn A: attackers",
    "spawn_override A  Rifleman 4",
    "spawn_override A Surgeon 2",
    "",
    "# Spawn B: defenders",
    "spawn_override B Guard 10",
    "population_low_playable true",
  ];
  const doc = open(round(...LINES));
  const id = idOf(doc);
  const limitsOf = (doc: Doc) => valueOf(roundOf(doc).values.limits) ?? [];
  const change = (
    work: (limits: readonly ClassLimit[]) => readonly ClassLimit[],
    from = doc,
    label = "change it",
  ) => setLimits(from, idOf(from), work(limitsOf(from)), label);
  const limit = (point: string, type: string, count: number, usedBy: ClassLimit["usedBy"] = null) =>
    ({ point, class: type, count, usedBy, place: null }) satisfies ClassLimit;
  /** The lines of the round after some were replaced. */
  const lines = (...changes: [number, number, ...string[]][]) => {
    const now = [...LINES];
    for (const [at, count, ...texts] of changes.toReversed()) now.splice(at, count, ...texts);
    return round(...now);
  };

  it("change on their own line", () => {
    const result = done(
      setLimits(
        doc,
        id,
        limitsOf(doc).map((limit, at) => (at === 0 ? { ...limit, count: 6 } : limit)),
        "limit Riflemen to 6",
      ),
    );
    expect(result.label).toBe("limit Riflemen to 6 in round 1");
    expect(textOf(result.doc)).toBe(lines([2, 1, "spawn_override A  Rifleman 6"]));

    expect(
      after(change((all) => all.map((one, at) => (at === 1 ? { ...one, class: "Sapper" } : one)))),
    ).toBe(lines([3, 1, "spawn_override A Sapper 2"]));
    expect(change((all) => all)).toEqual({ kind: "same" });
  });

  it("are added behind the others of their spawn point", () => {
    expect(after(change((all) => [...all, limit("A", "Sapper", 3, "attackers")]))).toBe(
      lines([4, 0, "spawn_override A Sapper 3"]),
    );
  });

  it("are added with a comment when their spawn point is new", () => {
    const more = [limit("C", "Sapper", 3, "attackers"), limit("C", "Guard", 1, "attackers")];

    expect(after(change((all) => [...all, ...more]))).toBe(
      lines([
        7,
        0,
        "# Spawn C: attackers",
        "spawn_override C Sapper 3",
        "spawn_override C Guard 1",
      ]),
    );
  });

  it("begin in a round that has none", () => {
    const empty = open(round("map_name Linburg", "population_low_playable true"));

    const result = setLimits(empty, idOf(empty), [limit("A", "Rifleman", 4, "attackers")], "add");
    expect(after(result)).toBe(
      round(
        "map_name Linburg",
        "# Spawn A: attackers",
        "spawn_override A Rifleman 4",
        "population_low_playable true",
      ),
    );
    expect(addRule(empty, idOf(empty), "limits")).toEqual({ kind: "same" });
  });

  it("leave one by one, and the last one takes the comment of the builder with it", () => {
    const first = done(change((all) => all.filter((_, at) => at !== 0)));
    expect(textOf(first.doc)).toBe(lines([2, 1]));
    expect(limitsOf(first.doc)[0]).toMatchObject({ class: "Surgeon", usedBy: "attackers" });

    expect(after(change((all) => all.filter(({ point }) => point !== "B")))).toBe(lines([5, 2]));
  });

  it("move to another spawn point together with their comment", () => {
    const moved = change((all) =>
      all.map((one) => (one.point === "A" ? { ...one, point: "C" } : one)),
    );
    expect(after(moved)).toBe(
      lines([
        1,
        3,
        "# Spawn C: attackers",
        "spawn_override C  Rifleman 4",
        "spawn_override C Surgeon 2",
      ]),
    );
    const back = change(
      (all) => all.map((one) => (one.point === "C" ? { ...one, point: "A" } : one)),
      done(moved).doc,
    );
    expect(after(back)).toBe(textOf(doc));
  });

  it("say who uses the spawn point in the comment above", () => {
    const used = change((all) =>
      all.map((one) => (one.point === "A" ? { ...one, usedBy: "defenders" as const } : one)),
    );
    expect(after(used)).toBe(lines([1, 1, "# Spawn A: defenders"]));

    const bare = open(round("  spawn_override A Rifleman 4", "spawn_override B Guard 1"));
    const noted = change(
      (all) => all.map((one, at) => (at === 1 ? { ...one, usedBy: "defenders" as const } : one)),
      bare,
    );
    expect(after(noted)).toBe(
      round("  spawn_override A Rifleman 4", "# Spawn B: defenders", "spawn_override B Guard 1"),
    );
    expect(limitsOf(done(noted).doc)[1]!.usedBy).toBe("defenders");
  });

  it("keep a comment that somebody wrote", () => {
    const byHand = open(round("# Our attackers", "spawn_override A Rifleman 4"));

    expect(after(change(() => [], byHand))).toBe(round("# Our attackers"));
    expect(
      change((all) => all.map((one) => ({ ...one, usedBy: "defenders" as const })), byHand),
    ).toEqual({
      kind: "refused",
      why: "Somebody wrote their own comment above spawn A. Change it under Edit as text.",
    });
  });

  it("say who uses a spawn point also after its limits moved away from the comment", () => {
    const byHand = open(
      round("# the attackers at A", "spawn_override A Guard 10", "spawn_override A Sapper 5"),
    );
    const moved = done(
      change((all) => all.map((one, at) => (at === 1 ? { ...one, point: "B" } : one)), byHand),
    );
    expect(textOf(moved.doc)).toBe(
      round(
        "# the attackers at A",
        "spawn_override A Guard 10",
        "# Spawn B: attackers",
        "spawn_override B Sapper 5",
      ),
    );
    expect(limitsOf(moved.doc).map(({ usedBy }) => usedBy)).toEqual(["attackers", "attackers"]);
  });

  it("have a comment that is right after the one below it left", () => {
    const stacked = open(
      round(
        "# Spawn B: defenders",
        "# Spawn A: attackers",
        "spawn_override B Sapper 5",
        "spawn_override A Guard 10",
      ),
    );
    const fewer = done(change(([first]) => [first!], stacked));
    expect(textOf(fewer.doc)).toBe(round("# Spawn B", "spawn_override B Sapper 5"));
  });

  it("don't get the comment of a spawn point that left", () => {
    const byHand = open(
      round("# the attackers at A", "spawn_override A Guard 10", "spawn_override B Sapper 5"),
    );
    const fewer = done(change(([, second]) => [second!], byHand));
    expect(textOf(fewer.doc)).toBe(round("# the attackers at A", "", "spawn_override B Sapper 5"));
    expect(limitsOf(fewer.doc)).toMatchObject([{ point: "B", usedBy: null }]);
  });

  it("don't get that comment at a second place either", () => {
    const lines = [
      ["# Spawn A", "spawn_override A Guard 10", "spawn_override B Sapper 5"],
      ["# the attackers at C", "spawn_override C Guard 2", "spawn_override A Sapper 3"],
    ] as const;
    const byHand = open(round(...lines.flat()));
    const fewer = done(change((all) => all.filter(({ point }) => point !== "C"), byHand));
    expect(textOf(fewer.doc)).toBe(
      round(...lines[0], "# the attackers at C", "", "spawn_override A Sapper 3"),
    );
    expect(limitsOf(fewer.doc).map(({ usedBy }) => usedBy)).toEqual([null, null, null]);
  });

  it("don't get that comment with a new spawn point either", () => {
    const byHand = open(round("# the attackers at A", "spawn_override A Guard 10"));
    const other = done(change(() => [limit("B", "Sapper", 5, null)], byHand));
    expect(textOf(other.doc)).toBe(
      round("# the attackers at A", "", "# Spawn B", "spawn_override B Sapper 5"),
    );
    expect(limitsOf(other.doc)).toMatchObject([{ point: "B", usedBy: null }]);
  });

  it("have one comment for a spawn point whose limits stand apart", () => {
    const apart = [
      "spawn_override A Sapper 14",
      "# Spawn A: attackers",
      "spawn_override B Guard 39",
      "spawn_override A Rifleman 42",
    ];
    const mixed = open(round(...apart));
    const used = change(
      (all) => all.map((one) => (one.point === "A" ? { ...one, usedBy: "defenders" } : one)),
      mixed,
    );
    expect(after(used)).toBe(
      round("# Spawn A: defenders", apart[0]!, "spawn_override B Guard 39", apart[3]!),
    );
  });

  it("change once when the round reads their file twice", () => {
    const main = round(`import ${RULES}`, "spawn_override B Guard 1", `import ${RULES}`);
    const doc = open(main, { [RULES]: "spawn_override A Surgeon 4\n" });

    expect(limitsOf(doc)).toHaveLength(2);
    const next = limitsOf(doc).map((one) => (one.point === "A" ? { ...one, count: 5 } : one));
    const result = done(setLimits(doc, idOf(doc), next, "limit Surgeons to 5", "everywhere"));
    expect(limitsOf(result.doc).map(({ count }) => count)).toEqual([5, 1]);
  });

  it("have a class that nobody knows in the letters that were typed", () => {
    for (const [old, known] of [
      ["guard", "sapper"],
      ["GUARD", "SAPPER"],
      ["Guard", "Sapper"],
    ]) {
      const doc = open(round(`spawn_override A ${old} 10`));
      const to = (type: string) => after(change((all) => [{ ...all[0]!, class: type }], doc));
      expect(to("MyModClass")).toBe(round("spawn_override A MyModClass 10"));
      expect(to("Sapper")).toBe(round(`spawn_override A ${known} 10`));
    }
  });

  it("don't tell a password that is a word of the undo step", () => {
    const doc = open(`server_password update\n${round("spawn_override A Guard 1")}`);

    const result = change((all) => [{ ...all[0]!, count: 2 }], doc, "update Guards at spawn A");
    expect(done(result).label).toBe("update Guards at spawn A in round 1");
  });

  it("are removed as one rule", () => {
    const result = done(removeRule(doc, id, "limits"));

    expect(textOf(result.doc)).toBe(round(LINES[0]!, "", LINES[7]!));
    expect(result.label).toBe("remove a rule from round 1");
    expect(removeRule(result.doc, id, "limits")).toEqual({ kind: "same" });
  });

  it("ask when they come from a shared file, and change the same line afterwards", () => {
    const shared = `# Shared\n${LINES.slice(1, 4).join("\n")}\n`;
    const doc = open(round("map_name Linburg", `import ${RULES}`), { [RULES]: shared });
    const next = limitsOf(doc).map((one, at) => (at === 1 ? { ...one, count: 9 } : one));

    expect(setLimits(doc, idOf(doc), next, "limit Surgeons to 9").kind).toBe("ask");
    const everywhere = setLimits(doc, idOf(doc), next, "limit Surgeons to 9", "everywhere");
    expect(done(everywhere).label).toBe("limit Surgeons to 9 in 1 round");
    expect(textOf(done(everywhere).doc, RULES)).toBe(shared.replace("Surgeon 2", "Surgeon 9"));
    const here = setLimits(doc, idOf(doc), next, "limit Surgeons to 9", "here");
    expect(after(here)).toBe(
      round("map_name Linburg", "# Shared", ...LINES.slice(1, 3), "spawn_override A Surgeon 9"),
    );

    const more = [...limitsOf(doc), limit("A", "Sapper", 1, "attackers")];
    expect(setLimits(doc, idOf(doc), more, "add").kind).toBe("ask");
    expect(after(setLimits(doc, idOf(doc), more, "add", "here"))).toContain(
      "spawn_override A Surgeon 2\nspawn_override A Sapper 1\n!map_rotation end",
    );
  });
});

describe("ships", () => {
  const LINES = [
    "game_mode NavalBattlefield",
    "ships_preset 37",
    "ships_spawn frigate50gun  2 british 3",
    "ships_spawn Gunboat 1 French 4",
    "ships_spawn Gunboat 1 French 4",
    "population_low_playable true",
  ];
  const doc = open(round(...LINES));
  const shipsOf = (doc: Doc) => valueOf(roundOf(doc).values.ships) ?? [];
  const ship = (ship: string, count: number, side: string): ShipLine => ({
    ship,
    count,
    side,
    color: null,
    place: null,
  });

  it("change on their own line, also when another line says the same", () => {
    const next = shipsOf(doc).map((one, at) => (at === 2 ? { ...one, count: 2 } : one));

    const result = done(setShips(doc, idOf(doc), next));
    expect(textOf(result.doc)).toBe(round(...LINES.with(4, "ships_spawn Gunboat 2 French 4")));
    expect(result.label).toBe("set 2 Gunboats for France in round 1");
    expect(setShips(doc, idOf(doc), shipsOf(doc))).toEqual({ kind: "same" });
  });

  it("keep their blanks, their spelling and their color", () => {
    const next = shipsOf(doc).map((one, at) => (at === 0 ? { ...one, count: 1 } : one));

    const result = done(setShips(doc, idOf(doc), next));
    expect(textOf(result.doc)).toBe(
      round(...LINES.with(2, "ships_spawn frigate50gun  1 british 3")),
    );
    expect(result.label).toBe("set 1 50-Gun Frigate for Britain in round 1");
  });

  it("are added behind the others and leave with their line", () => {
    const [first, second] = shipsOf(doc);

    expect(
      after(setShips(doc, idOf(doc), [...shipsOf(doc), ship("Rocketboat", 1, "French")])),
    ).toBe(round(...LINES.toSpliced(5, 0, "ships_spawn Rocketboat 1 French 4")));
    const fewer = done(setShips(doc, idOf(doc), [first!, second!]));
    expect(textOf(fewer.doc)).toBe(round(...LINES.toSpliced(4, 1)));
    expect(fewer.label).toBe("change the ships in round 1");
  });

  it("bring the preset with them that leaves the ships to these lines", () => {
    const empty = open(round("game_mode NavalBattlefield"));

    const added = done(setShips(empty, idOf(empty), [ship("Gunboat", 2, "British")]));
    expect(textOf(added.doc)).toBe(
      round("game_mode NavalBattlefield", "ships_preset 37", "ships_spawn Gunboat 2 British 0"),
    );
    expect(after(setShips(added.doc, idOf(empty), []))).toBe(textOf(empty));
  });

  it("change once when the round reads their file twice", () => {
    const main = round("game_mode NavalBattlefield", `import ${RULES}`, `import ${RULES}`);
    const doc = open(main, { [RULES]: "ships_spawn Gunboat 1 French 4\n" });

    expect(shipsOf(doc)).toHaveLength(1);
    const next = shipsOf(doc).map((one) => ({ ...one, count: 3 }));
    const result = done(setShips(doc, idOf(doc), next, "everywhere"));
    expect(shipsOf(result.doc)).toMatchObject([{ count: 3 }]);
  });
});

describe("rules that people add", () => {
  it.each([
    [
      "sappers",
      "add sapper supplies to round 1",
      ["sappers_attacking_starting_materials 70", "sappers_defending_starting_materials 70"],
    ],
    ["melee", "add melee only to round 1", ["melee_weapons_only true"]],
    ["label", "add a name for players to round 1", ["map_name_override Spanish Farm"]],
  ] as const)("%s", (rule, label, added) => {
    const doc = open(round("map_name SpanishFarm", "game_mode ArmySiege"));

    const result = done(addRule(doc, idOf(doc), rule));
    expect(result.label).toBe(label);
    expect(differences(textOf(doc), textOf(result.doc))).toEqual({
      gone: [],
      added: added.map((text) => `${text}\n`),
    });
    expect(addRule(result.doc, idOf(doc), rule)).toEqual({ kind: "same" });

    const back = done(removeRule(result.doc, idOf(doc), rule));
    expect(back.label).toBe("remove a rule from round 1");
    expect(textOf(back.doc)).toBe(textOf(doc));
  });

  it("says why a round without a map can't get a name", () => {
    const doc = open(round("game_mode ArmySiege"));
    const why = "Choose a map first.";
    expect(addRule(doc, idOf(doc), "label")).toEqual({ kind: "refused", why });
  });
});

describe("the settings for the whole server", () => {
  const text = `# Ours\nserver_name Friday Night\nserver_port 20100\n\n${round("map_name Linburg")}`;

  it.each([
    ["server_name", "Sunday Night", "set server name to “Sunday Night”"],
    ["server_region", "usa", "set region to USA"],
    ["server_welcome_message", "Welcome!", "set welcome message to “Welcome!”"],
    ["network_broadcast_mode", "Competitive", "set network mode to Competitive"],
    ["frontlines_mode", true, "set era to Frontlines"],
    ["map_rotation_start_randomise", true, "turn on shuffling"],
    ["map_voting_duration", 20, "set voting time to 20 seconds"],
    ["map_voting_allow_same_map", true, "turn on repeats in the vote"],
    ["artillery_fieldgun_respawn_timer", 60, "set field guns return after to 60 seconds"],
  ] as const)("%s", (field, value, label) => {
    const doc = open(text);

    const result = done(setServer(doc, field, value));
    expect(result.label).toBe(label);
    expect(result.touched).toEqual([]);
    expect(readConfig(result.doc).server[field]).toMatchObject({ state: "set", value });
    const isThere = field === "server_name";
    expect(differences(text, textOf(result.doc))).toEqual({
      gone: isThere ? ["server_name Friday Night\n"] : [],
      added: [`${field} ${value}\n`],
    });
    expect(textOf(result.doc)).toMatch(/^# Ours\nserver_name /);
  });

  it("come behind the last line for the server when none of them is there", () => {
    const start = `server_port 20100\n\n# Round one\n${round("map_name Linburg")}`;

    expect(after(setServer(open(start), "server_region", "usa"))).toBe(
      start.replace("20100\n", "20100\nserver_region usa\n"),
    );
  });

  it("come first in a file that starts with a round", () => {
    const start = `\uFEFF# Round one\r\n${withEndings(round("map_name Linburg"), "\r\n")}`;

    expect(after(setServer(open(start), "server_region", "usa"))).toBe(
      start.replace("\uFEFF", "\uFEFFserver_region usa\r\n"),
    );
  });

  it("come last in a file without rounds, which then still ends as it did", () => {
    expect(after(setServer(open("server_name A\r\nserver_port 1"), "server_region", "usa"))).toBe(
      "server_name A\r\nserver_region usa\r\nserver_port 1",
    );
    expect(after(setServer(open("server_port 1\r\nserver_name A"), "server_region", "usa"))).toBe(
      "server_port 1\r\nserver_name A\r\nserver_region usa",
    );
    expect(after(setServer(open(""), "server_region", "usa"))).toBe("server_region usa\n");
  });

  it("need a name for the server, but no welcome message", () => {
    const doc = open("server_name A\nserver_welcome_message Hello\n");

    expect(setServer(doc, "server_name", "  ")).toEqual({
      kind: "refused",
      why: "The server needs a name.",
    });
    const empty = done(setServer(doc, "server_welcome_message", " "));
    expect(empty.label).toBe("set welcome message to not set");
    expect(textOf(empty.doc)).toBe("server_name A\n");
    expect(setServer(empty.doc, "server_welcome_message", "")).toEqual({ kind: "same" });
    expect(after(setServer(empty.doc, "server_welcome_message", "Hello"))).toBe(textOf(doc));
    expect(after(setServer(open("server_welcome_message \n"), "server_welcome_message", ""))).toBe(
      "",
    );
  });

  it("put a value on a line that has none", () => {
    expect(
      after(setServer(open("server_welcome_message\n"), "server_welcome_message", "Hello")),
    ).toBe("server_welcome_message Hello\n");
  });

  it("ask when they come from a shared file, which no round has to read", () => {
    const main = `import ${RULES}\r\n\r\n${withEndings(round("map_name Linburg"), "\r\n")}`;
    const doc = open(main, { [RULES]: "server_region europe\nserver_name Friday" });

    expect(setServer(doc, "server_region", "usa")).toEqual({
      kind: "ask",
      files: [RULES],
      rounds: [],
    });
    const everywhere = done(setServer(doc, "server_region", "usa", "everywhere"));
    expect(everywhere).toMatchObject({ label: "set region to USA", touched: [] });
    expect(textOf(everywhere.doc)).toBe(main);
    expect(textOf(everywhere.doc, RULES)).toBe("server_region usa\nserver_name Friday");

    const here = done(setServer(doc, "server_region", "usa", "here"));
    expect(here).toMatchObject({ label: "set region to USA", touched: [] });
    expect(textOf(here.doc)).toBe(
      main.replace(`import ${RULES}`, "server_region usa\r\nserver_name Friday"),
    );
    expect(textOf(here.doc, RULES)).toBe(textOf(doc, RULES));
  });

  it("touch the rounds that read the same shared file", () => {
    const main = `import ${RULES}\n\n${round("map_name Linburg")}${round(`import ${RULES}`)}`;
    const doc = open(main, { [RULES]: "server_name A\n" });

    expect(done(setServer(doc, "server_name", "B", "everywhere")).touched).toEqual([idOf(doc, 2)]);
    expect(done(setServer(doc, "server_name", "B", "here")).touched).toEqual([]);
  });

  it("take a long text without a wait", () => {
    const doc = open(text);
    const long = `a${" ".repeat(60_000)}b`;
    const started = performance.now();
    const result = setServer(doc, "server_welcome_message", `\t ${long} \t`);
    expect(performance.now() - started).toBeLessThan(300);
    expect(after(result)).toContain(`\nserver_welcome_message ${long}\n`);
  });

  it("say when nobody can read them", () => {
    const doc = open("server_region usa\nserver_region europe\n");

    expect(setServer(doc, "server_region", "japan")).toEqual({
      kind: "refused",
      why: "This file sets it twice, to usa and to europe. Which one counts is not documented.",
    });
  });
});

describe("voting for the next round", () => {
  const rounds =
    round("game_mode ArmySiege") +
    round("game_mode armybattlefield") +
    round("game_mode ArmySiege");

  it("brings everything that a vote needs", () => {
    const doc = open(`server_name A\nmap_voting_max_choices 5\n\n${rounds}`);

    const on = done(setServer(doc, "map_voting_enabled", true));
    expect(on.label).toBe("turn on voting for the next round");
    expect(textOf(on.doc)).toBe(
      [
        "server_name A",
        "map_voting_enabled true",
        "map_voting_duration 15",
        "map_voting_max_choices 5",
        "map_voting_history_count 3",
        "map_voting_allow_same_map false",
        "map_voting_gameplay_modes ArmySiege ArmyBattlefield",
        "",
        rounds,
      ].join("\n"),
    );
  });

  it("only changes its own line when it is turned off", () => {
    const doc = open(`map_voting_enabled TRUE\nmap_voting_duration 20\n\n${rounds}`);

    const off = done(setServer(doc, "map_voting_enabled", false));
    expect(off.label).toBe("turn off voting for the next round");
    expect(textOf(off.doc)).toBe(textOf(doc).replace("TRUE", "FALSE"));
    expect(setServer(doc, "map_voting_enabled", true)).toEqual({ kind: "same" });
  });

  it("lists no modes while a round doesn't tell its own", () => {
    const doc = open(`map_voting_enabled false\n${rounds}${round("map_name Linburg")}`);

    const on = after(setServer(doc, "map_voting_enabled", true));
    expect(on).toContain("map_voting_enabled true\nmap_voting_duration 15\n");
    expect(on).not.toContain("map_voting_gameplay_modes");
  });

  it("adds nothing that a missing file may bring", () => {
    const doc = open(`map_voting_enabled false\nimport ${RULES}\n${rounds}`);

    expect(after(setServer(doc, "map_voting_enabled", true))).toBe(
      textOf(doc).replace("false", "true"),
    );
  });

  it("lists the new mode of a round, if the list was the one of the rotation", () => {
    const listed = open(`map_voting_gameplay_modes ArmyBattlefield ArmySiege\n${rounds}`);
    const chosen = open(`map_voting_gameplay_modes ArmySiege\n${rounds}`);

    expect(after(setRule(listed, idOf(listed, 2), "game_mode", "ArmyAssault"))).toMatch(
      /^map_voting_gameplay_modes ArmySiege ArmyAssault\n/,
    );
    expect(after(setRule(listed, idOf(listed, 1), "game_mode", "ArmyBattlefield"))).toMatch(
      /^map_voting_gameplay_modes ArmyBattlefield ArmySiege\n/,
    );
    expect(after(setRule(chosen, idOf(chosen, 2), "game_mode", "ArmyAssault"))).toMatch(
      /^map_voting_gameplay_modes ArmySiege\n/,
    );
  });
});

describe("where the player ranges start", () => {
  const starts = (low: number, medium: number, high: number) =>
    [
      `population_low_min_players ${low}`,
      `population_medium_min_players ${medium}`,
      `population_high_min_players ${high}`,
      "",
    ].join("\n");

  it.each([
    ["low", 20, [20, 50, 100]],
    ["low", 60, [60, 61, 100]],
    ["low", 150, [150, 151, 152]],
    ["low", 0, [1, 50, 100]],
    ["medium", 10, [30, 31, 100]],
    ["medium", 100, [30, 100, 101]],
    ["high", 150, [30, 50, 150]],
    ["high", 40, [30, 50, 51]],
  ] as const)("always climb: %s at %i", (range, players, [low, medium, high]) => {
    const doc = open(`server_name A\n${starts(30, 50, 100)}`);

    const result = done(setRangeStart(doc, range, players));
    expect(result.label).toBe("change the player ranges");
    expect(textOf(result.doc)).toBe(`server_name A\n${starts(low, medium, high)}`);
  });

  it("only write what isn't the game's own number any more", () => {
    const doc = open("server_name A\n");

    expect(after(setRangeStart(doc, "low", 60))).toBe(
      "server_name A\npopulation_low_min_players 60\npopulation_medium_min_players 61\n",
    );
    expect(after(setRangeStart(doc, "high", 100))).toBe(
      "server_name A\npopulation_high_min_players 100\n",
    );
  });

  it("don't change when they are the same or can't be read", () => {
    const doc = open(starts(30, 50, 100));
    const unclear = open(starts(30, 50, 100).replace("50", "50 # busy"));

    expect(setRangeStart(doc, "medium", 50)).toEqual({ kind: "same" });
    expect(setRangeStart(unclear, "low", 20).kind).toBe("done");
    expect(setRangeStart(unclear, "low", 60)).toEqual({
      kind: "refused",
      why: "The file says “50 # busy”. Whether the server reads past the # is not documented.",
    });
  });
});

describe("passwords and webhooks", () => {
  const SECRET = "not-a-real-password-1";
  const OLD = "not-a-real-password-0";
  const set = (text: string, value: string | null = SECRET) =>
    setSecret(open(text), "server_password", value);

  it.each([
    ["one that was typed", `server_password ${OLD}`, `server_password ${SECRET}`],
    ["one with blanks", ` SERVER_PASSWORD \t${OLD} `, ` SERVER_PASSWORD \t${SECRET} `],
    ["a mark", "server_password KEPT-VALUE-abcdefgh12345678", `server_password ${SECRET}`],
    ["a placeholder", "server_password <SERVER_PASSWORD>", `server_password ${SECRET}`],
    ["nothing", "server_password", `server_password ${SECRET}`],
    ["nothing and a blank", "server_password ", `server_password ${SECRET}`],
    ["a line that is off", `#server_password ${OLD}`, `server_password ${SECRET}`],
    ["a line that is off with blanks", `  # server_password  x`, `  server_password  ${SECRET}`],
    ["a line that is off with slashes", "// server_password x", `server_password ${SECRET}`],
    ["an empty line that is off", "#server_password", `server_password ${SECRET}`],
    ["no line", "server_region usa", `server_region usa\nserver_password ${SECRET}`],
    [
      "a line that is off next to one that is on",
      `#server_password x\nserver_password ${OLD}`,
      `#server_password x\nserver_password ${SECRET}`,
    ],
    [
      "a line that is off with a note",
      "#server_password x # ask Bob",
      `#server_password x # ask Bob\nserver_password ${SECRET}`,
    ],
    [
      "a placeholder in words that is off",
      "#server_password <your password>",
      `server_password ${SECRET}`,
    ],
    [
      "nothing in a sentence about the password",
      "# server_password is changed every Friday, ask Tom",
      `# server_password is changed every Friday, ask Tom\nserver_password ${SECRET}`,
    ],
  ])("replaces %s", (_, before, now) => {
    for (const [mark, ending] of [
      ["", "\n"],
      ["\uFEFF", "\r\n"],
    ] as const) {
      const file = (text: string) => mark + withEndings(`${text}\nserver_port 1\n`, ending);
      const result = done(set(file(before)));

      expect(textOf(result.doc)).toBe(file(now));
      expect(result.label).toBe("ask for a join password");
      expect(valueOf(readConfig(result.doc).server.server_password)).toBe("typed");
    }
  });

  it.each([
    ["typed", `server_password ${OLD}\n`, ""],
    ["held", "server_password KEPT-VALUE-abcdefgh12345678\n", ""],
    ["placeholder", "server_password <SERVER_PASSWORD>\n", ""],
    ["empty", "server_password \n", ""],
  ])("takes the line of a join password away: %s", (_, before, now) => {
    for (const value of [null, "", "  "]) {
      const result = done(set(`server_name A\n${before}`, value));
      expect(textOf(result.doc)).toBe(`server_name A\n${now}`);
      expect(result.label).toBe("let anyone join");
    }
  });

  it("does nothing when there is nothing to take away", () => {
    expect(set("server_name A\n", null)).toEqual({ kind: "same" });
    expect(set(`#server_password ${OLD}\n`, null)).toEqual({ kind: "same" });
    expect(set(`server_password ${SECRET}\n`)).toEqual({ kind: "same" });
  });

  it("leaves a placeholder on a switched-off line where the admin password was", () => {
    const doc = open(`\uFEFF  Server_Admin_Password  ${OLD}\r\nserver_name A\r\n`);

    const cleared = done(setSecret(doc, "server_admin_password", null));
    expect(cleared.label).toBe("clear the admin password");
    expect(textOf(cleared.doc)).toBe(
      "\uFEFF  #Server_Admin_Password <ADMIN_PASSWORD>\r\nserver_name A\r\n",
    );
    expect(setSecret(cleared.doc, "server_admin_password", null)).toEqual({ kind: "same" });

    const typed = done(setSecret(cleared.doc, "server_admin_password", SECRET));
    expect(typed.label).toBe("set the admin password");
    expect(textOf(typed.doc)).toBe(`\uFEFF  Server_Admin_Password ${SECRET}\r\nserver_name A\r\n`);
  });

  it.each([
    ["discord_webhook_warning_id", "the ID of the warning webhook"],
    ["discord_webhook_warning_token", "the token of the warning webhook"],
    ["discord_webhook_banmute_id", "the ID of the ban and mute webhook"],
    ["discord_webhook_banmute_token", "the token of the ban and mute webhook"],
  ] as const)("types %s and takes it away", (setting, name) => {
    const doc = open("server_name A\n");

    const typed = done(setSecret(doc, setting, SECRET));
    expect(typed.label).toBe(`set ${name}`);
    expect(textOf(typed.doc)).toBe(`server_name A\n${setting} ${SECRET}\n`);
    const removed = done(setSecret(typed.doc, setting, null));
    expect(removed.label).toBe(`remove ${name}`);
    expect(textOf(removed.doc)).toBe(textOf(doc));
  });

  it("asks when a shared file has it, without telling it", () => {
    const doc = open(`import ${RULES}\n`, { [RULES]: `server_password ${OLD}\n` });

    const asked = setSecret(doc, "server_password", SECRET);
    expect(asked).toEqual({ kind: "ask", files: [RULES], rounds: [] });
    const here = done(setSecret(doc, "server_password", SECRET, "here"));
    expect(textOf(here.doc)).toBe(`server_password ${SECRET}\n`);
    expect(textOf(here.doc, RULES)).toBe(`server_password ${OLD}\n`);
  });

  it.each(["#1-password", "one #two", "one // two", "//one"])(
    "refuses %s, which nobody could read afterwards",
    (value) => {
      expect(set("server_name A\n", value)).toEqual({
        kind: "refused",
        why: "This can't start with # or //, or have one behind a space. Nobody knows whether the server reads what follows.",
      });
    },
  );

  it("never tells a secret when it refuses", () => {
    const twice = set(`server_password ${OLD}\nserver_password ${SECRET}\n`);
    const shared = setSecret(
      open(`server_password ${OLD}\nimport ${RULES}\n`, { [RULES]: `server_password ${SECRET}` }),
      "server_password",
      "another",
    );
    const tail = set(`server_password ${OLD} # old\n`);
    const broken = set("server_name A\n", `${SECRET}\nserver_name B`);

    expect([twice, shared, tail, broken]).toEqual([
      {
        kind: "refused",
        why: "This file sets it twice. Which one counts is not documented.",
      },
      {
        kind: "refused",
        why: "This file sets it, and shared/rules.txt too. Which one counts is not documented.",
      },
      {
        kind: "refused",
        why: "There is a # behind the value. Whether the server reads past the # is not documented.",
      },
      { kind: "refused", why: "This has to fit on one line." },
    ]);
  });
});

describe("changing lines", () => {
  const doc = open("one\r\ntwo\nthree");
  const at = (line: number) => ({ file: MAIN, line });

  it("gives new lines the ending of the line above them", () => {
    const changed = changeLines(doc, [
      { kind: "insert", file: MAIN, before: 0, lines: ["zero"] },
      { kind: "insert", file: MAIN, before: 1, lines: ["a", "b"] },
      { kind: "insert", file: MAIN, before: 3, lines: ["four", "five"] },
    ]);
    expect(textOf(changed)).toBe("zero\r\none\r\na\r\nb\r\ntwo\nthree\nfour\nfive");
  });

  it("counts all places in the text before the change", () => {
    const changed = changeLines(doc, [
      { kind: "remove", at: at(0), count: 2 },
      { kind: "insert", file: MAIN, before: 2, lines: ["2"] },
      { kind: "line", at: at(2), text: "3" },
    ]);
    expect(textOf(changed)).toBe("2\n3");
  });

  it("lets a file without an ending on its last line stay like that", () => {
    const shorter = changeLines(doc, [{ kind: "remove", at: at(2) }]);
    expect(textOf(shorter)).toBe("one\r\ntwo");

    const back = changeLines(shorter, [
      { kind: "insert", file: MAIN, before: 2, lines: ["three"] },
    ]);
    expect(textOf(back)).toBe("one\r\ntwo\r\nthree");
  });

  it("doesn't lose an empty line when two line endings meet", () => {
    const old = open("one\rtwo\n\nthree\n");

    const changed = changeLines(old, [{ kind: "remove", at: at(1) }]);
    expect(
      readConfig(changed)
        .lines.get(MAIN)!
        .map(({ text }) => text),
    ).toEqual(["one", "", "three"]);
  });

  it("keeps the byte order mark at the start of the file", () => {
    const marked = open("\uFEFFone\ntwo\n");

    expect(textOf(changeLines(marked, [{ kind: "remove", at: at(0) }]))).toBe("\uFEFFtwo\n");
    const swapped = changeLines(marked, [
      { kind: "line", at: at(0), text: "two" },
      { kind: "line", at: at(1), text: "\uFEFFone" },
    ]);
    expect(textOf(swapped)).toBe("\uFEFFtwo\none\n");
  });

  it("leaves other files and the old config as they are", () => {
    const two = open("one\n", { [RULES]: "two\n" });
    const changed = changeLines(two, [{ kind: "line", at: at(0), text: "1" }]);

    expect(textOf(two)).toBe("one\n");
    expect(fileOf(changed.files, RULES)).toBe(fileOf(two.files, RULES));
  });
});

describe("the manner of a value", () => {
  it.each([
    ["french", "Prussian", "prussian"],
    ["FRENCH", "Prussian", "PRUSSIAN"],
    ["French", "Prussian", "Prussian"],
    ["TRUE", "false", "FALSE"],
    ["True", "false", "False"],
    ["true", "false", "false"],
    ["ArmySiege", "ArmyConquest", "ArmyConquest"],
    ["37", "Standard", "Standard"],
    ["A", "B", "B"],
  ])("%s → %s", (old, next, written) => {
    expect(spelledLike(old, next)).toBe(written);
  });
});
