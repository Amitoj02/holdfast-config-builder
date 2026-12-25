import { describe, expect, it } from "vitest";
import { changesBetween, describeChanges } from "../src/core/changes";
import {
  addRounds,
  applyChange,
  duplicateRound,
  moveRound,
  removeRound,
} from "../src/core/edit/rounds";
import type { ConfigFiles } from "../src/core/files";
import { renameDoc } from "../src/core/edit/files";
import { setRule, swapSides } from "../src/core/edit/rules";
import { setServer } from "../src/core/edit/server";
import { longSample, PRESETS } from "../src/core/presets";
import { openDoc, readConfig } from "../src/core/read";
import type { Change, Doc, EditResult } from "../src/core/types";
import { numbers } from "./support/numbers";
import { secretConfig } from "./support/secret-configs";

function config(main: string, shared: Readonly<Record<string, string>> = {}): ConfigFiles {
  const others = Object.entries(shared).map(([name, text]) => ({ name, text }));
  return { entry: "event.txt", files: [{ name: "event.txt", text: main }, ...others] };
}

const round = (...lines: string[]) => ["!map_rotation start", ...lines, "!map_rotation end"];
const file = (...lines: string[]) => lines.map((line) => `${line}\n`).join("");

const FARM = [
  "map_name SpanishFarm",
  "game_mode ArmyBattlefield",
  "round_time_minutes 20",
  "faction_attacking French",
  "faction_defending British",
];
const FORT = [
  "map_name FortChristiana",
  "game_mode ArmySiege",
  "round_time_minutes 25",
  "faction_attacking British",
  "faction_defending French",
];
const SERVER = ["server_name Friday", "server_password not-a-real-password-1", ""];

/** The summary as people read it, one line for each change. */
function told(before: ConfigFiles, after: ConfigFiles): readonly string[] {
  return describeChanges(before, after).map(({ title, text }) => `${title}: ${text}`);
}

const mainOf = ({ files }: Doc) => files.files[0]!.text;

/** What is said about a shared file as soon as nothing reads it anymore. */
const LEFT = "This config no longer reads it. The file itself stays where it is.";

function docOf(result: EditResult): Doc {
  if (result.kind !== "done") throw new Error(`The edit is ${result.kind}.`);
  return result.doc;
}

/** The same for a config with one round. */
function toldFor(before: readonly string[], after: readonly string[]): readonly string[] {
  return told(
    config(file(...SERVER, ...round(...before))),
    config(file(...SERVER, ...round(...after))),
  );
}

