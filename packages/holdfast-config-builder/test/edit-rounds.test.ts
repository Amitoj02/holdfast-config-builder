import { describe, expect, it } from "vitest";
import { findProblems } from "../src/core/checks";
import { MAPS, MODES } from "../src/core/data/game";
import {
  addRounds,
  applyChange,
  COPYABLE_RULES,
  copyRules,
  duplicateRound,
  moveRound,
  planChange,
  planCopy,
  removeRound,
} from "../src/core/edit/rounds";
import { setRule, swapSides } from "../src/core/edit/rules";
import { fileOf, type ConfigFile } from "../src/core/files";
import { openDoc, readConfig, valueOf } from "../src/core/read";
import type { Doc, EditResult, SharedChoice } from "../src/core/types";
import { writeConfig } from "../src/core/write";
import { numbers } from "./support/numbers";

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
const idsOf = (doc: Doc) => doc.rounds.map(({ id }) => id);
const roundOf = (doc: Doc, number = 1) => readConfig(doc).rounds[number - 1]!;
const mapsOf = (doc: Doc) => readConfig(doc).rounds.map(({ values }) => valueOf(values.map_name));

function done(result: EditResult): Extract<EditResult, { kind: "done" }> {
  if (result.kind !== "done") throw new Error(`Not done: ${JSON.stringify(result)}`);
  return result;
}
const after = (result: EditResult) => done(result).doc;

const round = (...lines: string[]) =>
  ["!map_rotation start", ...lines, "!map_rotation end", ""].join("\n");
const short = (map: string, mode = "ArmyBattlefield") =>
  round(`map_name ${map}`, `game_mode ${mode}`, "round_time_minutes 25");

function withEndings(text: string, ...endings: string[]): string {
  let at = 0;
  return text.replace(/\n/g, () => endings[at++ % endings.length]!);
}

const NEW = writeConfig("Friday Lineup", {
  server: { server_name: "Friday Night Battle", map_voting_enabled: true },
  rounds: [
    {
      map_name: "SpanishFarm",
      game_mode: "ArmyConquest",
      limits: [{ point: "A", class: "Rifleman", count: 4, usedBy: "attackers", place: null }],
    },
    { map_name: "FortChristiana", game_mode: "ArmySiege", friendly_fire: true },
    { map_name: "RandomWaters", game_mode: "NavalBattlefield" },
    { map_name: "CastleArena", game_mode: "MeleeArena" },
  ],
}).files[0]!.text;

/** Written by hand: headings, comments of all kinds and no blank line in some places. */
const BY_HAND = `# Our server
server_name Friday Night Battle
#### first half ####

# the farm, everybody likes it
!map_rotation start
  map_name   SpanishFarm  
\tgame_mode ArmyConquest
conquest_max_tickets 900
round_time_minutes 25 # was 20
# only two of the ticket rules
conquest_tick_reward 4
!map_rotation end
!map_rotation start
map_name Highlands
game_mode ArmySiege
reinforcements_per_faction 200
round_time_minutes 30
!map_rotation end


#### second half ####

!map_rotation start
map_name Linburg
game_mode ArmyBattlefield
faction_attacking prussian
faction_defending RUSSIAN
wave_spawn_vehicle_time_seconds 40

sappers_attacking_starting_materials 70
something_new 12
!map_rotation end
# this one is close to the end
!map_rotation start
map_name Highlands
game_mode ArmySiege
!map_rotation end

# until next week
`;

const LAYOUTS: Readonly<Record<string, (text: string) => string>> = {
  "Unix line endings": (text) => text,
  "Windows line endings": (text) => withEndings(text, "\r\n"),
  "old Mac line endings": (text) => withEndings(text, "\r"),
  "mixed line endings": (text) => withEndings(text, "\r\n", "\n", "\n"),
  "no ending on the last line": (text) => text.replace(/\n+$/, ""),
  "a byte order mark": (text) => `\uFEFF${withEndings(text, "\r\n")}`,
};

const TEXTS = Object.entries({
  "a file of the builder": NEW,
  "a file written by hand": BY_HAND,
  "only rounds": short("Highlands") + short("SpanishFarm") + short("Linburg", "ArmySiege"),
});
const FILES = TEXTS.flatMap(([name, text]) =>
  Object.entries(LAYOUTS).map(([layout, write]) => [`${name}, ${layout}`, write(text)] as const),
);