describe("changes of a round", () => {
  it("are told in one sentence, with the words of the controls", () => {
    const same = [
      "wave_spawn_time_seconds 10",
      "spawn_immunity_timer 5",
      "max_player_respawns -1",
      "maximum_players 150",
    ];
    const base = openDoc(
      config(
        file(
          ...round(
            ...FARM,
            "friendly_fire false",
            "allow_spectating true",
            "minimum_players -1",
            ...same,
          ),
        ),
      ),
    );
    const files = config(
      file(
        ...round(
          "map_name Linburg",
          "game_mode ArmyAssault",
          "round_time_minutes -1",
          ...FARM.slice(3),
          "friendly_fire true",
          "allow_spectating false",
          "minimum_players 1",
          ...same,
        ),
      ),
    );
    expect(
      changesBetween(base, { ...base, files }).map(({ title, text }) => `${title}: ${text}`),
    ).toEqual([
      "Round 1, Linburg: Map changed from Spanish Farm to Linburg, " +
        "mode changed from Army Battlefield to Army Assault, " +
        "round time changed from 20 minutes to no time limit, friendly fire turned on, " +
        "spectators changed from allowed to not allowed and " +
        "fewest players changed from no minimum to 1 player.",
    ]);
  });

  it("say that a value was not set, because nobody knows what the game did without it", () => {
    expect(toldFor(FARM, [...FARM, "friendly_fire true"])).toEqual([
      "Round 1, Spanish Farm: Friendly fire changed from not set to on.",
    ]);
    expect(toldFor([...FARM, "wave_spawn_time_seconds 10"], FARM)).toEqual([
      "Round 1, Spanish Farm: Respawn changed from every 10 seconds to not set.",
    ]);
  });

  it("have one name for two sides that were swapped", () => {
    const swapped = [...FARM.slice(0, 3), "faction_attacking British", "faction_defending French"];
    expect(toldFor(FARM, swapped)).toEqual([
      "Round 1, Spanish Farm: Sides swapped, so Britain attacks.",
    ]);
    expect(toldFor(FARM, [...FARM.slice(0, 4), "faction_defending Prussian"])).toEqual([
      "Round 1, Spanish Farm: Defenders changed from Britain to Prussia.",
    ]);
  });

  it("name the player counts, or only the ranges when the words would be the same", () => {
    const ranges = (...on: boolean[]) =>
      ["verylow", "low", "medium", "high"]
        .slice(0, on.length)
        .map((range, at) => `population_${range}_playable ${on[at]}`);

    expect(
      toldFor(
        [...FARM, ...ranges(true, true, true, true)],
        [...FARM, ...ranges(false, false, true, true)],
      ),
    ).toEqual([
      "Round 1, Spanish Farm: Runs with changed from any number of players to 50 or more players.",
    ]);
    expect(toldFor([...FARM, ...ranges(true)], [...FARM, ...ranges(false)])).toEqual([
      "Round 1, Spanish Farm: Player ranges changed.",
    ]);
  });

  it("don't end with unknown player counts while the numbers of the ranges don't climb", () => {
    const runs = (...on: boolean[]) =>
      ["verylow", "low", "medium", "high"].map(
        (range, at) => `population_${range}_playable ${on[at]}`,
      );
    const withRanges = (...on: boolean[]) =>
      config(file("population_high_min_players 40", ...round(...FARM, ...runs(...on))));
    const all = withRanges(true, true, true, true);

    expect(told(all, withRanges(true, true, false, true))).toEqual([
      "Round 1, Spanish Farm: Player ranges changed.",
    ]);
    expect(told(all, withRanges(false, false, false, false))).toEqual([
      "Round 1, Spanish Farm: Runs with changed from any number of players to never.",
    ]);
  });

  it("say what the file says when nobody can tell which value counts", () => {
    expect(
      toldFor(
        [...FARM, "wave_spawn_time_seconds 10"],
        [...FARM, "wave_spawn_time_seconds 10", "wave_spawn_time_seconds 15"],
      ),
    ).toEqual(["Round 1, Spanish Farm: Respawn changed from every 10 seconds to “10” and “15”."]);
    expect(toldFor([...FARM, "damage_split 30"], [...FARM, "damage_split 30 # event"])).toEqual([
      "Round 1, Spanish Farm: Damage sent back changed from 30% goes back to the attacker " +
        "to “30 # event”.",
    ]);
  });

  it("don't call a rule changed when only its spelling is another one", () => {
    expect(toldFor(FARM, [...FARM.slice(0, 4), "faction_defending british"])).toEqual([
      "Round 1, Spanish Farm: Defenders now written as “british”.",
    ]);
    expect(toldFor(FARM, [...FARM.slice(0, 4), "Faction_Defending  British"])).toEqual([
      "Round 1, Spanish Farm: 1 line written differently.",
    ]);
  });

  it("tell the class limits by their spawn points", () => {
    const at = (...limits: string[]) => [
      ...FARM,
      ...limits.map((limit) => `spawn_override ${limit}`),
    ];

    expect(toldFor(at("A Rifleman 10"), at("A Rifleman 12"))).toEqual([
      "Round 1, Spanish Farm: Class limits changed at spawn A.",
    ]);
    expect(
      toldFor(at("A Rifleman 10", "B Surgeon 2"), at("A Rifleman 12", "B Surgeon 3", "C Guard 5")),
    ).toEqual([
      "Round 1, Spanish Farm: 1 class limit added and class limits changed at spawns A and B.",
    ]);
    expect(toldFor(at(), at("A Rifleman 10", "A Surgeon 2"))).toEqual([
      "Round 1, Spanish Farm: 2 class limits added.",
    ]);
    expect(toldFor(at("A Rifleman 10", "A Surgeon 2"), at("A Rifleman 10"))).toEqual([
      "Round 1, Spanish Farm: 1 class limit removed.",
    ]);
  });

  it("tell who uses a spawn point as a change of its limits, not of a comment", () => {
    const usedBy = (who: string) => [...FARM, `# Spawn A: ${who}`, "spawn_override A Rifleman 10"];
    expect(toldFor(usedBy("attackers"), usedBy("defenders"))).toEqual([
      "Round 1, Spanish Farm: Class limits changed at spawn A.",
    ]);
  });

  it("tell ships by their number, and by their side when that is the same", () => {
    const sea = (...ships: string[]) => [
      "map_name Caribbean",
      "game_mode NavalBattlefield",
      ...(ships.length > 0 ? ["ships_preset 37"] : []),
      ...ships.map((ship) => `ships_spawn ${ship}`),
    ];
    const frigates = sea("Frigate50gun 2 British 0", "Frigate50gun 2 French 4");

    expect(toldFor(frigates, sea("Frigate50gun 3 British 0", "Frigate50gun 2 French 4"))).toEqual([
      "Round 1, Caribbean: Ships changed from 4 ships to 5 ships.",
    ]);
    expect(toldFor(frigates, sea("Frigate50gun 2 British 0", "Gunboat 2 French 4"))).toEqual([
      "Round 1, Caribbean: Ships changed for France.",
    ]);
    expect(
      toldFor(
        frigates,
        frigates.filter((line) => line !== "ships_preset 37"),
      ),
    ).toEqual(["Round 1, Caribbean: Ships changed."]);
    expect(toldFor(sea(), frigates)).toEqual(["Round 1, Caribbean: Ships added."]);
    expect(toldFor(frigates, sea())).toEqual(["Round 1, Caribbean: Ships removed."]);
  });

  it("have one name for rules that come or go together with the mode", () => {
    const conquest = [
      FARM[0]!,
      "game_mode ArmyConquest",
      ...FARM.slice(2),
      "conquest_max_tickets 7500",
      "conquest_tick_reward 3",
    ];
    expect(toldFor([...FARM, "reinforcements_per_faction 500"], conquest)).toEqual([
      "Round 1, Spanish Farm: Mode changed from Army Battlefield to Army Conquest, " +
        "reinforcements changed from 500 per side to not set and ticket rules added.",
    ]);
    expect(toldFor(conquest, FARM)).toEqual([
      "Round 1, Spanish Farm: Mode changed from Army Conquest to Army Battlefield " +
        "and ticket rules removed.",
    ]);
    expect(toldFor(conquest, conquest.slice(0, -1))).toEqual([
      "Round 1, Spanish Farm: Tickets per tick changed from 3 to not set.",
    ]);
  });

  it("sum up the lines that have no control", () => {
    const objects = (...lines: string[]) => [
      ...FARM,
      ...lines.map((line) => `objects_override ${line}`),
    ];

    expect(toldFor(objects("a 1", "b 2"), objects("b 2", "c 3", "d 4", "e 5"))).toEqual([
      "Round 1, Spanish Farm: 3 placed objects added, 1 removed.",
    ]);
    expect(toldFor(objects("a 1", "b 2"), objects("a 1", "b 3"))).toEqual([
      "Round 1, Spanish Farm: 1 placed object changed.",
    ]);
    expect(
      toldFor([...FARM, "nature_preset rain"], [...FARM, "nature_preset rain", "time_hour 7"]),
    ).toEqual(["Round 1, Spanish Farm: Weather and time of day changed."]);
    expect(toldFor(FARM, [...FARM, "made_up_rule 4", "150 round_time_minutes"])).toEqual([
      "Round 1, Spanish Farm: 2 unrecognised lines added.",
    ]);
    expect(toldFor(FARM, [...FARM, "server_region europe"])).toEqual([
      "Round 1, Spanish Farm: 1 setting for the whole server inside this round added.",
    ]);
  });

  it("name comments and switched-off lines, but not what they say", () => {
    expect(toldFor(["# One", ...FARM], ["# Two", ...FARM])).toEqual([
      "Round 1, Spanish Farm: A comment changed.",
    ]);
    expect(toldFor(["# One", ...FARM], [...FARM])).toEqual([
      "Round 1, Spanish Farm: A comment removed.",
    ]);
    expect(toldFor([...FARM, "friendly_fire true"], [...FARM, "#friendly_fire true"])).toEqual([
      "Round 1, Spanish Farm: Friendly fire changed from on to not set.",
    ]);
    expect(toldFor(FARM, [...FARM, "#friendly_fire true"])).toEqual([
      "Round 1, Spanish Farm: A switched-off line added.",
    ]);
  });

  it("name an order that is another one, because the order of some lines counts", () => {
    expect(toldFor(FARM, FARM.toReversed())).toEqual([
      "Round 1, Spanish Farm: The order of its lines changed.",
    ]);
    const twice = [...FARM, "objects_override x", "game_type a", "objects_override x"];
    expect(toldFor(twice, twice.toSpliced(FARM.length, 1))).toEqual([
      "Round 1, Spanish Farm: 1 placed object removed.",
    ]);
  });

  it("have a title without a map when nobody can tell it", () => {
    expect(toldFor(["round_time_minutes 20"], ["round_time_minutes 30"])).toEqual([
      "Round 1: Round time changed from 20 minutes to 30 minutes.",
    ]);
  });
});