describe("addRounds", () => {
  const farm = { map: "SpanishFarm", mode: "ArmyBattlefield" };

  it("adds a round behind the last one, written in full, and changes no byte above it", () => {
    for (const [name, text] of FILES) {
      const doc = open(text);
      const result = done(addRounds(doc, [farm]));
      const now = textOf(result.doc);
      const voting = /^map_voting_gameplay_modes .*$/m;
      expect(now.replace(voting, "").startsWith(text.replace(voting, "")), name).toBe(true);
      expect(idsOf(result.doc).slice(0, -1), name).toEqual(idsOf(doc));
      expect(result.touched, name).toEqual([idsOf(result.doc).at(-1)]);
      expect(result.label).toBe("add Spanish Farm");
      expect(mapsOf(result.doc).at(-1)).toBe("SpanishFarm");
    }
  });

  it("leaves one blank line above each new round and counts on from the last one", () => {
    const doc = open(short("Highlands"));
    const now = textOf(after(addRounds(doc, [farm, { map: "Linburg", mode: "ArmySiege" }])));
    const added = now.slice(short("Highlands").length);
    expect(added).toMatch(/^\n# Round 2: Spanish Farm, France attacks\n!map_rotation start\n/);
    expect(added).toMatch(/!map_rotation end\n\n# Round 3: Linburg, France attacks\n/);
    expect(added.endsWith("!map_rotation end\n")).toBe(true);
  });

  it.each([
    ["an empty file", "", ""],
    ["one without a last line ending", "server_name Friday", "server_name Friday\n\n"],
    ["one that ends with comments", "# old rounds\n# are gone\n", "# old rounds\n# are gone\n\n"],
    ["one that ends with a blank line", "server_name Friday\n\n", "server_name Friday\n\n"],
  ])("adds 1 and 12 rounds to %s", (_, text, start) => {
    for (const count of [1, 12]) {
      const result = done(
        addRounds(
          open(text),
          Array.from({ length: count }, () => farm),
        ),
      );
      const now = textOf(result.doc);
      expect(now.startsWith(`${start}# Round 1: Spanish Farm`)).toBe(true);
      expect(readConfig(result.doc).rounds).toHaveLength(count);
      expect(readConfig(result.doc).broken).toBeNull();
      expect(new Set(idsOf(result.doc)).size).toBe(count);
      expect(result.label).toBe(count === 1 ? "add Spanish Farm" : "add 12 maps");
      expect(now.endsWith("\n")).toBe(text === "" || text.endsWith("\n"));
    }
  });

  it("adds the mode to the list for the vote, if the list was complete", () => {
    const now = textOf(after(addRounds(open(NEW), [{ map: "Highlands", mode: "ArmyAssault" }])));
    expect(now).toMatch(/^map_voting_gameplay_modes .*MeleeArena ArmyAssault$/m);
    const chosen = NEW.replace(/^(map_voting_gameplay_modes) .*$/m, "$1 ArmySiege");
    const kept = textOf(
      after(addRounds(open(chosen), [{ map: "Highlands", mode: "ArmyAssault" }])),
    );
    expect(kept).toContain("map_voting_gameplay_modes ArmySiege\n");
  });

  it("does nothing without a map, and refuses a file whose rounds can't be told apart", () => {
    expect(addRounds(open(NEW), [])).toEqual({ kind: "same" });
    const broken = open("!map_rotation start\nmap_name Highlands\n");
    expect(addRounds(broken, [farm]).kind).toBe("refused");
    expect(moveRound(broken, idOf(broken), 1).kind).toBe("refused");
    expect(duplicateRound(broken, idOf(broken)).kind).toBe("refused");
    expect(removeRound(broken, idOf(broken)).kind).toBe("refused");
    expect(applyChange(broken, idOf(broken), { mode: "ArmySiege" }).kind).toBe("refused");
  });
});

describe("moveRound", () => {
  it("gives the same bytes after moving a round to any place and back", () => {
    for (const [name, text] of FILES) {
      const doc = open(text);
      for (const [index, id] of idsOf(doc).entries()) {
        for (let to = 1; to <= doc.rounds.length; to++) {
          const result = moveRound(doc, id, to);
          if (result.kind === "same") continue;
          const moved = after(result);
          expect(idsOf(moved)[to - 1], name).toBe(id);
          const back = after(moveRound(moved, id, index + 1));
          expect(textOf(back), `${name}: ${index + 1} to ${to}`).toBe(text);
          expect(back.rounds, name).toEqual(doc.rounds);
        }
      }
    }
  });

  it("takes its comments along and leaves headings and blank lines where they are", () => {
    const doc = open(BY_HAND);
    const result = done(moveRound(doc, idOf(doc), 3));
    expect(result.label).toBe("move Spanish Farm to position 3");
    expect(result.touched).toEqual([idOf(doc)]);
    const lines = textOf(result.doc).split("\n");
    expect(lines.filter((line) => /^#|map_name/.test(line))).toEqual([
      "# Our server",
      "#### first half ####",
      "map_name Highlands",
      "map_name Linburg",
      "#### second half ####",
      "# the farm, everybody likes it",
      "  map_name   SpanishFarm  ",
      "# only two of the ticket rules",
      "# this one is close to the end",
      "map_name Highlands",
      "# until next week",
    ]);
    expect(lines.toSorted()).toEqual(BY_HAND.split("\n").toSorted());
    expect(mapsOf(result.doc)).toEqual(["Highlands", "Linburg", "SpanishFarm", "Highlands"]);
  });

  it("numbers the comments of the builder again and never those of a person", () => {
    const doc = open(NEW.replace("# Round 2: Fort Christina", "# Round 2: the big one"));
    const now = textOf(after(moveRound(doc, idOf(doc, 4), 1)));
    expect(now.match(/^# Round .*$/gm)).toEqual([
      "# Round 1: Castle Arena, France attacks",
      "# Round 2: Spanish Farm, France attacks",
      expect.stringMatching(/^# Round 2: the big one/),
      expect.stringMatching(/^# Round 4: /),
    ]);
  });

  it("goes to the first or last place when there is none with that number", () => {
    const doc = open(NEW);
    expect(mapsOf(after(moveRound(doc, idOf(doc), 99))).at(-1)).toBe("SpanishFarm");
    expect(mapsOf(after(moveRound(doc, idOf(doc, 3), -5)))[0]).toBe("RandomWaters");
    expect(moveRound(doc, idOf(doc, 2), 2)).toEqual({ kind: "same" });
  });
});

describe("a round that somebody switched off", () => {
  const off = "#!map_rotation start\n#map_name Linburg\n#!map_rotation end\n";
  const doc = open(`${short("Highlands")}\n${off}${short("Canyon")}\n${short("Glacier")}`);

  it("stays when the round below it is removed", () => {
    expect(textOf(after(removeRound(doc, idOf(doc, 2))))).toBe(
      `${short("Highlands")}\n${off}\n${short("Glacier")}`,
    );
  });

  it("stays when the round below it is moved", () => {
    expect(textOf(after(moveRound(doc, idOf(doc, 2), 3)))).toBe(
      `${short("Highlands")}\n${off}${short("Glacier")}\n${short("Canyon")}`,
    );
  });
});

describe("duplicateRound and removeRound", () => {
  it("gives the same bytes after duplicating a round and removing the copy", () => {
    for (const [name, text] of FILES) {
      const doc = open(text);
      for (const [index, id] of idsOf(doc).entries()) {
        const result = done(duplicateRound(doc, id));
        const copy = result.doc.rounds[index + 1]!;
        expect(result.touched, name).toEqual([copy.id]);
        expect(copy.copyOf, name).toBe(id);
        expect(idsOf(result.doc).toSpliced(index + 1, 1), name).toEqual(idsOf(doc));
        const back = after(removeRound(result.doc, copy.id));
        expect(textOf(back), `${name}: ${index + 1}`).toBe(text);
        expect(back.rounds, name).toEqual(doc.rounds);
      }
    }
  });

  it("copies the lines between the markers and only adds a comment where the builder did", () => {
    const own = open(NEW);
    const result = done(duplicateRound(own, idOf(own, 2)));
    expect(result.label).toMatch(/^duplicate Fort /);
    const [, second, third] = textOf(result.doc)
      .split(/(?=^# Round )/m)
      .slice(1);
    expect(third).toBe(second!.replace("# Round 2", "# Round 3"));

    const byHand = open(BY_HAND);
    const now = textOf(after(duplicateRound(byHand, idOf(byHand, 1))));
    expect(now.split("everybody likes it")).toHaveLength(2);
    expect(now.split("map_name   SpanishFarm  \n")).toHaveLength(3);
  });

  it("doesn't copy the text at the end of the file into the gap between two rounds", () => {
    const doc = open(`${short("Highlands")}# until next week\n`);
    const now = textOf(after(duplicateRound(doc, idOf(doc))));
    expect(now).toBe(`${short("Highlands")}\n${short("Highlands")}# until next week\n`);
  });

  it("leaves the byte order mark at the start of the file", () => {
    const text = `\uFEFF\n${short("Highlands")}`;
    const doc = open(text);
    const copied = after(duplicateRound(doc, idOf(doc)));
    expect(textOf(copied)).toBe(`${text}\n${short("Highlands")}`);
    expect(textOf(after(removeRound(copied, idOf(copied, 2))))).toBe(text);
  });

  it("removes a round with its comments and one side of the blank lines around it", () => {
    const doc = open(BY_HAND);
    const result = done(removeRound(doc, idOf(doc, 4)));
    expect(result.label).toBe("remove Highlands, round 4");
    expect(result.touched).toEqual([]);
    expect(textOf(result.doc)).toBe(
      BY_HAND.replace(/# this one is close[^]*?!map_rotation end\n/, ""),
    );
    expect(idsOf(result.doc)).toEqual(idsOf(doc).slice(0, 3));

    const own = open(NEW);
    const now = textOf(after(removeRound(own, idOf(own, 2))));
    expect(now).not.toContain("\n\n\n");
    expect(now.match(/^# Round \d/gm)).toEqual(["# Round 1", "# Round 2", "# Round 3"]);
    expect(now).toMatch(/^map_voting_gameplay_modes ArmyConquest NavalBattlefield MeleeArena$/m);
  });

  it("keeps a heading away from the next round, so that it doesn't become its comment", () => {
    const text = `# Friday\n\n${short("Highlands")}${short("SpanishFarm")}`;
    const doc = open(text);
    expect(textOf(after(removeRound(doc, idOf(doc))))).toBe(`# Friday\n\n${short("SpanishFarm")}`);
  });

  it("can remove the last round of a config", () => {
    const text = `server_name Friday\n\n${short("Highlands")}`;
    const doc = open(text);
    const empty = after(removeRound(doc, idOf(doc)));
    expect(textOf(empty)).toBe("server_name Friday\n");
    expect(empty.rounds).toEqual([]);
    const only = open(short("Highlands"));
    expect(textOf(after(removeRound(only, idOf(only))))).toBe("");
    const nameless = open(round("game_mode ArmySiege"));
    expect(done(removeRound(nameless, idOf(nameless))).label).toBe("remove round 1");
  });
});

/** A round of a person, with rules for tickets in places where the builder wouldn't put them. */
const CONQUEST = [
  "# the farm",
  "!map_rotation start",
  "conquest_max_tickets   900  ",
  "map_name spanishfarm",
  "\tgame_mode armyconquest",
  "round_time_minutes 25",
  "# tickets",
  "CONQUEST_TICK_REWARD 4\t",
  "",
  "faction_attacking prussian",
  "faction_defending FRENCH",
  "sappers_attacking_starting_materials 70",
  "something_new 12",
  "wave_spawn_vehicle_time_seconds 40",
  "wave_spawn_time_seconds 15",
  "!map_rotation end",
  "",
].join("\n");

describe("applyChange", () => {
  it("changes only the map when its mode is played there as well", () => {
    const doc = open(BY_HAND);
    const result = done(applyChange(doc, idOf(doc, 2), { map: "FortPierre" }));
    expect(result.label).toBe("change Highlands to Fort Pierre");
    expect(result.touched).toEqual([idOf(doc, 2)]);
    expect(textOf(result.doc)).toBe(BY_HAND.replace("map_name Highlands", "map_name FortPierre"));
    expect(idsOf(result.doc)).toEqual(idsOf(doc));
  });

  it("changes only the mode when both modes use the same rules", () => {
    const doc = open(BY_HAND);
    const result = done(applyChange(doc, idOf(doc, 2), { mode: "ArmyAssault" }));
    expect(result.label).toBe("set mode to Army Assault in round 2");
    expect(textOf(result.doc)).toBe(BY_HAND.replace("ArmySiege", "ArmyAssault"));
  });

  it("takes the first mode of a map that doesn't have the old one", () => {
    const doc = open(short("Highlands", "ArmySiege"));
    const now = textOf(after(applyChange(doc, idOf(doc), { map: "Linburg" })));
    expect(now).toBe(short("Linburg", "ArmyBattlefield"));
    const chosen = after(applyChange(doc, idOf(doc), { map: "Linburg", mode: "ArmyDeathmatch" }));
    expect(textOf(chosen)).toBe(short("Linburg", "ArmyDeathmatch"));
    // Files have pairs that no list names, and somebody may want one of them back.
    expect(textOf(after(applyChange(chosen, idOf(doc), { mode: "ArmySiege" })))).toBe(
      short("Linburg", "ArmySiege"),
    );
  });

  it("takes out what the new mode doesn't use and nothing else", () => {
    const doc = open(CONQUEST);
    const now = textOf(after(applyChange(doc, idOf(doc), { mode: "ArmySiege" })));
    expect(now).toBe(
      CONQUEST.replace(/^conquest_.*\n/gim, "").replace("armyconquest", "armysiege"),
    );
  });

  it("leaves a line alone that nobody can be sure about", () => {
    const text = CONQUEST.replace("900  ", "900 # was 1200");
    const doc = open(text);
    const siege = after(applyChange(doc, idOf(doc), { mode: "ArmySiege" }));
    expect(textOf(siege)).toContain("conquest_max_tickets   900 # was 1200\n");
    expect(textOf(siege)).not.toContain("CONQUEST_TICK_REWARD");
    expect(textOf(after(applyChange(siege, idOf(doc), { mode: "ArmyConquest" })))).toBe(text);
  });

  it("adds the rules that the new mode needs, with the usual numbers", () => {
    const text = short("SpanishFarm");
    const doc = open(text);
    const now = textOf(after(applyChange(doc, idOf(doc), { mode: "ArmyConquest" })));
    const added = now.split("\n").filter((line) => !text.includes(line));
    expect(added).toEqual([
      "game_mode ArmyConquest",
      "conquest_tick_reward 3",
      "conquest_max_tickets 7500",
      "conquest_ticker_time_seconds 1",
      "conquest_tickets_per_capture 100",
      "conquest_territory_lock_time_seconds 0",
    ]);
    const arena = textOf(
      after(applyChange(doc, idOf(doc), { map: "FortArena", mode: "MeleeArena" })),
    );
    expect(arena).toBe(
      text
        .replace("SpanishFarm", "FortArena")
        .replace("ArmyBattlefield", "MeleeArena")
        .replace(/25\n/, "25\namount_of_rounds 5\nround_spawn_close_timer_seconds 30\n"),
    );
  });

  it("doesn't add a rule that the round already has a part of", () => {
    const text = round("map_name SpanishFarm", "game_mode ArmySiege", "conquest_max_tickets 900");
    const doc = open(text);
    const now = textOf(after(applyChange(doc, idOf(doc), { mode: "ArmyConquest" })));
    expect(now).toBe(text.replace("ArmySiege", "ArmyConquest"));
  });

  it("keeps a round with only a map, a mode and a time that short", () => {
    const text = short("Highlands", "ArmySiege");
    const doc = open(text);
    for (const mode of ["ArmyBattlefield", "ArmyAssault", "ArmyDeathmatch"]) {
      const now = textOf(after(applyChange(doc, idOf(doc), { mode })));
      expect(now).toBe(text.replace("ArmySiege", mode));
    }
  });

  it("gives a side without ships another one at sea and brings it back on land", () => {
    const doc = open(CONQUEST);
    const sea = after(applyChange(doc, idOf(doc), { map: "RandomWaters" }));
    const now = textOf(sea);
    expect(now).toContain("game_mode navalbattlefield\n");
    expect(now).toContain("faction_attacking british\nfaction_defending FRENCH\n");
    expect(now).toContain("ships_preset 37\nships_spawn ");
    expect(now).not.toMatch(/sappers_|wave_spawn_vehicle/);
    const land = after(applyChange(sea, idOf(doc), { map: "SpanishFarm", mode: "ArmyConquest" }));
    expect(textOf(land)).toBe(CONQUEST);
  });

  it("keeps a side that somebody chose at sea", () => {
    const text = CONQUEST.replace("FRENCH", "russian");
    const doc = open(text);
    const sea = after(applyChange(doc, idOf(doc), { map: "RandomWaters" }));
    expect(textOf(sea)).toContain("faction_attacking french\nfaction_defending british\n");
    const chosen = after(setRule(sea, idOf(doc), "faction_attacking", "British"));
    const land = after(applyChange(chosen, idOf(doc), { mode: "ArmyConquest" }));
    expect(textOf(land)).toContain("faction_attacking british\nfaction_defending french\n");
  });

  it("keeps sides that somebody chose back on land, also when they had been the ones at sea", () => {
    const doc = open(CONQUEST.replace("FRENCH", "russian").replace("ArmyConquest", "ArmySiege"));
    const mode = (doc: Doc, mode: string) => after(applyChange(doc, idOf(doc), { mode }));
    const swap = (doc: Doc) => after(swapSides(doc, idOf(doc)));
    const atSea = "faction_attacking french\nfaction_defending british\n";
    const sea = mode(doc, "NavalBattlefield");
    expect(textOf(sea)).toContain(atSea);
    const land = swap(mode(swap(sea), "ArmyBattlefield"));
    expect(textOf(land)).toContain(atSea);
    expect(textOf(mode(land, "ArmyConquest"))).toContain(atSea);
    expect(textOf(mode(mode(land, "NavalBattlefield"), "ArmySiege"))).toContain(atSea);
    const typed = after(setRule(sea, idOf(doc), "game_mode", "ArmyBattlefield"));
    expect(textOf(mode(typed, "ArmyConquest"))).toContain(atSea);
  });

  it("writes the comment of the builder and the list for the vote again", () => {
    const doc = open(NEW);
    const now = textOf(
      after(applyChange(doc, idOf(doc, 2), { map: "Linburg", mode: "ArmyAssault" })),
    );
    expect(now).toContain("\n# Round 2: Linburg, France attacks\n");
    expect(now).toMatch(
      /^map_voting_gameplay_modes ArmyConquest ArmyAssault NavalBattlefield MeleeArena$/m,
    );
    const back = after(
      applyChange(after(applyChange(doc, idOf(doc, 2), { mode: "ArmyAssault" })), idOf(doc, 2), {
        mode: "ArmySiege",
      }),
    );
    expect(textOf(back)).toBe(NEW);
  });

  it("writes the mode that somebody asks for, whatever the official lists say", () => {
    const doc = open(short("Linburg"));
    const to = { map: "SpanishFarm", mode: "Invasion" };
    expect(planChange(doc, idOf(doc), to).mode).toBe("Invasion");
    expect(textOf(after(applyChange(doc, idOf(doc), to)))).toBe(short("SpanishFarm", "Invasion"));
  });

  it("changes nothing for the map and the mode that a round has", () => {
    const doc = open(CONQUEST);
    expect(applyChange(doc, idOf(doc), {})).toEqual({ kind: "same" });
    const to = { map: "SpanishFarm", mode: "ArmyConquest" };
    expect(applyChange(doc, idOf(doc), to)).toEqual({ kind: "same" });
  });

  it("refuses a mode that the round has twice and one that may be in a missing file", () => {
    const twice = open(round("map_name Linburg", "game_mode ArmySiege", "game_mode ArmyAssault"));
    expect(applyChange(twice, idOf(twice), { mode: "ArmyDeathmatch" })).toMatchObject({
      kind: "refused",
      why: expect.stringContaining("sets it twice"),
    });
    const missing = open(round("map_name Linburg", `import ${RULES}`));
    expect(applyChange(missing, idOf(missing), { mode: "ArmySiege" })).toMatchObject({
      kind: "refused",
      why: expect.stringContaining(RULES),
    });
  });

  it("writes a map or a mode that the round didn't have", () => {
    const doc = open(round("round_time_minutes 25"));
    const result = done(applyChange(doc, idOf(doc), { map: "Highlands", mode: "ArmySiege" }));
    expect(result.label).toBe("change round 1 to Highlands");
    expect(textOf(result.doc)).toBe(
      round("map_name Highlands", "game_mode ArmySiege", "round_time_minutes 25"),
    );
  });
});

describe("going back to the old map or mode", () => {
  const to = (doc: Doc, id: string, goal: { map?: string; mode?: string }) => {
    const result = applyChange(doc, id, goal);
    return result.kind === "same" ? doc : after(result);
  };
  /** One after the other, because a new map only takes a mode that is listed for it. */
  const back = (doc: Doc, id: string, { map, mode }: { map: string; mode: string }) =>
    to(to(doc, id, { map }), id, { mode });

  it("gives the same bytes, whatever the other mode is", () => {
    for (const [name, text] of [...FILES, ["a round of a person", CONQUEST] as const]) {
      const doc = open(text);
      for (const { id, values } of readConfig(doc).rounds) {
        const old = { map: valueOf(values.map_name)!, mode: valueOf(values.game_mode)! };
        for (const mode of [...MODES.map(({ id }) => id), "SomethingNew"]) {
          const there = to(doc, id, { mode });
          expect(textOf(back(there, id, old)), `${name}: ${old.mode} to ${mode}`).toBe(text);
        }
        for (const map of ["RandomWaters", "FortArena", "Countryside", "NewIsland"]) {
          const there = to(doc, id, { map });
          expect(textOf(back(there, id, old)), `${name}: ${old.map} to ${map}`).toBe(text);
        }
      }
    }
  });

  it("gives the same bytes after a long way through other maps and modes", () => {
    const random = numbers(7);
    for (const [name, text] of [...FILES, ["a round of a person", CONQUEST] as const]) {
      const doc = open(text);
      const olds = readConfig(doc).rounds.map(({ id, values }) => ({
        id,
        map: valueOf(values.map_name)!,
        mode: valueOf(values.game_mode)!,
      }));
      let now = doc;
      for (let step = 0; step < 25; step++) {
        const { id } = olds[random(olds.length)]!;
        const map = MAPS[random(MAPS.length)]!;
        const mode = MODES[random(MODES.length)]!.id;
        now = to(now, id, [{ mode }, { map: map.id }, { map: map.id, mode }][random(3)]!);
      }
      for (const { id, map, mode } of olds) now = back(now, id, { map, mode });
      expect(textOf(now), name).toBe(text);
    }
  });

  it("brings the mode back with the map, also one that isn't on the map's official list", () => {
    for (const [map, mode, ...others] of [
      ["SpanishFarm", "Invasion", "Linburg", "Glacier"],
      ["MartelloTower", "ArmyBattlefield", "Sharpton"],
      ["SpanishFarm", "ArmyBattlefield", "BalamorBay", "FortAlFarid", "Countryside"],
      ["Linburg", "NavalBattlefield", "Caribbean", "SouthSeaCastle"],
    ] as const) {
      const text = short(map, mode);
      const doc = open(text);
      const there = others.reduce<Doc>((doc, map) => to(doc, idOf(doc), { map }), doc);
      expect(textOf(there)).not.toBe(text);
      expect(textOf(to(there, idOf(doc), { map })), `${map}, ${mode}`).toBe(text);
    }
  });

  it("keeps a mode that somebody has chosen since", () => {
    const doc = open(short("SpanishFarm", "ArmyConquest"));
    const chosen = to(doc, idOf(doc), { map: "Linburg", mode: "ArmyDeathmatch" });
    const now = to(chosen, idOf(doc), { map: "SpanishFarm" });
    expect(valueOf(roundOf(now).values.game_mode)).toBe("ArmyDeathmatch");
  });

  it("brings a side without ships back when the round had it at sea", () => {
    const text = round(
      "map_name MartelloTower",
      "game_mode NavalBattlefield",
      "faction_attacking British",
      "faction_defending Central",
      "ships_preset 37",
      "ships_spawn Gunboat 1 British 0",
    );
    const doc = open(text);
    for (const mode of ["CoastalSiege", "ArmyBattlefield"]) {
      const there = to(doc, idOf(doc), { mode });
      expect(textOf(there)).not.toBe(text);
      expect(textOf(to(there, idOf(doc), { mode: "NavalBattlefield" })), mode).toBe(text);
    }
    const elsewhere = to(doc, idOf(doc), { map: "Caribbean" });
    expect(textOf(elsewhere)).toBe(text.replace("MartelloTower", "Caribbean"));
  });

  it("keeps the edits that were made in the meantime", () => {
    const edit = (doc: Doc) =>
      after(
        setRule(
          after(setRule(doc, idOf(doc), "wave_spawn_time_seconds", 20)),
          idOf(doc),
          "round_time_minutes",
          30,
        ),
      );
    const doc = open(CONQUEST);
    const there = after(applyChange(doc, idOf(doc), { mode: "NavalAssault" }));
    const now = after(applyChange(edit(there), idOf(doc), { mode: "ArmyConquest" }));
    expect(textOf(now)).toBe(textOf(edit(doc)));
  });

  it("doesn't write a rule again that somebody has typed in the meantime", () => {
    const doc = open(CONQUEST);
    const siege = after(applyChange(doc, idOf(doc), { mode: "ArmySiege" }));
    const typed = after(setRule(siege, idOf(doc), "conquest_max_tickets", 500));
    const now = textOf(after(applyChange(typed, idOf(doc), { mode: "ArmyConquest" })));
    expect(now.match(/conquest_max_tickets +\d+/g)).toEqual(["conquest_max_tickets 500"]);
    expect(now).toContain("CONQUEST_TICK_REWARD 4\t\n");
  });

  it("works after the round was moved, and for a copy of it as well", () => {
    const text = `${CONQUEST}\n${short("Highlands", "ArmySiege")}\n${short("Linburg")}`;
    const doc = open(text);
    const id = idOf(doc);
    const siege = after(applyChange(doc, id, { mode: "ArmySiege" }));
    const moved = after(moveRound(siege, id, 3));
    const old = after(applyChange(moved, id, { mode: "ArmyConquest" }));
    expect(textOf(after(moveRound(old, id, 1)))).toBe(text);

    const copied = after(duplicateRound(siege, id));
    const copy = copied.rounds[1]!.id;
    const now = after(applyChange(copied, copy, { mode: "ArmyConquest" }));
    const own = readConfig(now).rounds[1]!.lines.map(({ content }) => content.text);
    expect(own).toEqual(readConfig(doc).rounds[0]!.lines.map(({ content }) => content.text));
    // The round itself still has its rules waiting.
    expect(
      textOf(after(removeRound(after(applyChange(now, id, { mode: "ArmyConquest" })), copy))),
    ).toBe(text);
  });

  it("can't bring rules back after the file was opened again, and says so", () => {
    const doc = open(CONQUEST);
    const siege = after(applyChange(doc, idOf(doc), { mode: "ArmySiege" }));
    const again = openDoc(siege.files);
    expect(planChange(again, idOf(again), { mode: "ArmyConquest" }).notes).toEqual([
      "Ticket rules start with the usual numbers. Check them in the round.",
    ]);
    const now = textOf(after(applyChange(again, idOf(again), { mode: "ArmyConquest" })));
    expect(now).toContain("conquest_max_tickets 7500\n");
    expect(planChange(siege, idOf(siege), { mode: "ArmyConquest" }).notes).toEqual([]);
  });
});

describe("another map or mode with a shared file", () => {
  const main = [
    round("map_name SpanishFarm", "game_mode ArmyConquest", `import ${RULES}`),
    round("map_name Linburg", `import ${RULES}`, "conquest_max_tickets 900"),
    short("Highlands"),
  ].join("\n");

  it("leaves rules in the shared file where they are, there and back", () => {
    const rules = "conquest_max_tickets 700\nfriendly_fire true\n";
    const doc = open(main.replace("conquest_max_tickets 900\n", ""), { [RULES]: rules });
    const plan = planChange(doc, idOf(doc), { mode: "ArmySiege" });
    expect(plan.aside).toEqual(["Ticket rules"]);
    const siege = after(applyChange(doc, idOf(doc), { mode: "ArmySiege" }));
    expect(textOf(siege, RULES)).toBe(rules);
    expect(textOf(siege)).toBe(textOf(doc).replace("ArmyConquest", "ArmySiege"));
    const back = after(applyChange(siege, idOf(doc), { mode: "ArmyConquest" }));
    expect(back.files).toEqual(doc.files);
  });

  it("asks when the mode itself is in a shared file, and does what the person chose", () => {
    const rules = "# for all\r\ngame_mode ArmyConquest\r\n";
    const doc = open(main.replace("game_mode ArmyConquest\n", ""), { [RULES]: rules });
    const change = (doc: Doc, mode: string, shared?: SharedChoice) =>
      applyChange(doc, idOf(doc, 2), { mode }, shared);
    expect(change(doc, "ArmySiege")).toEqual({ kind: "ask", files: [RULES], rounds: [1, 2] });

    const all = done(change(doc, "ArmySiege", "everywhere"));
    expect(all.label).toBe("set mode to Army Siege in 2 rounds");
    expect(all.touched).toEqual(idsOf(doc).slice(0, 2));
    expect(textOf(all.doc, RULES)).toBe(rules.replace("ArmyConquest", "ArmySiege"));
    expect(textOf(all.doc)).toBe(textOf(doc).replace("conquest_max_tickets 900\n", ""));
    const back = after(change(all.doc, "ArmyConquest", "everywhere"));
    expect(back.files).toEqual(doc.files);

    const here = done(change(doc, "ArmySiege", "here"));
    expect(here.label).toBe("set mode to Army Siege in round 2 only");
    expect(here.touched).toEqual([idOf(doc, 2)]);
    expect(textOf(here.doc, RULES)).toBe(rules);
    expect(textOf(here.doc)).toBe(
      textOf(doc).replace(
        `map_name Linburg\nimport ${RULES}\nconquest_max_tickets 900\n`,
        "map_name Linburg\n# for all\ngame_mode ArmySiege\n",
      ),
    );
    const own = after(change(here.doc, "ArmyConquest"));
    expect(textOf(own)).toContain("game_mode ArmyConquest\nconquest_max_tickets 900\n");
  });

  it("asks about one shared file, and leaves another one alone that a round of it reads", () => {
    const [MODE, SIDES] = ["shared/mode.txt", "shared/sides.txt"];
    const sides = "faction_attacking Prussian\nfaction_defending Russian\n";
    const doc = open(
      [
        round("map_name SpanishFarm", `import ${MODE}`, "faction_attacking Prussian"),
        round("map_name Linburg", `import ${MODE}`, `import ${SIDES}`),
        round("map_name Highlands", "game_mode ArmySiege", `import ${SIDES}`),
      ].join("\n"),
      { [MODE]: "game_mode ArmyBattlefield\n", [SIDES]: sides },
    );
    const change = (shared?: SharedChoice) =>
      applyChange(doc, idOf(doc), { map: "Caribbean", mode: "NavalBattlefield" }, shared);
    expect(change()).toEqual({ kind: "ask", files: [MODE], rounds: [1, 2] });

    const next = after(change("everywhere"));
    expect(textOf(next, MODE)).toBe("game_mode NavalBattlefield\n");
    expect(textOf(next, SIDES)).toBe(sides);
    expect(valueOf(roundOf(next).values.faction_attacking)).toBe("French");
    const linesIn = (doc: Doc) => roundOf(doc, 3).lines.map(({ content }) => content.text);
    expect(linesIn(next)).toEqual(linesIn(doc));
    // Nobody was asked about the other file, so what doesn't fit now is only told.
    const blocks = findProblems(readConfig(next)).filter(({ level }) => level === "block");
    expect(blocks.map(({ title }) => title)).toEqual([
      "Round 2, Linburg: Prussia has no ships",
      "Round 2, Linburg: Russia has no ships",
    ]);
  });
});

describe("planChange", () => {
  it("says what changes, what stays and what is set aside", () => {
    const doc = open(NEW);
    expect(planChange(doc, idOf(doc), { map: "FortPierre", mode: "ArmySiege" })).toEqual({
      changes: [
        ["Map", "Spanish Farm", "Fort Pierre"],
        ["Mode", "Army Conquest", "Army Siege"],
      ],
      keeps: [
        "20 minutes",
        "France attacks, Britain defends",
        "Friendly fire off",
        "Respawn every 10 seconds",
        "Runs with any number of players",
        "1 class limit",
      ],
      aside: ["Ticket rules"],
      comesBack: "They come back if you change back while this config is open.",
      notes: [
        "Spawn letters differ from map to map. Check your class limits against the spawn menu in the game.",
      ],
      mode: "ArmySiege",
    });
  });

  it("names the rules that are added and the sides that change at sea", () => {
    const doc = open(CONQUEST);
    const plan = planChange(doc, idOf(doc), { map: "RandomWaters" });
    expect(plan.changes).toEqual([
      ["Map", "Spanish Farm", "Open Waters"],
      ["Mode", "Army Conquest", "Naval Battlefield"],
      ["Attackers", "Prussia", "Britain"],
      ["Ships", "not used", "added"],
    ]);
    expect(plan.aside).toEqual(["Ticket rules", "Cavalry respawn", "Sapper supplies"]);
    expect(plan.keeps).toEqual(["25 minutes", "Respawn every 15 seconds"]);
    const cavalry = open(
      round("map_name Linburg", "game_mode ArmySiege", "wave_spawn_vehicle_time_seconds 9"),
    );
    expect(planChange(cavalry, idOf(cavalry), { mode: "NavalAssault" }).comesBack).toBe(
      "It comes back if you change back while this config is open.",
    );
  });

  it("says that placed objects were meant for the old map", () => {
    const objects = (count: number) =>
      open(
        round(
          "map_name SpanishFarm",
          "game_mode ArmyAssault",
          ...Array<string>(count).fill("objects_override 1 2 3"),
        ),
      );
    const notes = (doc: Doc, to: { map?: string; mode?: string }) =>
      planChange(doc, idOf(doc), to).notes;
    expect(notes(objects(120), { map: "Linburg" })).toEqual([
      "120 placed objects stay. They were placed for Spanish Farm, so check them in the game.",
    ]);
    expect(notes(objects(1), { map: "Linburg" })).toEqual([
      "1 placed object stays. It was placed for Spanish Farm, so check it in the game.",
    ]);
    expect(notes(objects(3), { mode: "ArmyDeathmatch" })).toEqual([]);
  });

  it("works for a map and a mode that nobody knows", () => {
    const doc = open(round("map_name NewIsland", "game_mode NewMode", "conquest_max_tickets 5"));
    const to = { map: "OtherIsland" };
    expect(planChange(doc, idOf(doc), to)).toMatchObject({
      changes: [["Map", "NewIsland", "OtherIsland"]],
      aside: [],
      mode: "NewMode",
    });
    expect(textOf(after(applyChange(doc, idOf(doc), to)))).toBe(
      textOf(doc).replace("NewIsland", "OtherIsland"),
    );
    const known = after(applyChange(doc, idOf(doc), { map: "Linburg" }));
    expect(textOf(known)).toContain("map_name Linburg\ngame_mode NewMode\n");
  });
});

describe("copyRules", () => {
  const ALL = COPYABLE_RULES.map(({ id }) => id);
  const FULL = round(
    "map_name SpanishFarm",
    "game_mode ArmyConquest",
    "round_time_minutes 25",
    "faction_attacking British",
    "faction_defending French",
    "friendly_fire true",
    "damage_split 50",
    "wave_spawn_time_seconds 15",
    "wave_spawn_vehicle_time_seconds 30",
    "conquest_max_tickets 900",
    "population_low_playable true",
    "population_high_playable false",
    "# Spawn A: attackers",
    "spawn_override A Rifleman 4",
    "spawn_override A Surgeon 2",
  );

  it("changes only the chosen rules, and only in the chosen rounds", () => {
    const text = `${FULL}\n${short("Linburg")}\n# mine\n${short("Highlands")}`;
    const doc = open(text);
    const result = done(copyRules(doc, idOf(doc), ["time", "respawn"], [idOf(doc, 3)]));
    expect(result.label).toBe("copy 2 rules to 1 round");
    expect(result.touched).toEqual([idOf(doc, 3)]);
    expect(idsOf(result.doc)).toEqual(idsOf(doc));
    expect(textOf(result.doc)).toBe(
      `${text.slice(0, text.indexOf("# mine"))}# mine\n${round(
        "map_name Highlands",
        "game_mode ArmyBattlefield",
        "round_time_minutes 25",
        "wave_spawn_time_seconds 15",
        "wave_spawn_vehicle_time_seconds 30",
      )}`,
    );
  });

  it("only counts the rules that were copied", () => {
    const own = ["map_name Linburg", "round_time_minutes 20", "friendly_fire true"];
    const twice = ["map_name Canyon", "friendly_fire true", "friendly_fire false"];
    const doc = open(round(...own) + round(...twice));
    const result = copyRules(doc, idOf(doc), ["time", "friendly-fire"], [idOf(doc, 2)]);
    expect(done(result).label).toBe("copy 1 rule to 1 round");
  });

  it("copies class limits to a long rotation without reading it again for each round", () => {
    const limits = (count: number) =>
      Array.from({ length: 12 }, (_, at) => `spawn_override ${"ABCD"[at % 4]} Class${at} ${count}`);
    const rounds = Array.from({ length: 200 }, (_, at) =>
      round("map_name Linburg", ...limits(at === 0 ? 5 : 4)),
    );
    const doc = open(rounds.join("\n"));
    readConfig(doc);
    const started = performance.now();
    const result = done(copyRules(doc, idOf(doc), ["limits"], idsOf(doc)));
    expect(performance.now() - started).toBeLessThan(600);
    expect(textOf(result.doc)).toBe(textOf(doc).replaceAll(/ 4$/gm, " 5"));
  });

  it("makes all rules of a round that has the same mode the same", () => {
    const doc = open(`${FULL}\n${short("Linburg", "ArmyConquest")}`);
    const result = done(copyRules(doc, idOf(doc), ALL, [idOf(doc, 2)]));
    expect(result.label).toBe("copy 7 rules to 1 round");
    const sorted = (number: number) =>
      roundOf(result.doc, number)
        .lines.map(({ content }) => content.text)
        .filter((line) => !line.startsWith("map_name"))
        .toSorted();
    expect(sorted(2)).toEqual(sorted(1));
    expect(copyRules(result.doc, idOf(doc), ALL, [idOf(doc, 2)])).toEqual({ kind: "same" });
  });

  it("writes a value in the manner of the line that is there", () => {
    const own = round(
      "map_name Linburg",
      "\tgame_mode ArmySiege",
      "  FRIENDLY_FIRE   FALSE\t",
      "faction_attacking french",
      "faction_defending BRITISH",
    );
    const doc = open(FULL + own);
    const rules = ["friendly-fire", "sides"];
    const now = textOf(after(copyRules(doc, idOf(doc), rules, [idOf(doc, 2)])));
    expect(now).toContain("  FRIENDLY_FIRE   TRUE\t\n");
    expect(now).toContain("faction_attacking british\nfaction_defending FRENCH\n");
  });

  it("copies class limits onto the lines that the round has for the same class and place", () => {
    const own = round(
      "map_name Linburg",
      "game_mode ArmySiege",
      "# Spawn A: attackers",
      "  spawn_override A Surgeon 7  ",
      "spawn_override B Rifleman 1",
    );
    const doc = open(FULL + own);
    const now = textOf(after(copyRules(doc, idOf(doc), ["limits"], [idOf(doc, 2)])));
    expect(now.slice(FULL.length)).toBe(
      round(
        "map_name Linburg",
        "game_mode ArmySiege",
        "# Spawn A: attackers",
        "  spawn_override A Surgeon 2  ",
        "  spawn_override A Rifleman 4",
      ),
    );
  });

  it("doesn't touch the comment about a spawn point in a shared file", () => {
    const own = round(
      "map_name Linburg",
      "game_mode ArmySiege",
      "# Spawn A: defenders",
      "spawn_override A Surgeon 2",
      `import ${RULES}`,
    );
    const rules = "friendly_fire false\n# Spawn A: defenders\n";
    const doc = open(FULL + own, { [RULES]: rules });
    const result = done(copyRules(doc, idOf(doc), ["limits"], [idOf(doc, 2)]));
    expect(textOf(result.doc)).toContain("# Spawn A: attackers\nspawn_override A Surgeon 2\n");
    expect(textOf(result.doc, RULES)).toBe(rules);
  });

  it("leaves rules from a shared file alone and says so", () => {
    const rules = "friendly_fire false\ndamage_split 20\n";
    const own = round("map_name Linburg", "game_mode ArmySiege", `import ${RULES}`);
    const doc = open(FULL + own, { [RULES]: rules });
    expect(copyRules(doc, idOf(doc), ["friendly-fire"], [idOf(doc, 2)])).toEqual({ kind: "same" });
    const [plan] = planCopy(doc, idOf(doc), ["friendly-fire", "time"], [idOf(doc, 2)]);
    expect(plan).toEqual({
      round: idOf(doc, 2),
      changes: [["Round time", "not set", "25 minutes"]],
      leftAlone: [
        {
          label: "Friendly fire and Damage sent back",
          why: "left alone, because they come from a shared file",
        },
      ],
    });
  });

  it("copies rules that the source has from a shared file", () => {
    const text = round("map_name Linburg", "game_mode ArmySiege", `import ${RULES}`);
    const doc = open(text + short("Highlands"), { [RULES]: "friendly_fire true\n" });
    const result = done(copyRules(doc, idOf(doc), ["friendly-fire"], [idOf(doc, 2)]));
    expect(textOf(result.doc)).toMatch(/round_time_minutes 25\nfriendly_fire true\n/);
    expect(textOf(result.doc, RULES)).toBe("friendly_fire true\n");
  });

  it.each<[string, string[], string, string[], string, string]>([
    [
      "is set twice",
      ["round_time_minutes 5", "round_time_minutes 9"],
      "ArmySiege",
      ["time"],
      "Round time",
      "left alone, because the file sets it twice",
    ],
    [
      "is unclear",
      ["round_time_minutes soon"],
      "ArmySiege",
      ["time"],
      "Round time",
      "left alone, because nobody can tell what the file says there",
    ],
    [
      "may be in a missing file",
      [`import ${RULES}`],
      "ArmySiege",
      ["time"],
      "Round time",
      "left alone, because a shared file that may set it is missing",
    ],
    ["isn't used in the mode", [], "ArmySiege", ["tickets"], "Tickets", "not used in Army Siege"],
    [
      "is only used in part",
      [],
      "NavalAssault",
      ["respawn"],
      "Cavalry respawn",
      "not used in Naval Assault",
    ],
    [
      "has a comment of a person above it",
      ["# snipers for the defenders", "spawn_override A Rifleman 1"],
      "ArmySiege",
      ["limits"],
      "Class limits",
      "left alone, because somebody wrote their own comment above a spawn point",
    ],
  ])("names the reason when a rule %s", (_, lines, mode, rules, label, why) => {
    const text = FULL + round("map_name Linburg", `game_mode ${mode}`, ...lines);
    const doc = open(text);
    const [plan] = planCopy(doc, idOf(doc), rules, [idOf(doc, 2)]);
    expect(plan?.leftAlone).toEqual([{ label, why }]);
    const result = copyRules(doc, idOf(doc), rules, [idOf(doc, 2)]);
    if (plan?.changes.length === 0) expect(result).toEqual({ kind: "same" });
    for (const line of lines) {
      expect(textOf(result.kind === "done" ? result.doc : doc)).toContain(`${line}\n`);
    }
  });

  it("doesn't copy a rule that friendly fire makes useless in the source", () => {
    const rules = ["friendly_fire true", "friendly_fire_melee_bounce false", "damage_split 30"];
    const source = round("map_name Linburg", "game_mode ArmySiege", ...rules);
    const target = round("map_name Sharpton", "game_mode ArmySiege", "friendly_fire false");
    const doc = open(source + target);
    const [plan] = planCopy(doc, idOf(doc), ["friendly-fire"], [idOf(doc, 2)]);
    expect(plan!.changes).toEqual([
      ["Friendly fire", "off", "on"],
      ["Damage sent back", "not set", "30% goes back to the attacker"],
    ]);
  });

  it("tells that the sides swap before everything else, as the review does", () => {
    const sides = ["faction_attacking British", "faction_defending French"];
    const source = round(
      "map_name Linburg",
      "game_mode ArmySiege",
      "round_time_minutes 30",
      ...sides,
    );
    const target = round(
      "map_name Sharpton",
      "game_mode ArmySiege",
      "round_time_minutes 20",
      "faction_attacking French",
      "faction_defending British",
    );
    const doc = open(source + target);
    const [plan] = planCopy(doc, idOf(doc), ["time", "sides"], [idOf(doc, 2)]);
    expect(plan!.changes).toEqual([
      "Sides swapped, so Britain attacks",
      ["Round time", "20 minutes", "30 minutes"],
    ]);
  });

  it("doesn't copy what the source doesn't set, and says when that is unclear", () => {
    const source = round("map_name Linburg", "game_mode ArmySiege", "round_time_minutes soon");
    const doc = open(source + FULL);
    const [plan] = planCopy(doc, idOf(doc), ALL, [idOf(doc, 2)]);
    expect(plan).toEqual({
      round: idOf(doc, 2),
      changes: [],
      leftAlone: [
        { label: "Round time", why: "left alone, because nobody can tell what round 1 has there" },
      ],
    });
  });

  it("keeps the two sides together and never sends a side without ships to sea", () => {
    const land = FULL.replace("faction_attacking British", "faction_attacking Prussian");
    const doc = open(
      land +
        round("map_name RandomWaters", "game_mode NavalAssault") +
        round("map_name Linburg", "faction_attacking French # x", "faction_defending Russian"),
    );
    const plans = planCopy(doc, idOf(doc), ["sides"], [idOf(doc, 2), idOf(doc, 3)]);
    expect(plans.map(({ changes }) => changes)).toEqual([[], []]);
    expect(plans.map(({ leftAlone }) => leftAlone)).toEqual([
      [{ label: "Sides", why: "left alone, because Prussia has no ships" }],
      [
        { label: "Attackers", why: "left alone, because nobody can tell what the file says there" },
        { label: "Defenders", why: "left alone, because the two sides go together" },
      ],
    ]);
  });

  it("says it of a side with a name in the plural", () => {
    const land = FULL.replace("faction_attacking British", "faction_attacking Allied");
    const doc = open(land + round("map_name RandomWaters", "game_mode NavalAssault"));
    const [plan] = planCopy(doc, idOf(doc), ["sides"], [idOf(doc, 2)]);
    expect(plan!.leftAlone).toEqual([
      { label: "Sides", why: "left alone, because Allied Powers have no ships" },
    ]);
  });

  it("says what changes, in the order of the rotation and without the round itself", () => {
    const own = round(
      "map_name Highlands",
      "faction_attacking French",
      "faction_defending British",
      "spawn_override A Rifleman 9",
      "spawn_override A Surgeon 2",
    );
    const doc = open(FULL + short("Linburg") + own);
    const to = [idOf(doc, 3), idOf(doc, 1), idOf(doc, 2)];
    const plans = planCopy(doc, idOf(doc), ["limits", "sides"], to);
    expect(plans.map(({ round }) => round)).toEqual([idOf(doc, 2), idOf(doc, 3)]);
    expect(plans.map(({ changes }) => changes)).toEqual([
      [
        ["Attackers", "not set", "Britain"],
        ["Defenders", "not set", "France"],
        ["Class limits", "not set", expect.any(String)],
      ],
      ["Sides swapped, so Britain attacks", "Class limits as in round 1"],
    ]);
  });

  it("names the round whose player counts nobody can tell", () => {
    const runs = (medium: boolean) =>
      round(
        "population_verylow_playable true",
        "population_low_playable true",
        `population_medium_playable ${medium}`,
        "population_high_playable true",
      );
    const doc = open(`population_high_min_players 40\n${runs(false)}${runs(true)}`);
    const [plan] = planCopy(doc, idOf(doc), ["population"], [idOf(doc, 2)]);
    expect(plan?.changes).toEqual(["Runs with as in round 1"]);
  });

  it("lets the comment of the builder follow the sides", () => {
    const doc = open(NEW);
    const swapped = after(setRule(doc, idOf(doc), "faction_attacking", "British"));
    const now = textOf(after(copyRules(swapped, idOf(doc), ["sides"], idsOf(doc))));
    expect(now.match(/^# Round .*$/gm)).toEqual([
      "# Round 1: Spanish Farm, Britain attacks",
      "# Round 2: Fort Christina, Britain attacks",
      "# Round 3: Open Waters, Britain attacks",
      "# Round 4: Castle Arena, Britain attacks",
    ]);
  });

  it("can't do anything in a file whose rounds can't be told apart", () => {
    const doc = open("!map_rotation start\nmap_name Highlands\n");
    expect(planCopy(doc, idOf(doc), ALL, idsOf(doc))).toEqual([]);
    expect(copyRules(doc, idOf(doc), ALL, idsOf(doc)).kind).toBe("refused");
  });
});