describe("changes of the rotation", () => {
  const LINBURG = ["map_name Linburg", ...FARM.slice(1)];
  const CANYON = ["map_name Canyon", ...FARM.slice(1)];
  const three = config(
    file(
      ...SERVER,
      "# Round 1: Spanish Farm, France attacks",
      ...round(...FARM),
      "",
      "# Round 2: Fort Christina, Britain attacks",
      ...round(...FORT),
      "",
      "# Round 3: Linburg, France attacks",
      ...round(...LINBURG),
    ),
  );

  it("name the rounds that moved, were added, removed and edited at once", () => {
    const after = config(
      file(
        ...SERVER,
        "# Round 1: Linburg, France attacks",
        ...round(...LINBURG, "friendly_fire true"),
        "",
        "# Round 2: Spanish Farm, France attacks",
        ...round(...FARM),
        "",
        "# Round 3: Canyon, France attacks",
        ...round(...CANYON),
      ),
    );
    const base = openDoc(three);
    const [farm, , linburg] = base.rounds;
    const doc = { ...base, files: after, rounds: [linburg!, farm!, { id: "new" }] };
    expect(changesBetween(base, doc).map(({ title, text }) => `${title}: ${text}`)).toEqual([
      "Round 1, Linburg: Friendly fire changed from not set to on.",
      "Round 2, Spanish Farm: Moved from 1 to 2.",
      "Round 3, Canyon: New. Army Battlefield, 20 minutes, France attacks.",
      "Fort Christina, was round 2: Removed.",
    ]);
  });

  it("don't list the comments of the builder that count the rounds again", () => {
    const [head = "", first = "", second = "", third = ""] =
      three.files[0]!.text.split(/^(?=# Round)/m);
    const text = `${head}${second.replace("Round 2", "Round 1")}${third.replace("Round 3", "Round 2")}`;

    expect(told(three, config(text))).toEqual(["Spanish Farm, was round 1: Removed."]);
    const wrong = first.replace("France attacks", "France attack");
    expect(told(three, config(head + wrong + second + third))).toEqual([
      "Round 1, Spanish Farm: A comment changed.",
    ]);
  });

  it("find a round again when the same map is there several times", () => {
    const farms = (...times: number[]) =>
      config(
        file(
          ...times.flatMap((time) => [
            ...round(FARM[0]!, FARM[1]!, `round_time_minutes ${time}`, ...FARM.slice(3)),
            "",
          ]),
        ),
      );
    expect(told(farms(10, 20, 30), farms(10, 30))).toEqual(["Spanish Farm, was round 2: Removed."]);
    expect(told(farms(10, 20, 30), farms(10, 20, 30, 20))).toEqual([
      "Round 4, Spanish Farm: New. Army Battlefield, 20 minutes, France attacks.",
    ]);
    expect(told(farms(10, 20, 30), farms(30, 10, 20))).toEqual([
      "Round 1, Spanish Farm: Moved from 3 to 1.",
    ]);
  });

  it("tell a round with swapped sides from its twin, and both from two that changed places", () => {
    // Played twice, with the sides the other way round.
    const twin = (attacker: string, defender: string, time = 25) => [
      ...round(
        "map_name ArendanRiver",
        "game_mode ArmyAssault",
        `round_time_minutes ${time}`,
        `faction_attacking ${attacker}`,
        `faction_defending ${defender}`,
      ),
      "",
    ];
    const [first, second] = [twin("Prussian", "French"), twin("French", "Prussian")];
    const [farm, fort] = [
      [...round(...FARM), ""],
      [...round(...FORT), ""],
    ];
    const event = (...rounds: string[][]) => config(file(...rounds.flat()));
    const before = event(farm, first, second, fort);

    const swapped = "Arendan River: Sides swapped, so France attacks.";
    expect(told(before, event(farm, second, second, fort))).toEqual([`Round 2, ${swapped}`]);
    expect(told(before, event(farm, second, twin("French", "Prussian", 30), fort))).toEqual([
      `Round 2, ${swapped}`,
      "Round 3, Arendan River: Round time changed from 25 minutes to 30 minutes.",
    ]);
    const canyon = [...round(...CANYON), ""];
    const added = "Round 1, Canyon: New. Army Battlefield, 20 minutes, France attacks.";
    expect(told(before, event(canyon, farm, second, second, fort))).toEqual([
      added,
      `Round 3, ${swapped}`,
    ]);

    expect(told(before, event(farm, second, first, fort))).toEqual([
      "Round 3, Arendan River: Moved from 2 to 3.",
    ]);
    expect(told(before, event(canyon, farm, second, first, fort))).toEqual([
      added,
      "Round 4, Arendan River: Moved from 2 to 4.",
    ]);
  });

  it("say that a round is new when it took the place of another one, also in stored files", () => {
    const rules = [
      "game_mode MeleeArena",
      "round_time_minutes 10",
      "melee_weapons_only true",
      "faction_balancing true",
      "allow_spectating true",
    ];
    const drill = (map: string, name: string) =>
      round("import rules.txt", `map_name ${map}`, `map_name_override ${name}`, ...FARM.slice(3));
    const doc = openDoc(
      config(file(...drill("FortArena", "Drill"), ...drill("CastleArena", "Practice")), {
        "rules.txt": file(...rules),
      }),
    );
    const [first, second] = doc.rounds;
    const added = docOf(addRounds(doc, [{ map: "ArendanRiver", mode: "ArmyAssault" }]));
    const removed = docOf(removeRound(added, first!.id));
    const after = docOf(moveRound(removed, removed.rounds[1]!.id, 1));

    const changes = changesBetween(doc, after).map(({ title, text }) => `${title}: ${text}`);
    expect(changes).toEqual([
      "Round 1, Arendan River: New. Army Assault, 20 minutes, France attacks.",
      "Fort Arena, was round 1: Removed.",
    ]);
    expect(told(doc.files, after.files)).toEqual(changes);

    const changed = docOf(applyChange(after, second!.id, { map: "Linburg" }, "here"));
    expect(told(doc.files, changed.files)).toEqual([
      "Round 1, Arendan River: New. Army Assault, 20 minutes, France attacks.",
      expect.stringMatching(/^Round 2, Linburg: Map changed from Castle Arena to Linburg, /),
      "Fort Arena, was round 1: Removed.",
      `rules.txt: ${LEFT}`,
    ]);
  });

  it("say so in every way to start, although this tool writes the same usual lines", () => {
    for (const { files } of [...PRESETS.map(({ files }) => ({ files: files() })), longSample()]) {
      const doc = openDoc(files);
      const last = doc.rounds.at(-1)!;
      const added = docOf(addRounds(doc, [{ map: "ArendanRiver", mode: "ArmyBattlefield" }]));
      const after = docOf(removeRound(added, last.id));

      const number = doc.rounds.length;
      expect(told(files, after.files)).toEqual([
        `Round ${number}, Arendan River: New. Army Battlefield, 20 minutes, France attacks.`,
        expect.stringMatching(new RegExp(`^.+, was round ${number}: Removed\\.$`)),
      ]);
    }
  });

  it("say what a copy has in another way than its original", () => {
    const base = openDoc(three);
    const copy = file(
      ...round("map_name SpanishFarm", "game_mode ArmyConquest", ...FARM.slice(2, 3)),
    ).replace(
      "!map_rotation end",
      "faction_attacking British\nfaction_defending French\nconquest_max_tickets 10\nconquest_tick_reward 1\nfriendly_fire true\n!map_rotation end",
    );
    const text = `${three.files[0]!.text}\n${copy}`;
    const [first] = base.rounds;
    const meta = { id: "the-copy", copyOf: first!.id };

    const doc = { ...base, files: config(text), rounds: [...base.rounds, meta] };
    expect(changesBetween(base, doc)).toEqual([
      {
        kind: "new",
        title: "Round 4, Spanish Farm",
        round: "the-copy",
        text:
          "New. A copy of round 1 with the sides swapped, mode Army Conquest, friendly fire on " +
          "and ticket rules.",
      },
    ]);

    const same = { ...doc, files: config(three.files[0]!.text + file("", ...round(...FARM))) };
    expect(changesBetween(base, same).map((change) => change.text)).toEqual([
      "New. A copy of round 1.",
    ]);
  });

  it("don't say that a round moved to the number that it had", () => {
    const before = openDoc(
      config(file(...round(...FARM), ...round(...FORT), ...round(...LINBURG))),
    );
    const [, fort, linburg] = before.rounds;
    const files = config(file(...round(...LINBURG), ...round(...FORT)));
    const changes = changesBetween(before, { ...before, files, rounds: [linburg!, fort!] });

    expect(changes.map(({ title, text }) => `${title}: ${text}`)).toEqual([
      "Round 2, Fort Christina: Moved past other rounds.",
      "Spanish Farm, was round 1: Removed.",
    ]);
  });

  it("are none when a copy took the place of its original", () => {
    const doc = openDoc(three);
    const copied = duplicateRound(doc, doc.rounds[1]!.id);
    if (copied.kind !== "done") throw new Error("There is no copy.");
    const moved = removeRound(copied.doc, doc.rounds[1]!.id);
    if (moved.kind !== "done") throw new Error("The original is still there.");

    expect(moved.doc.files).toEqual(doc.files);
    expect(changesBetween(doc, moved.doc)).toEqual([]);
  });

  it("have the id and the control of what they are about", () => {
    const base = openDoc(three);
    const text = three.files[0]!.text.replace(
      "round_time_minutes 25",
      "round_time_minutes 30",
    ).replace("server_name Friday", "server_name Knights");
    expect(changesBetween(base, { ...base, files: config(text) })).toMatchObject([
      { kind: "edit", round: base.rounds[1]!.id, field: "round_time_minutes" },
      { kind: "edit", title: "Whole server", field: "server_name" },
    ]);
  });
});

describe("changes for the whole server", () => {
  const server = (...lines: string[]) => config(file(...lines, "", ...round(...FARM)));

  it("are told one by one", () => {
    expect(
      told(
        server("server_name One", "map_voting_enabled false", "server_port 20100"),
        server("server_name Two", "map_voting_enabled true", "server_port 20200", "# Hi"),
      ),
    ).toEqual([
      "Whole server: Server name changed from “One” to “Two”.",
      "Whole server: Voting for the next round turned on.",
      "Whole server: Network ports changed.",
      "Whole server: A comment added.",
    ]);
  });

  it("tell a new vote as one, together with the usual rules and the modes that it starts with", () => {
    const base = openDoc(server("server_name One", "map_voting_enabled false"));
    const voting = setServer(base, "map_voting_enabled", true);
    if (voting.kind !== "done") throw new Error(voting.kind);
    expect(mainOf(voting.doc)).toMatch(/^map_voting_gameplay_modes /m);
    expect(changesBetween(base, voting.doc).map(({ text }) => text)).toEqual([
      "Voting for the next round turned on.",
    ]);
    const longer = setServer(voting.doc, "map_voting_duration", 45);
    if (longer.kind !== "done") throw new Error(longer.kind);
    expect(changesBetween(base, longer.doc).map(({ text }) => text)).toEqual([
      "Voting for the next round turned on.",
      "Voting time changed from not set to 45 seconds.",
    ]);
  });

  it("tell the modes in the vote when they are others than those of the rounds", () => {
    const vote = (modes: string) =>
      server("map_voting_enabled true", `map_voting_gameplay_modes ${modes}`);
    expect(told(vote("ArmyBattlefield"), vote("ArmySiege"))).toEqual([
      "Whole server: Modes in the vote changed.",
    ]);
  });

  it("tell a new name once, although it also stands at the top of the file", () => {
    const base = openDoc(config(file("# Friday Lineup", "", ...round(...FARM))), {
      name: "Friday Lineup",
      isNew: true,
    });
    const renamed = renameDoc(base, "Saturday Lineup");
    if (renamed.kind !== "done") throw new Error(renamed.kind);
    expect(mainOf(renamed.doc)).toMatch(/^# Saturday Lineup$/m);
    expect(changesBetween(base, renamed.doc)).toEqual([
      { kind: "edit", title: "Name", text: "Renamed from “Friday Lineup” to “Saturday Lineup”." },
    ]);
  });

  it("never say anything about a password except that it is another one", () => {
    const password = (value: string) => server("server_name One", `server_password ${value}`);
    const one = password("not-a-real-password-1");

    expect(told(one, password("not-a-real-password-2"))).toEqual([
      "Whole server: Join password changed.",
    ]);
    expect(told(server("server_name One"), one)).toEqual(["Whole server: Join password added."]);
    expect(told(one, server("server_name One"))).toEqual(["Whole server: Join password removed."]);
    expect(told(one, server("server_name One", "#server_password <SERVER_PASSWORD>"))).toEqual([
      "Whole server: Join password removed.",
    ]);
    expect(told(one, password("not-a-real-password-1 # old"))).toEqual([
      "Whole server: Join password changed.",
    ]);
    expect(
      told(
        server("#server_admin_password not-a-real-password-1"),
        server("#server_admin_password not-a-real-password-2"),
      ),
    ).toEqual(["Whole server: A switched-off line changed."]);
  });

  it("say when the first admin password takes the place of a placeholder", () => {
    const own = server("server_admin_password not-a-real-password-1");
    const placeholder = "server_admin_password <ADMIN_PASSWORD>";
    for (const line of [placeholder, `#${placeholder}`]) {
      expect(told(server(line), own)).toEqual([
        "Whole server: Admin password changed from a placeholder to your own.",
      ]);
    }
    expect(told(server(`#${placeholder}`), server(placeholder)).join()).not.toContain("your own");
    expect(told(server("server_name One"), own)).toContain("Whole server: Admin password added.");
  });

  it("take a mark for the password that it stands for", () => {
    const marked = (mark: string) => server(`server_admin_password KEPT-VALUE-${mark}`);

    expect(told(marked("AAAAAAAAAAAAAAAA"), marked("AAAAAAAAAAAAAAAA"))).toEqual([]);
    expect(told(marked("AAAAAAAAAAAAAAAA"), marked("BBBBBBBBBBBBBBBB"))).toEqual([
      "Whole server: Admin password changed.",
    ]);
  });

  it("hide a password that somebody wrote into another text", () => {
    const name = (name: string) =>
      server(`server_name ${name}`, "server_password not-a-real-password-1");
    const text = told(name("Come in"), name("Password not-a-real-password-1")).join();

    expect(text).toContain("Server name changed from “Come in” to “Password ");
    expect(text).not.toContain("not-a-real");
  });
});

describe("a password that is an ordinary word", () => {
  const withPassword = (password: string, ...lines: string[]) =>
    config(file(`server_password ${password}`, "", ...round(...lines)));
  const toldWith = (password: string, before: readonly string[], after: readonly string[]) =>
    told(withPassword(password, ...before), withPassword(password, ...after)).join();

  it("isn't told by a gap in the words of the summary", () => {
    for (const password of ["players", "changed", "Name shown", "from not set"]) {
      expect(toldWith(password, FARM, [...FARM, "map_name_override Farm"])).toBe(
        "Round 1, Spanish Farm: Name shown to players changed from not set to “Farm”.",
      );
    }
    expect(toldWith("minutes", FARM, FARM.with(2, "round_time_minutes 25"))).toBe(
      "Round 1, Spanish Farm: Round time changed from 20 minutes to 25 minutes.",
    );
  });

  it("is still covered in what somebody wrote", () => {
    expect(toldWith("players", FARM, [...FARM, "map_name_override For players"])).toBe(
      "Round 1, Spanish Farm: Name shown to players changed from not set to “For ••••••••”.",
    );
    expect(toldWith("123456", FARM, FARM.with(2, "round_time_minutes 123456"))).toBe(
      "Round 1, Spanish Farm: Round time changed from 20 minutes to •••••••• minutes.",
    );
  });

  it("doesn't cover the name of a map or a side, which the text shows as well", () => {
    expect(toldWith("Linburg", FARM, FARM.with(0, "map_name Linburg"))).toBe(
      "Round 1, Linburg: Map changed from Spanish Farm to Linburg.",
    );
    expect(toldWith("Prussian", FARM, FARM.with(3, "faction_attacking Prussian"))).toBe(
      "Round 1, Spanish Farm: Attackers changed from France to Prussia.",
    );
  });
});

describe("changes of a shared file", () => {
  const readers = (...lines: string[]) =>
    file(
      ...round(...FARM, "import shared/rules.txt"),
      ...round(...FORT, "import shared/rules.txt"),
      ...round("map_name Linburg", "import shared/rules.txt", ...lines),
    );

  it("are told once, with the rounds that read it", () => {
    const rules = (...lines: string[]) =>
      config(readers(), { "shared/rules.txt": file("wave_spawn_time_seconds 10", ...lines) });
    expect(
      told(rules(), {
        ...rules("objects_override a", "# Mine"),
        files: rules("objects_override a", "# Mine").files.map((file) => ({
          ...file,
          text: file.text.replace("seconds 10", "seconds 15"),
        })),
      }),
    ).toEqual([
      "shared/rules.txt: Respawn changed from every 10 seconds to every 15 seconds, " +
        "1 placed object added and a comment added. Rounds 1, 2 and 3 read it.",
    ]);
  });

  it("say when a file came or went", () => {
    const found = config(readers(), { "shared/rules.txt": "friendly_fire true\n" });

    expect(told(config(readers()), found)).toEqual([
      "shared/rules.txt: Added. Rounds 1, 2 and 3 read it.",
    ]);
    expect(told(found, config(readers()))).toEqual([
      "shared/rules.txt: Removed. Rounds 1, 2 and 3 still read it.",
    ]);
  });

  it("say that a file stays where it is when nothing reads it anymore, also while it is open", () => {
    // Only the config stops reading it. It stays on the server or in the folder, for others too.
    const rules = "friendly_fire true\n";
    const found = config(readers(), { "shared/rules.txt": rules });
    const alone = config(file(...round(...FARM)));
    const sentence = `shared/rules.txt: ${LEFT}`;
    expect(told(found, alone).at(-1)).toBe(sentence);
    expect(told(found, { ...alone, files: [...alone.files, found.files[1]!] }).at(-1)).toBe(
      sentence,
    );
    const changed = { name: "shared/rules.txt", text: "friendly_fire false\n" };
    expect(told(found, { ...alone, files: [...alone.files, changed] }).at(-1)).toBe(
      `shared/rules.txt: Friendly fire turned off. ${LEFT}`,
    );
    // Reading it in another place or by another spelling of its path is still reading it.
    const moved = readers().replaceAll("import shared/rules.txt\n", "");
    const above = config(`import .\\Shared\\rules.txt\n${moved}`, { "shared/rules.txt": rules });
    expect(told(found, above).join()).not.toContain(LEFT);
  });

  it("don't say so while nobody can tell the rounds apart, but a line still imports the file", () => {
    const shared = { "shared/rules.txt": "friendly_fire true\n" };
    const main = file(...round(...FARM), ...round(...FORT, "import shared/rules.txt"));
    const lines = main.split("\n");
    const open = lines.toSpliced(lines.lastIndexOf("!map_rotation start"), 1).join("\n");
    expect(told(config(main, shared), config(open, shared))).toEqual([
      "event.txt: The rounds can't be told apart anymore. 1 line removed.",
    ]);
    expect(told(config(main, shared), config(open))).toEqual([
      "event.txt: The rounds can't be told apart anymore. 1 line removed.",
      "shared/rules.txt: Removed.",
    ]);
    const without = open.replace("import shared/rules.txt\n", "");
    expect(told(config(main, shared), config(without, shared))).toEqual([
      "event.txt: The rounds can't be told apart anymore. 2 lines removed.",
      `shared/rules.txt: ${LEFT}`,
    ]);
    // Behind the last round, a line that imports a file is still there as well.
    const behind = `${main.replace("import shared/rules.txt\n", "")}import shared/rules.txt\n`;
    expect(told(config(main, shared), config(behind)).at(-1)).toBe("shared/rules.txt: Removed.");
    expect(told(config(main, shared), config(behind, shared)).join()).not.toContain(LEFT);
  });

  it("name what a round has from the file now and what it has by itself again", () => {
    const own = config(file(...round(...FARM, "friendly_fire true", "damage_split 50")));
    const shared = config(file(...round(...FARM, "import shared/ff.txt")), {
      "shared/ff.txt": file("friendly_fire true", "damage_split 50"),
    });
    expect(told(own, shared)).toEqual([
      "Round 1, Spanish Farm: Now reads shared/ff.txt and 2 rules now set by shared/ff.txt.",
      "shared/ff.txt: Added. Round 1 reads it.",
    ]);
    expect(told(shared, { ...own, files: [...own.files, shared.files[1]!] })).toEqual([
      "Round 1, Spanish Farm: No longer reads shared/ff.txt and 2 rules now set by the round itself.",
      `shared/ff.txt: ${LEFT}`,
    ]);
  });

  it("tell a rule that is another one because the round reads another file", () => {
    const reads = (name: string) =>
      config(file(...round(...FARM, `import ${name}`)), {
        "a.txt": "wave_spawn_time_seconds 10\nfriendly_fire true\n",
        "b.txt": "wave_spawn_time_seconds 15\nfriendly_fire true\n",
      });
    expect(told(reads("a.txt"), reads("b.txt"))).toEqual([
      "Round 1, Spanish Farm: Respawn changed from every 10 seconds to every 15 seconds, " +
        "now reads b.txt, no longer reads a.txt and friendly fire now set by b.txt.",
      `a.txt: ${LEFT}`,
    ]);
  });

  it("are for a round and the whole server when both read the file", () => {
    const main = file("import both.txt", "", ...round(...FARM, "import both.txt"));
    const files = (...lines: string[]) => config(main, { "both.txt": file(...lines) });
    expect(
      told(
        files("server_name One", "friendly_fire false", "server_port 20100"),
        files("server_name Two", "friendly_fire true", "server_port 20200", "made_up_rule 1"),
      ),
    ).toEqual([
      "both.txt: Server name changed from “One” to “Two”, friendly fire turned on, " +
        "network ports changed and 1 unrecognised line added. " +
        "Round 1 and the whole server read it.",
    ]);
  });

  it("are for the whole server when a file is read above the rounds", () => {
    const main = file("import shared/server.txt", ...round(...FARM));
    const files = (text: string) => config(main, { "shared/server.txt": text });
    expect(
      told(
        files("server_admin_password not-a-real-password-1\nserver_region europe\n"),
        files("server_admin_password not-a-real-password-2\nserver_region usa\n"),
      ),
    ).toEqual([
      "shared/server.txt: Region changed from Europe to USA and admin password changed. " +
        "The whole server reads it.",
    ]);
  });
});

describe("changes that no rule is about", () => {
  const text = file(...SERVER, "# Friday", "", ...round(...FARM), "", ...round(...FORT));
  const toldOf = (after: string, before = text) => told(config(before), config(after));

  it("have a plain sentence", () => {
    expect(toldOf(text.replaceAll("\n", "\r\n"))).toEqual(["event.txt: Line endings changed."]);
    expect(toldOf(text.replace("\n", "\r\n"))).toEqual(["event.txt: Only line endings changed."]);
    expect(toldOf(text.trimEnd())).toEqual(["event.txt: Only line endings changed."]);
    expect(toldOf(`\uFEFF${text}`)).toEqual(["event.txt: Only blank lines or spaces changed."]);
    expect(toldOf(text.replace("\n\n", "\n\n\n"))).toEqual([
      "event.txt: Only blank lines or spaces changed.",
    ]);
    expect(
      toldOf(text.replace("!map_rotation end\n\n", "!map_rotation end\n\n# Later\n\n")),
    ).toEqual(["event.txt: A comment added."]);
    expect(toldOf(`${text}server_port 20100\n`)).toEqual([
      "event.txt: 1 line between the rounds added.",
    ]);
    expect(toldOf(`${text}# One\n# Two\n`, `${text}# Two\n# One\n`)).toEqual([
      "event.txt: Only blank lines or comments changed.",
    ]);
  });

  it("only count lines while the rounds can't be told apart", () => {
    const broken = text.replace("!map_rotation end\n", "");

    expect(toldOf(broken)).toEqual([
      "event.txt: The rounds can't be told apart anymore. 1 line removed.",
    ]);
    expect(toldOf(text, broken)).toEqual([
      "event.txt: The rounds can be told apart again. 1 line added.",
    ]);
    expect(toldOf(broken.replace("password-1", "password-2"), broken)).toEqual([
      "event.txt: 1 line changed.",
      "Whole server: Join password changed.",
    ]);
  });

  it("are told for a config that wasn't there before", () => {
    expect(told({ entry: "event.txt", files: [] }, config(text))).toEqual([
      "Round 1, Spanish Farm: New. Army Battlefield, 20 minutes, France attacks.",
      "Round 2, Fort Christina: New. Army Siege, 25 minutes, Britain attacks.",
      "Whole server: Server name changed from not set to “Friday”.",
      "Whole server: Join password added.",
      "Whole server: A comment added.",
    ]);
  });

  it("are told for a config that isn't there anymore", () => {
    expect(told(config(text), { entry: "event.txt", files: [] })).toEqual([
      "Spanish Farm, was round 1: Removed.",
      "Fort Christina, was round 2: Removed.",
      "Whole server: Server name changed from “Friday” to not set.",
      "Whole server: Join password removed.",
      "Whole server: A comment removed.",
    ]);
  });

  it("name a config that got another name", () => {
    const base = openDoc(config(text), { name: "Friday" });
    expect(changesBetween(base, { ...base, name: "Sunday" })).toEqual([
      { kind: "edit", title: "Name", text: "Renamed from “Friday” to “Sunday”." },
    ]);
  });
});

/** A config as plain data, which knows what is different after an edit without reading any text. */
interface Model {
  readonly rounds: ModelRound[];
  readonly shared: Record<string, Rules>;
  name: string;
  password: string | null;
  blanks: number;
}
type Rules = Partial<Record<Rule, string>>;
interface ModelRound {
  readonly id: string;
  readonly rules: Rules & { map_name: string };
  reads: string | null;
  readonly objects: string[];
  readonly notes: string[];
}

const RULES = {
  map_name: {
    noun: "map",
    values: ["SpanishFarm", "Linburg", "Canyon"],
    words: ["Spanish Farm", "Linburg", "Canyon"],
  },
  round_time_minutes: {
    noun: "round time",
    values: ["-1", "20", "35"],
    words: ["no time limit", "20 minutes", "35 minutes"],
  },
  faction_attacking: {
    noun: "attackers",
    values: ["French", "British", "Prussian"],
    words: ["France", "Britain", "Prussia"],
  },
  friendly_fire: { noun: "friendly fire", values: ["false", "true"], words: ["off", "on"] },
  wave_spawn_time_seconds: {
    noun: "respawn",
    values: ["1", "10", "15"],
    words: ["every 1 second", "every 10 seconds", "every 15 seconds"],
  },
  allow_spectating: {
    noun: "spectators",
    values: ["false", "true"],
    words: ["not allowed", "allowed"],
  },
  maximum_players: {
    noun: "most players",
    values: ["80", "150", "200"],
    words: ["80 players", "150 players", "200 players"],
  },
} satisfies Record<string, { noun: string; values: string[]; words: string[] }>;
type Rule = keyof typeof RULES;
const RULE_NAMES = Object.keys(RULES) as Rule[];
const SHARED = ["shared/a.txt", "shared/b.txt"];

function filesOf(model: Model): ConfigFiles {
  const lines = (rules: Rules) =>
    RULE_NAMES.flatMap((rule) => (rules[rule] === undefined ? [] : [`${rule} ${rules[rule]}`]));
  const main = [
    `server_name ${model.name}`,
    ...(model.password === null ? [] : [`server_password ${model.password}`]),
    ...model.rounds.flatMap(({ rules, reads, objects, notes }) => [
      ...Array.from({ length: model.blanks }, () => ""),
      "!map_rotation start",
      ...lines(rules),
      ...(reads === null ? [] : [`import ${reads}`]),
      ...objects.map((object) => `objects_override ${object}`),
      ...notes.map((note) => `# ${note}`),
      "!map_rotation end",
    ]),
  ];
  const shared = Object.entries(model.shared).map(([name, rules]) => [name, file(...lines(rules))]);
  return config(file(...main), Object.fromEntries(shared) as Record<string, string>);
}

function sentence(parts: readonly string[]): string {
  const text = [parts.slice(0, -1).join(", "), ...parts.slice(-1)].filter(Boolean).join(" and ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

function sayRule(rule: Rule, value: string | undefined): string {
  return value === undefined ? "not set" : RULES[rule].words[RULES[rule].values.indexOf(value)]!;
}

function sayRules(before: Rules, after: Rules): readonly string[] {
  return RULE_NAMES.filter((rule) => before[rule] !== after[rule]).map((rule) => {
    const { noun } = RULES[rule];
    const [from, to] = [sayRule(rule, before[rule]), sayRule(rule, after[rule])];
    const isSwitch = ["on", "off"].includes(from) && ["on", "off"].includes(to);
    return isSwitch ? `${noun} turned ${to}` : `${noun} changed from ${from} to ${to}`;
  });
}

function sayLines(before: readonly string[], after: readonly string[], one: string, many: string) {
  const gone = before.filter((line) => !after.includes(line)).length;
  const fresh = after.filter((line) => !before.includes(line)).length;
  const words = (count: number) => (count === 1 ? one : `${count} ${many}`);
  if (gone + fresh === 0) return [];
  if (gone === 0) return [`${words(fresh)} added`];
  if (fresh === 0) return [`${words(gone)} removed`];
  if (gone === fresh) return [`${words(gone)} changed`];
  return [`${words(fresh)} added, ${gone} removed`];
}

/** Everything that has to be told, worked out from the data. Only what moved isn't in it. */
function expected(before: Model, after: Model): readonly string[] {
  const titleOf = ({ rules }: ModelRound, at: number) =>
    `Round ${at + 1}, ${sayRule("map_name", rules.map_name)}`;
  const told: string[] = [];
  for (const [at, now] of after.rounds.entries()) {
    const old = before.rounds.find(({ id }) => id === now.id);
    if (old === undefined) {
      const effective = { ...(now.reads && after.shared[now.reads]), ...now.rules };
      const time = sayRule("round_time_minutes", effective.round_time_minutes);
      const attacker = effective.faction_attacking;
      const facts = [
        ...(effective.round_time_minutes ? [time] : []),
        ...(attacker ? [`${sayRule("faction_attacking", attacker)} attacks`] : []),
      ].join(", ");
      const text = facts && ` ${facts.charAt(0).toUpperCase()}${facts.slice(1)}.`;
      told.push(`${titleOf(now, at)}: New.${text}`);
      continue;
    }

    // What the round itself says, and what it gets from a file that it reads only now or no longer.
    const isRead = old.reads !== now.reads;
    const from = isRead && old.reads ? before.shared[old.reads]! : {};
    const to = isRead && now.reads ? after.shared[now.reads]! : {};
    const [had, has]: [Rules, Rules] = [{ ...old.rules }, { ...now.rules }];
    const moved = new Map<string, string[]>();
    for (const rule of RULE_NAMES) {
      const [first, second] = [had[rule] ?? from[rule], has[rule] ?? to[rule]];
      const isOwn = had[rule] !== has[rule];
      if (first !== undefined && second !== undefined) {
        [had[rule], has[rule]] = [first, second];
        const [source, target] = [
          old.rules[rule] === undefined ? old.reads : null,
          now.rules[rule] === undefined ? now.reads : null,
        ];
        if (first === second && source !== target) {
          const by = target ?? "the round itself";
          moved.set(by, [...(moved.get(by) ?? []), RULES[rule].noun]);
        }
      } else if (!isOwn) {
        delete had[rule];
        delete has[rule];
      }
    }
    const parts = [
      ...sayRules(had, has),
      ...(isRead && now.reads ? [`now reads ${now.reads}`] : []),
      ...(isRead && old.reads ? [`no longer reads ${old.reads}`] : []),
      ...[...moved].map(([by, nouns]) =>
        nouns.length === 1
          ? `${nouns[0]} now set by ${by}`
          : `${nouns.length} rules now set by ${by}`,
      ),
      ...sayLines(old.objects, now.objects, "1 placed object", "placed objects"),
      ...sayLines(old.notes, now.notes, "a comment", "comments"),
    ];
    if (parts.length > 0) told.push(`${titleOf(now, at)}: ${sentence(parts)}`);
  }
  for (const [at, { id, rules }] of before.rounds.entries()) {
    if (after.rounds.some((round) => round.id === id)) continue;
    told.push(`${sayRule("map_name", rules.map_name)}, was round ${at + 1}: Removed.`);
  }

  if (before.name !== after.name) {
    told.push(`Whole server: Server name changed from “${before.name}” to “${after.name}”.`);
  }
  if (before.password !== after.password) {
    const word =
      before.password === null ? "added" : after.password === null ? "removed" : "changed";
    told.push(`Whole server: Join password ${word}.`);
  }

  for (const [name, rules] of Object.entries(after.shared)) {
    const parts = sayRules(before.shared[name]!, rules);
    if (parts.length === 0) continue;
    const readers = after.rounds.flatMap(({ reads }, at) =>
      reads === name ? [String(at + 1)] : [],
    );
    const numbers = [readers.slice(0, -1).join(", "), ...readers.slice(-1)].filter(Boolean);
    const who =
      readers.length === 0
        ? "Nothing reads it."
        : readers.length === 1
          ? `Round ${readers[0]} reads it.`
          : `Rounds ${numbers.join(" and ")} read it.`;
    told.push(`${name}: ${sentence(parts)} ${who}`);
  }
  return told;
}

/** Does something to a config that people do, all with values of their own. */
function edit(model: Model, next: (below: number) => number, step: number): void {
  const pick = <T>(items: readonly T[]): T => items[next(items.length)]!;
  const rule = pick(RULE_NAMES.slice(1));
  const value = () => pick(RULES[rule].values);
  const fresh = (): ModelRound => ({
    id: `new-${step}`,
    rules: { map_name: pick(RULES.map_name.values), round_time_minutes: "20" },
    reads: null,
    objects: [],
    notes: [],
  });
  if (model.rounds.length === 0) model.rounds.push(fresh());
  const at = next(model.rounds.length);
  const round = model.rounds[at]!;
  const isShared = round.reads !== null && model.shared[round.reads]![rule] !== undefined;

  switch (next(13)) {
    case 0:
    case 1:
    case 2:
      if (!isShared) round.rules[rule] = value();
      return;
    case 3:
      delete round.rules[rule];
      return;
    case 4:
      round.rules.map_name = pick(RULES.map_name.values);
      return;
    case 5:
      model.rounds.splice(next(model.rounds.length), 0, ...model.rounds.splice(at, 1));
      return;
    case 6:
      model.rounds.splice(at + 1, 0, structuredClone({ ...round, id: `copy-${step}` }));
      return;
    case 7:
      model.rounds.splice(at, 1);
      return;
    case 8:
      model.rounds.splice(next(model.rounds.length + 1), 0, fresh());
      return;
    case 9:
      round.objects.push(`object ${step}`);
      if (next(2)) round.objects.shift();
      return;
    case 10:
      round.notes.push(`Note ${step}`);
      if (next(2)) round.notes.shift();
      return;
    case 11: {
      // Rules move into a shared file, or the round gets its own ones again.
      const name = pick(SHARED);
      const rules = model.shared[name]!;
      if (round.reads === null) {
        for (const each of Object.keys(rules) as Rule[]) delete round.rules[each];
        round.reads = name;
      } else {
        Object.assign(round.rules, model.shared[round.reads]);
        round.reads = null;
      }
      return;
    }
    default: {
      const name = pick(SHARED);
      const users = model.rounds.filter(({ reads }) => reads === name);
      if (users.every(({ rules }) => rules[rule] === undefined))
        model.shared[name]![rule] = value();
      if (next(3) === 0) model.name = `Server ${step}`;
      if (next(3) === 0) model.password = pick([null, `not-a-real-password-${step}`]);
      model.blanks = next(3);
    }
  }
}

describe("any edits", () => {
  const start = (next: (below: number) => number): Model => ({
    rounds: Array.from({ length: 1 + next(6) }, (_, at) => ({
      id: `old-${at}`,
      rules: {
        map_name: RULES.map_name.values[next(3)]!,
        round_time_minutes: RULES.round_time_minutes.values[next(3)]!,
        friendly_fire: RULES.friendly_fire.values[next(2)]!,
      },
      reads: null,
      objects: [`object old-${at}`],
      notes: [],
    })),
    shared: {
      "shared/a.txt": { wave_spawn_time_seconds: "10", allow_spectating: "true" },
      "shared/b.txt": { wave_spawn_time_seconds: "15", friendly_fire: "true" },
    },
    name: "Friday",
    password: "not-a-real-password-0",
    blanks: 1,
  });
  const MOVED = /^Moved (?:from (\d+) to (\d+)|past other rounds)(?:, | and |\.$)/;
  const withoutMove = ({ title, text }: Change) => {
    const rest = text.replace(MOVED, "");
    return rest && `${title}: ${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
  };

  it("are told completely, and nothing else is", () => {
    const next = numbers(41);
    let count = 0;
    for (let run = 0; run < 1500; run++) {
      const before = start(next);
      const after = structuredClone(before);
      for (let step = 1 + next(6); step > 0; step--) edit(after, next, step);
      const ids = ({ rounds }: Model) => rounds.map(({ id }) => ({ id }));
      const base = { ...openDoc(filesOf(before)), rounds: ids(before) };
      const doc = { ...openDoc(filesOf(after)), rounds: ids(after) };
      const changes = changesBetween(base, doc);
      count += changes.length;

      const isPlain = ({ title }: Change) => title === "event.txt";
      const texts = changes.filter((change) => !isPlain(change)).map(withoutMove);
      expect(texts.filter(Boolean)).toEqual(expected(before, after));
      expect(JSON.stringify(changes)).not.toContain("not-a-real");

      // Taking out the rounds that are said to have moved leaves the others in their old order.
      const moved = new Set<string>();
      for (const { text, round } of changes) {
        const [sentence, from, to] = MOVED.exec(text) ?? [];
        if (sentence === undefined) continue;
        moved.add(round!);
        if (from === undefined) continue;
        expect(from).not.toBe(to);
        expect(before.rounds[Number(from) - 1]!.id).toBe(round);
        expect(after.rounds[Number(to) - 1]!.id).toBe(round);
      }
      const stayed = ({ rounds }: Model, other: Model) =>
        rounds
          .map(({ id }) => id)
          .filter((id) => !moved.has(id) && other.rounds.some((round) => round.id === id));
      expect(stayed(before, after)).toEqual(stayed(after, before));

      // Blank lines are only worth a sentence when nothing else in their file is another one.
      const isSame = base.files.files[0]!.text === doc.files.files[0]!.text;
      const isOther = changes.some((change) => !isPlain(change) && !SHARED.includes(change.title));
      expect(changes.filter(isPlain).map(({ text }) => text)).toEqual(
        isOther || isSame ? [] : ["Only blank lines or spaces changed."],
      );
    }
    expect(count).toBeGreaterThan(3000);
  });

  it("have no more to tell in stored files, which have no ids, when there was only one", () => {
    const next = numbers(23);
    const pick = <T>(items: readonly T[]): T => items[next(items.length)]!;
    let count = 0;
    for (let run = 0; run < 1500; run++) {
      // A few maps, so that most rounds have a twin.
      const maps = Array.from({ length: 1 + next(3) }, () =>
        pick(["Canyon", "Linburg", "Tropics"]),
      );
      const rounds = Array.from({ length: 2 + next(5) }, () => {
        const sides = pick([FARM.slice(3), FORT.slice(3)]);
        const time = `round_time_minutes ${pick([20, 20, 30])}`;
        return round(`map_name ${pick(maps)}`, "game_mode ArmyBattlefield", time, ...sides);
      });
      const doc = openDoc(config(file(...rounds.flatMap((lines) => [...lines, ""]))));
      const { id } = pick(doc.rounds);
      const to = { map: pick(maps), mode: "ArmyBattlefield" };
      const edits = [
        () => swapSides(doc, id),
        () => setRule(doc, id, "round_time_minutes", pick([15, 20, 30])),
        () => moveRound(doc, id, 1 + next(doc.rounds.length)),
        () => duplicateRound(doc, id),
        () => removeRound(doc, id),
        () => addRounds(doc, [to]),
        () => applyChange(doc, id, to),
      ];
      const result = pick(edits)();
      if (result.kind !== "done") continue;
      count++;
      const changes = changesBetween(doc, result.doc);
      const stored = describeChanges(doc.files, result.doc.files);
      expect(stored.length).toBeLessThanOrEqual(changes.length);
    }
    expect(count).toBeGreaterThan(1000);
  });

  it("never leave a summary empty or say something without a meaning", () => {
    const next = numbers(7);
    const secret = "not-a-real-password-1";
    const sample = file(
      `server_admin_password ${secret}`,
      "server_password #not-a-real-password-2",
      ...round(...FARM, "spawn_override A Rifleman 10", "import shared/a.txt"),
      ...round(
        ...FORT,
        "# Spawn A: attackers",
        "spawn_override A Surgeon 2",
        "import shared/b.txt",
      ),
      ...round("map_name Caribbean", "ships_preset 37", "ships_spawn Gunboat 2 British 0"),
    );
    const shared = {
      "shared/a.txt": file("friendly_fire true", "objects_override a", `# ${secret}`),
      "shared/b.txt": file("friendly_fire false", "", "nature_preset rain"),
    };
    const damage = (text: string): string => {
      const lines = text.split("\n");
      const at = next(lines.length);
      const line = lines[at]!;
      const other = lines[next(lines.length)]!;
      const results = [
        () => lines.toSpliced(at, 1),
        () => lines.toSpliced(at, 0, other),
        () => lines.toSpliced(at, 1, other),
        () => lines.toSpliced(at, 0, ""),
        () => lines.with(at, `#${line}`),
        () => lines.with(at, `${line} # note`),
        () => lines.with(at, `${line}\r`),
        () => lines.with(at, `  ${line} `),
        () => lines.with(at, line.toUpperCase()),
        () => lines.with(at, line.replace(/\S+$/, "Whatever")),
        () => lines.with(at, line.replace(" ", "  ")),
      ];
      return results[next(results.length)]!().join("\n");
    };

    let broken = 0;
    for (let run = 0; run < 1000; run++) {
      const before = config(sample, shared);
      const files = before.files.map((each) => ({ ...each }));
      for (let step = 1 + next(4); step > 0; step--) {
        const each = files[next(3) === 0 ? 1 + next(2) : 0]!;
        each.text = damage(each.text);
      }
      const after = { ...before, files };
      if (readConfig(openDoc(after)).broken) broken++;

      const isSame = files.every(({ text }, at) => text === before.files[at]!.text);
      for (const changes of [describeChanges(before, after), describeChanges(after, before)]) {
        expect(changes.length === 0).toBe(isSame);
        for (const { title, text } of changes) {
          expect(title).not.toBe("");
          expect(text).toMatch(/^[A-Z0-9].*\.$/s);
          expect(text).not.toMatch(/undefined|null|NaN|\[object|changed from (.+) to \1[,.]| {2}/);
          expect(title + text).not.toMatch(/not-a-real/i);
        }
      }
    }
    expect(broken).toBeGreaterThan(50);
  });

  it("never hold a secret of either text, wherever somebody wrote it", () => {
    const random = numbers(3);
    for (let run = 0; run < 400; run++) {
      const [before, after] = [secretConfig(random), secretConfig(random)];
      const said = JSON.stringify(describeChanges(before.files, after.files));
      for (const secret of [...before.secrets, ...after.secrets]) {
        expect(said).not.toContain(JSON.stringify(secret).slice(1, -1));
      }
    }
  });

  it("take a few milliseconds for a long rotation", () => {
    const before = openDoc(longSample().files);
    const [main, ...others] = before.files.files;
    const text = main!.text.replaceAll("round_time_minutes 2", "round_time_minutes 3");
    const doc = { ...before, files: { ...before.files, files: [{ ...main!, text }, ...others] } };
    readConfig(before);
    readConfig(doc);
    const started = performance.now();
    expect(changesBetween(before, doc).length).toBeGreaterThan(5);
    expect(performance.now() - started).toBeLessThan(200);
  });
});

describe("a rule that is changed for one round only", () => {
  const rules = file(
    "# For all events",
    "reinforcements_per_faction 300",
    "friendly_fire true",
    "rc delayed 10 broadcast one",
    "rc delayed 20 broadcast two",
    "objects_override a",
    "#damage_split 50",
  );
  const before = config(
    file(...round(...FARM, "import rules.txt"), ...round(...FORT, "import rules.txt")),
    { "rules.txt": rules },
  );
  const only = file(
    ...round(...FARM, "import rules.txt"),
    ...round(...FORT, ...rules.replace("300", "400").trim().split("\n")),
  );

  it("doesn't make the other lines of the shared file new", () => {
    const after = { ...before, files: [{ name: "event.txt", text: only }, before.files[1]!] };
    expect(told(before, after)).toEqual([
      "Round 2, Fort Christina: Reinforcements changed from 300 per side to 400 per side, " +
        "no longer reads rules.txt and 4 rules now set by the round itself.",
    ]);
    // The way back, as when somebody goes back to an earlier version.
    expect(told(after, before)).toEqual([
      "Round 2, Fort Christina: Reinforcements changed from 400 per side to 300 per side, " +
        "now reads rules.txt and 4 rules now set by rules.txt.",
    ]);
  });

  it("still tells what was added or left out on the way", () => {
    const text = only.replace(
      /rc delayed 20 broadcast two\n(?!.*rc delayed 20)/s,
      "rc delayed 30 broadcast three\nrc delayed 40 broadcast four\n# Mine\n",
    );
    const after = { ...before, files: [{ name: "event.txt", text }, before.files[1]!] };
    expect(told(before, after)).toEqual([
      "Round 2, Fort Christina: Reinforcements changed from 300 per side to 400 per side, " +
        "no longer reads rules.txt, 3 rules now set by the round itself, 2 timed commands added and a comment added.",
    ]);
  });
});
