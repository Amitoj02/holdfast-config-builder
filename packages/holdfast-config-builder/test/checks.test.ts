import { describe, expect, it } from "vitest";
import { findProblems } from "../src/core/checks";
import { MAPS as KNOWN_MAPS } from "../src/core/data/generated/maps";
import { NAMES, WITHOUT_ID } from "../src/core/data/generated/names";
import type { ConfigFiles } from "../src/core/files";
import { longSample, PRESETS, sampleConfig } from "../src/core/presets";
import { openDoc, readConfig } from "../src/core/read";
import { withoutSecrets } from "../src/core/secrets";
import type { Doc, Problem } from "../src/core/types";
import { numbers } from "./support/numbers";
import { secretConfig } from "./support/secret-configs";

const file = (...lines: string[]) => lines.map((line) => `${line}\n`).join("");
const round = (...lines: string[]) => ["!map_rotation start", ...lines, "!map_rotation end"];

function open(main: string, shared: Readonly<Record<string, string>> = {}): Doc {
  const others = Object.entries(shared).map(([name, text]) => ({ name, text }));
  return openDoc({ entry: "event.txt", files: [{ name: "event.txt", text: main }, ...others] });
}

const problemsOf = (doc: Doc) => findProblems(readConfig(doc));

/** The problems of one round, with what people read about them. */
function told(...lines: string[]): readonly (readonly string[])[] {
  return problemsOf(open(file(...round(...lines)))).map(({ level, title, why }) => [
    level,
    title,
    why,
  ]);
}

/** Runs the fix of a problem, for every round that reads the same file when it asks. */
function fix(doc: Doc, problem: Problem | undefined): Doc {
  const first = problem?.fix?.run(doc);
  const result = first?.kind === "ask" ? problem?.fix?.run(doc, "everywhere") : first;
  if (result?.kind !== "done") throw new Error(`The fix of ${problem?.id} did nothing.`);
  return result.doc;
}

const textOf = ({ files }: Doc, at = 0) => files.files[at]!.text;
const without = (id: string, problems: readonly Problem[]) =>
  problems.filter((problem) => problem.id !== id).map((problem) => problem.id);

const FARM = [
  "map_name SpanishFarm",
  "game_mode ArmyBattlefield",
  "faction_attacking French",
  "faction_defending British",
];
const SEA = [
  "map_name Caribbean",
  "game_mode NavalBattlefield",
  "faction_attacking French",
  "faction_defending British",
];

describe("problems of a config that is fine", () => {
  it("are none, except that a new file has no admin password yet", () => {
    for (const files of [...PRESETS.map((preset) => preset.files()), longSample().files]) {
      expect(problemsOf(openDoc(files)).map(({ id }) => id)).toEqual(["admin"]);
    }
    expect(told(...FARM)).toEqual([]);
  });

  it("are the one that the sample shows on purpose, and it can be fixed", () => {
    const doc = openDoc(sampleConfig().files);
    const [problem, ...others] = problemsOf(doc);

    expect(problem?.title).toBe("Round 4, Causeways: spawn protection is 8 seconds");
    expect(others.map(({ id }) => id)).toEqual(["admin"]);
    expect(problemsOf(fix(doc, problem)).map(({ id }) => id)).toEqual(["admin"]);
  });
});

describe("the order of the problems", () => {
  it("goes through the rounds and then to the whole server, with what has to be fixed first", () => {
    const never = ["verylow", "low", "medium", "high"].map(
      (range) => `population_${range}_playable false`,
    );
    const text = file(
      "network_broadcast_mode LowBandwidth",
      "made_up_rule 1",
      "#server_admin_password <ADMIN_PASSWORD>",
      ...round(...FARM, ...never, "made_up_rule 2"),
      ...round(...FARM, "spawn_immunity_timer 9", "made_up_rule 3"),
      ...round(...FARM, ...never),
    );
    expect(problemsOf(open(text)).map(({ title }) => title)).toEqual([
      "Round 2, Spanish Farm: spawn protection is 9 seconds",
      "Round 1, Spanish Farm never runs",
      "Round 1, Spanish Farm: one line isn't recognised",
      "Round 2, Spanish Farm: one line isn't recognised",
      "Round 3, Spanish Farm never runs",
      "Network mode LowBandwidth was retired",
      "The admin password is still a placeholder",
      "Whole server: one line isn't recognised",
    ]);
  });
});

describe("problems of a round", () => {
  it("have the values that Holdfast doesn't allow", () => {
    expect(told(...FARM, "spawn_immunity_timer 6")).toEqual([
      [
        "block",
        "Round 1, Spanish Farm: spawn protection is 6 seconds",
        "Holdfast allows 5 seconds at most. What the server does with a higher number is not documented.",
      ],
    ]);
    expect(told(...FARM, "maximum_players 251")).toEqual([
      [
        "block",
        "Round 1, Spanish Farm: 251 players is over the game's limit",
        "Holdfast stops at 250 players.",
      ],
    ]);
    expect(told(...FARM, "maximum_players 250")).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm: 250 players is more than Holdfast supports",
        "Up to 200 is officially supported. Above that, expect the server to struggle.",
      ],
    ]);
    expect(told(...FARM, "maximum_players 200", "spawn_immunity_timer 5")).toEqual([]);
  });

  it("have no map, unless it may be set in a shared file that is missing", () => {
    const [problem, ...others] = problemsOf(
      open(file(...round(...FARM), ...round(...FARM.slice(1)))),
    );
    expect(others).toEqual([]);
    expect(problem).toMatchObject({
      level: "warn",
      title: "Round 2 has no map",
      why: "What the server does with it is not documented. Press Change map to pick one.",
      field: "map_name",
      places: [],
    });
    expect(problem!.round).toBeDefined();

    const main = file(...round("import rules.txt", ...FARM.slice(1)));
    const titles = (shared: Readonly<Record<string, string>>) =>
      problemsOf(open(main, shared)).map(({ title }) => title);
    expect(titles({})).toEqual(["rules.txt is missing"]);
    expect(titles({ "rules.txt": "map_name Linburg\n" })).toEqual([]);
    expect(titles({ "rules.txt": "friendly_fire true\n" })).toEqual(["Round 1 has no map"]);
    // A line that nobody can read is a problem of its own.
    expect(told("map_name", ...FARM.slice(1)).map(([, title]) => title)).toEqual([
      "Round 1: map is not readable",
    ]);
  });

  it("have a side that can't fight at sea", () => {
    expect(
      told(...SEA.slice(0, 2), "faction_attacking Prussian", "faction_defending Russian"),
    ).toEqual([
      [
        "block",
        "Round 1, Caribbean: Prussia has no ships",
        "Only Britain and France fight at sea.",
      ],
      ["block", "Round 1, Caribbean: Russia has no ships", "Only Britain and France fight at sea."],
    ]);
    expect(told(...SEA.slice(0, 2), "faction_attacking Allied").map(([, title]) => title)).toEqual([
      "Round 1, Caribbean: Allied Powers have no ships",
    ]);
    expect(told(...SEA)).toEqual([]);
  });

  it("have ships for a side that has none, in a round at sea", () => {
    const ships = ["ships_preset 37", "ships_spawn Frigate50gun 1 Prussian 0"];
    expect(told(...SEA, ...ships)).toEqual([
      [
        "block",
        "Round 1, Caribbean: there are ships for Prussia",
        "Only Britain and France fight at sea.",
      ],
    ]);
    expect(told(...SEA, "ships_preset 37", "ships_spawn Frigate50gun 1 French 4")).toEqual([]);
    expect(told(...FARM, ...ships)).toEqual([]);
  });

  it("have a side of the other era", () => {
    expect(told(...FARM.slice(0, 3), "faction_defending Central")).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm: Central Powers don't fight in Army Battlefield",
        "The Allied Powers and the Central Powers only fight in Frontlines rounds.",
      ],
    ]);
    const frontlines = [
      "map_name Foxhole",
      "game_mode Offensive",
      "faction_attacking British",
      "faction_defending Central",
    ];
    const problems = problemsOf(open(file("frontlines_mode true", ...round(...frontlines))));
    expect(problems.map(({ title, why }) => [title, why])).toEqual([
      [
        "Round 1, Foxhole: Britain doesn't fight in Offensive",
        "Frontlines rounds are between the Allied Powers and the Central Powers.",
      ],
    ]);
  });

  it("have the list of ships without the line that has to stand above it", () => {
    const [preset, ship] = ["ships_preset 37", "ships_spawn Frigate50gun 1 French 4"];
    const late = [
      "warn",
      "Round 1, Caribbean: the list of ships may not count",
      "Holdfast wants the line ships_preset 37 above the first ship. Write it there under Edit as text.",
    ];
    expect(told(...SEA, ship)).toEqual([late]);
    expect(told(...SEA, ship, preset)).toEqual([late]);
    expect(told(...SEA, preset, ship)).toEqual([]);
    expect(told(...SEA, "import gone.txt", ship).map(([, title]) => title)).toEqual([
      "gone.txt is missing",
    ]);
  });

  it("have a map without the mode, unless the list doesn't know one of them", () => {
    expect(told("map_name SpanishFarm", "game_mode ArmySiege")).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm is not listed for Army Siege",
        "The round may load without working objectives or spawn points.",
      ],
    ]);
    const unlisted = (...lines: string[]) => told(...lines).map(([, title]) => title);
    expect(unlisted("map_name MadeUp", "game_mode ArmySiege")).toEqual([
      "Round 1, MadeUp: MadeUp isn't a map that Holdfast lists",
    ]);
    expect(unlisted("map_name SpanishFarm", "game_mode MadeUp")).toEqual([
      "Round 1, Spanish Farm: MadeUp isn't a mode that Holdfast lists",
    ]);
    expect(unlisted("map_name SpanishFarm", "faction_attacking MadeUp")).toEqual([
      "Round 1, Spanish Farm: MadeUp isn't a side that Holdfast lists",
    ]);
  });

  it("have a round that never runs", () => {
    const ranges = (...on: boolean[]) =>
      ["verylow", "low", "medium", "high"].flatMap((range, at) =>
        on[at] === undefined ? [] : [`population_${range}_playable ${on[at]}`],
      );
    expect(told(...FARM, ...ranges(false, false, false, false))).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm never runs",
        "Every player range is off, so the server skips it. That is fine if you are saving it for later.",
      ],
    ]);
    expect(told(...FARM, ...ranges(false, false, false))).toEqual([]);
    expect(told(...FARM, ...ranges(false, false, false, true))).toEqual([]);
  });

  it("have a spawn point where only one class is left", () => {
    expect(
      told(
        ...FARM,
        "spawn_override A Rifleman 10",
        "spawn_override B Surgeon 2",
        "spawn_override B Guard 9",
      ),
    ).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm: only Riflemen can spawn at A",
        "Your list replaces the classes at spawn A. Add every class that should be able to spawn there.",
      ],
    ]);
    expect(
      told(...FARM, "spawn_override A Rifleman 10", "spawn_override A Surgeon 0"),
    ).toHaveLength(1);
  });

  it("have lines that nobody knows, all in one", () => {
    const [problem, ...others] = problemsOf(
      open(file(...round(...FARM, "made_up_rule 4", "", "150 round_time_minutes"))),
    );
    expect(others).toEqual([]);
    expect(problem).toMatchObject({
      level: "warn",
      title: "Round 1, Spanish Farm: 2 lines aren't recognised",
      why: "They stay exactly as written, in the same place. The builder cannot tell whether the server accepts them.",
      code: ["made_up_rule 4", "150 round_time_minutes"],
      field: "kept",
      places: [
        { file: "event.txt", line: 5 },
        { file: "event.txt", line: 7 },
      ],
    });
    expect(told(...FARM, "made_up_rule 4")).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm: one line isn't recognised",
        "It stays exactly as written, in the same place. The builder cannot tell whether the server accepts it.",
      ],
    ]);
  });

  it("have a title without a map when nobody can tell it", () => {
    expect(told("spawn_immunity_timer 9")[0]![1]).toBe("Round 1: spawn protection is 9 seconds");
  });
});

describe("problems of lines without a control", () => {
  const MARK = "KEPT-VALUE-AAAAAAAAAAAAAAAA";
  /** What the problems other than a missing admin password say, and which lines they are about. */
  const said = (main: readonly string[], shared: Readonly<Record<string, string>> = {}) =>
    problemsOf(open(file(...main), shared)).map(({ level, title, places }) => [
      level,
      title,
      ...places.map(({ line }) => line + 1),
    ]);

  it("are placeholders that the server would take for a password, wherever they stand", () => {
    const one = "a placeholder stands where a password or webhook belongs";
    expect(said(round(...FARM, "rc login <ADMIN_PASSWORD>"))).toEqual([
      ["block", `Round 1, Spanish Farm: ${one}`, 6],
    ]);
    expect(said(round(...FARM, "rc set server_password <SERVER_PASSWORD> # ours"))).toEqual([
      ["block", `Round 1, Spanish Farm: ${one}`, 6],
    ]);
    expect(said(round(...FARM, "server_password <SERVER_PASSWORD>"))).toEqual([
      ["block", `Round 1, Spanish Farm: ${one}`, 6],
      ["warn", "Round 1, Spanish Farm: one line is in the wrong place", 6],
    ]);
    expect(said([...round(...FARM), "server_password <SERVER_PASSWORD>"])).toEqual([
      ["block", `Whole server: ${one}`, 7],
      ["warn", "Whole server: one line is in the wrong place", 7],
    ]);
    expect(
      said(round(...FARM, "import a.txt"), {
        "a.txt": file("rc login <ADMIN_PASSWORD>", "rc login <SERVER_PASSWORD>"),
      }),
    ).toEqual([["block", "a.txt: 2 placeholders stand where passwords or webhooks belong", 1, 2]]);
  });

  it("aren't placeholders on a switched-off line, and no real or kept value", () => {
    for (const line of [
      "#rc login <ADMIN_PASSWORD>",
      "rc login not-a-real-password-1",
      `rc login ${MARK}`,
      "rc broadcast <3 Guards",
    ]) {
      expect(said(round(...FARM, line)), line).toEqual([]);
    }
  });

  it("are a password that is set twice with a placeholder", () => {
    const lines = ["server_password <SERVER_PASSWORD>", "server_password not-a-real-password-1"];
    expect(said([...lines, ...round(...FARM)])).toEqual([
      ["block", "Whole server: a placeholder stands where a password or webhook belongs", 1],
      ["warn", "Join password is set twice", 1, 2],
    ]);
  });

  it("are a note behind the start or the end of a round", () => {
    const [problem, ...others] = problemsOf(
      open(file("!map_rotation start # Friday", ...FARM, "!map_rotation end")),
    );
    expect(others).toEqual([]);
    expect(problem).toMatchObject({
      level: "block",
      title: "Round 1, Spanish Farm: a note stands behind the start or the end of the round",
      why: "Whether the server still sees the round then is not documented. Put the note on a line of its own under Edit as text.",
      help: "edit-text",
      places: [{ file: "event.txt", line: 0 }],
    });
    expect(said(["!map_rotation start // 1", ...FARM, "!map_rotation end # 1"])).toEqual([
      [
        "block",
        "Round 1, Spanish Farm: notes stand behind the start or the end of the round",
        1,
        6,
      ],
    ]);
  });

  it("are lines in the wrong part of the file", () => {
    const main = ["friendly_fire true", ...round(...FARM, "server_name In"), "server_name Late"];
    expect(said(main)).toEqual([
      ["warn", "Round 1, Spanish Farm: one line is in the wrong place", 7],
      ["warn", "Whole server: 2 lines are in the wrong place", 1, 9],
    ]);
    // Somebody opened a shared file by itself.
    expect(said(["friendly_fire true"]).map(([, title]) => title)).toEqual([
      "The rotation is empty",
    ]);
  });

  it("lead into the text where a shared file has the lines, because no row shows them", () => {
    const shared = { "a.txt": file("made_up_rule 1", "server_name In") };
    const problems = problemsOf(open(file(...round(...FARM, "import a.txt")), shared));
    expect(problems.map(({ title, field, places }) => [title, field, places])).toEqual([
      ["a.txt: one line isn't recognised", undefined, [{ file: "a.txt", line: 0 }]],
      ["a.txt: one line is in the wrong place", undefined, [{ file: "a.txt", line: 1 }]],
    ]);
  });

  it("are values that a setting can't have", () => {
    const why = (...lines: string[]) =>
      problemsOf(open(file(...lines, ...round(...FARM)))).map(({ title, why }) => [title, why]);
    const rest = "What the server does with anything else is not documented.";

    expect(why("maximum_queue_size 60")).toEqual([
      [
        "Whole server: one value doesn't fit its setting",
        `maximum_queue_size takes a number from 0 to 50. ${rest}`,
      ],
    ]);
    expect(why("map_voting_max_choices 9", "maximum_queue_size -1")).toEqual([
      [
        "Whole server: 2 values don't fit their settings",
        `“Choices per vote” takes a number from 2 to 4. maximum_queue_size takes a number from 0 to 50. ${rest}`,
      ],
    ]);
    expect(why("maximum_queue_size 50", "map_voting_max_choices 4")).toEqual([]);

    expect(told(...FARM, "time_dynamic perhaps")[0]![2]).toBe(
      `time_dynamic takes true or false. ${rest}`,
    );
    expect(told(...FARM, "time_dynamic TRUE")).toEqual([]);
  });

  it("are settings without a value", () => {
    expect(problemsOf(open(file("server_name", ...round(...FARM))))).toEqual([
      {
        id: "novalue:server",
        level: "warn",
        title: "Whole server: one setting has no value",
        why: "What the server does with it is not documented. Give it a value, or take the line out under Edit as text.",
        code: ["server_name"],
        round: undefined,
        field: "server_name",
        places: [{ file: "event.txt", line: 0 }],
        help: "edit-text",
      },
    ]);
    for (const setting of [
      "server_welcome_message",
      "server_admin_password",
      "server_password",
      "discord_webhook_warning_id",
    ]) {
      const problems = problemsOf(open(file(`${setting} `, ...round(...FARM))));
      expect(problems, setting).toMatchObject([{ id: "novalue:server", field: setting }]);
    }
    for (const [setting, field] of [
      ["map_name_override", "map_name_override"],
      ["game_type", "kept"],
      ["nature_preset", "kept"],
      ["time_hour", "kept"],
      ["rc", "kept"],
    ] as const) {
      const problems = problemsOf(open(file(...round(...FARM, `${setting}\t`))));
      const title = "Round 1, Spanish Farm: one setting has no value";
      expect(problems, setting).toMatchObject([{ title, field }]);
    }

    const [problem, ...others] = problemsOf(
      open(file(...round(...FARM, "map_name_override", "game_type"))),
    );
    expect(problem).toMatchObject({
      title: "Round 1, Spanish Farm: 2 settings have no value",
      why: "What the server does with them is not documented. Give them values, or take the lines out under Edit as text.",
      code: ["map_name_override", "game_type"],
    });
    expect([problem?.field, ...others]).toEqual([undefined]);
    const [shared] = problemsOf(
      open(file(...round("import rules.txt", ...FARM)), { "rules.txt": "map_name_override\n" }),
    );
    expect(shared).toMatchObject({
      title: "rules.txt: one setting has no value",
      places: [{ file: "rules.txt", line: 0 }],
    });
    expect(shared?.field).toBeUndefined();

    // A control that can't read its line says so by itself.
    for (const setting of ["friendly_fire", "round_time_minutes", "spawn_override"]) {
      const kinds = problemsOf(open(file(...round(...FARM, setting)))).map(({ id }) => id);
      expect(kinds, setting).toMatchObject([expect.stringMatching(/^unclear:/)]);
    }
    // What stands behind the name may be the value.
    expect(told(...FARM, "mod_variable_local #1", "wind_strength //5")).toEqual([]);
  });

  it("are values that aren't a number or one of the few words that a setting takes", () => {
    const rest = "What the server does with anything else is not documented.";
    const why = (line: string) => told(...FARM, line).map(([, , why]) => why);
    const triggers = "one of these: none, time_only, percent_only and percent_or_time";
    for (const [setting, takes, wrong, right] of [
      ["all_charge_percent_players_trigger", "a number from 0 to 1", "abc 0,5 50 -0.1", "0 0.25 1"],
      ["all_charge_time_trigger", "a number", "abc 5min", "300 12.5 -1"],
      ["fol_fire_block_duration", "a number", "abc", "5 0.5"],
      ["all_charge_auto_trigger_mode", triggers, "x time", "none TIME_ONLY percent_or_time"],
      ["faction_randomiser", "one of these: both, attacker and defender", "all", "both Attacker"],
    ] as const) {
      for (const value of wrong.split(" ")) {
        const line = `${setting} ${value}`;
        expect(why(line), line).toEqual([`${setting} takes ${takes}. ${rest}`]);
      }
      for (const value of right.split(" ")) expect(why(`${setting} ${value}`), value).toEqual([]);
    }
    const [problem] = problemsOf(open(file("server_platform Playstation", ...round(...FARM))));
    expect(problem).toMatchObject({
      level: "warn",
      title: "Whole server: one value doesn't fit its setting",
      why: `server_platform takes one of these: None, Steam, Xbox and PSN. ${rest}`,
      code: ["server_platform Playstation"],
    });
    // The registry isn't sure about these, so nothing is said about them.
    for (const line of [
      "lobby_override_game_mode Commander",
      "class_system_orders_reinforce attacking",
      "wind_strength strong",
      "weather_preset Fog9",
    ]) {
      expect(why(line), line).toEqual([]);
    }
  });

  it("are words in a line that are outside of limits of their own", () => {
    const rest = "What the server does with anything else is not documented.";
    const why = (...lines: string[]) => told(...FARM, ...lines).map(([, , why]) => why);
    const slot = "artillery_spawn_override takes a number of 0 or more.";
    expect(told(...FARM, "artillery_spawn_override -1 FieldGun")).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm: one value doesn't fit its setting",
        `Where -1 stands, ${slot} ${rest}`,
      ],
    ]);
    expect(why("artillery_spawn_override A FieldGun")).toEqual([`Where A stands, ${slot} ${rest}`]);
    expect(why("artillery_spawn_override 0 FieldGun", "artillery_spawn_override 12 None")).toEqual(
      [],
    );

    const rack = "objects_override WeaponRack 300 2 3 0 900 0 Musket_Charleville";
    const box = "objects_override FirearmAmmoBox 1 2 3 0 90 0 Rifle_Pattern1800Infantry";
    const range = "objects_override takes a number from 0 to 255.";
    expect(why(`${rack} 256 999`)).toEqual([`Where 256 stands, ${range} ${rest}`]);
    expect(why(`${box} 20 -2 1000`, `${rack} 1000`)).toEqual([
      `Where -2 stands, ${range} Where 1000 stands, ${range} ${rest}`,
    ]);
    // Only the words at these places have the limits, and only behind these names.
    expect(why(`${rack} 0`, `${rack} 255`, `${box} 255 0 1`, rack)).toEqual([]);
    expect(why("objects_override Barrel 1 2 3 0 90 0 1 999")).toEqual([]);
  });

  it("never tell a piece of a password", () => {
    const password = "not-a-real password-1";
    const problems = problemsOf(
      open(
        file(
          `server_password ${password}`,
          ...round(...FARM, `artillery_spawn_override ${password}`),
        ),
      ),
    );
    const wrong = problems.find(({ id }) => id.startsWith("value:"));
    expect(wrong?.why).toMatch(/^Where •••••••• stands, artillery_spawn_override takes /);
    expect(JSON.stringify(problems)).not.toMatch(/not-a-real|password-1/);
  });

  it("are settings that stand there more than once and say different things", () => {
    const twice = "Round 1, Spanish Farm: a setting is there more than once";
    expect(said(round(...FARM, "time_hour 8", "wind_strength 1", "time_hour 9"))).toEqual([
      ["warn", twice, 6, 8],
    ]);
    expect(said(round(...FARM, "time_hour 8", "time_hour 8"))).toEqual([]);
    expect(
      said(round(...FARM, "spawn_override A Guard 1", "spawn_override A Guard 2", "rc a", "rc b")),
    ).toEqual([
      ["warn", "Round 1, Spanish Farm: only Guards can spawn at A", 6, 7],
      ["warn", twice, 6, 7],
    ]);
    expect(
      said(round(...FARM, "time_hour 8", "import a.txt"), { "a.txt": "time_hour 9\n" }),
    ).toEqual([["warn", twice, 6, 1]]);
    expect(said(round(...FARM, "import a.txt"), { "a.txt": "time_hour 8\ntime_hour 9\n" })).toEqual(
      [["warn", "a.txt: a setting is there more than once", 1, 2]],
    );
  });

  it("are mods that a round loads and the server doesn't install", () => {
    const load = round(...FARM, "load_mod 11 22", "load_mod_client_only 22");
    expect(said(load)).toEqual([["warn", "Round 1, Spanish Farm: 2 mods aren't installed", 6, 7]]);
    expect(said(["mods_installed 22", ...load])).toEqual([
      ["warn", "Round 1, Spanish Farm: one mod isn't installed", 7],
    ]);
    expect(said(["mods_installed 11", "mods_installed_server_only 22", ...load])).toEqual([]);
    expect(said(["import gone.txt", ...load])).toEqual([["block", "gone.txt is missing", 1]]);
  });

  it("are texts that somebody was meant to replace", () => {
    expect(
      said(["server_intro_title <SERVER_NAME>", "server_name TODO", ...round(...FARM)]),
    ).toEqual([["warn", "Whole server: 2 lines have a placeholder", 1, 2]]);
    expect(said(["server_intro_title <b>Welcome</b>", "# TODO", ...round(...FARM)])).toEqual([]);

    const hasLeftover = (line: string) =>
      problemsOf(open(file(line, ...round(...FARM)))).some(({ id }) => id === "leftover:server");
    for (const line of [
      "server_name <NAME>",
      "server_name Friday at <PLACE_2>",
      "server_welcome_message <MESSAGE> to everyone",
      "rc broadcast <MAP1>",
      ...["TODO", "FIXME", "XXX", "EXAMPLE", "PLACEHOLDER", "(hidden)"].map(
        (word) => `server_name Our ${word}`,
      ),
      ...["CHANGEME", "changeme", "ReplaceMe", "yourvalue"].map((word) => `server_name ${word}`),
      "discord_webhook_warning_tag_admin <USER_ID>",
      // Nothing but a placeholder stands in such brackets where there is no text.
      "map_name <map>",
      "round_time_minutes <minutes>",
      "time_dynamic <on>",
      "load_mod <the mod>",
      "starting_weapons_selection_override <side> Guard 4 2",
      "server_region <your region>",
    ]) {
      expect(hasLeftover(line), line).toBe(true);
    }
    for (const line of [
      // Ordinary words, also in other languages.
      ...["Todo bien", "For example", "placeholder", "xxx", "METHODOLOGY"].map(
        (words) => `server_name ${words}`,
      ),
      // Markup and arrows.
      "server_intro_body <B>Hi</B><BR><color=yellow>all</color> <name>",
      "rc broadcast <3 Guards",
      "server_welcome_message A -> B <- C",
      // What stands there can be meant.
      "discord_webhook_warning_tag_admin <@!123456>",
      "mod_variable Mod:text <b>Hi</b>",
      "mod_variable_local Mod:text <b>Hi</b>",
      "made_up_rule <b>Hi</b>",
      // The server doesn't take a note for the value.
      "time_hour 8 # TODO",
      "time_hour 8 # <from 8 to 9>",
    ]) {
      expect(hasLeftover(line), line).toBe(false);
    }
  });
});

describe("names that Holdfast doesn't list", () => {
  const ONE =
    "The line stays as written. The server may not know this name, so its spelling is worth a look.";
  const MANY =
    "The lines stay as written. The server may not know these names, so their spelling is worth a look.";
  const said = (main: readonly string[], shared: Readonly<Record<string, string>> = {}) =>
    problemsOf(open(file(...main), shared));
  const titles = (main: readonly string[], shared: Readonly<Record<string, string>> = {}) =>
    said(main, shared).map(({ title }) => title);

  it("are one problem, with the way to the control", () => {
    const [problem, ...others] = said(round(...FARM.slice(0, 2), "faction_attacking Frnch"));
    expect(others).toEqual([]);
    expect(problem).toMatchObject({
      level: "warn",
      title: "Round 1, Spanish Farm: Frnch isn't a side that Holdfast lists",
      why: ONE,
      code: ["faction_attacking Frnch"],
      field: "faction_attacking",
      places: [{ file: "event.txt", line: 3 }],
    });
    expect(problem!.round).toBeDefined();
    for (const [main, title, field] of [
      [
        round(...FARM, "spawn_override A Guard 5", "spawn_override A ArmyLineInfantri 40"),
        "Round 1, Spanish Farm: ArmyLineInfantri isn't a class that Holdfast lists",
        "limits",
      ],
      [
        round(...SEA, "ships_preset 37", "ships_spawn Gunbot 2 British 0"),
        "Round 1, Caribbean: Gunbot isn't a ship that Holdfast lists",
        "ships",
      ],
      [
        round(...FARM, "artillery_spawn_override 0 Catapult"),
        "Round 1, Spanish Farm: Catapult isn't a type of artillery that Holdfast lists",
        "kept",
      ],
      [
        round("map_name FortPiere", ...FARM.slice(1)),
        "Round 1, FortPiere: FortPiere isn't a map that Holdfast lists",
        "map_name",
      ],
      [
        round("map_name SpanishFarm", "game_mode ArmySeige"),
        "Round 1, Spanish Farm: ArmySeige isn't a mode that Holdfast lists",
        "game_mode",
      ],
      [
        ["server_region North America", ...round(...FARM)],
        "Whole server: North America isn't a region that Holdfast lists",
        "server_region",
      ],
      [
        ["map_voting_gameplay_modes ArmyBattlefield ArmySeige", ...round(...FARM)],
        "Whole server: ArmySeige isn't a mode that Holdfast lists",
        "kept",
      ],
    ] as const) {
      expect(
        said(main).map((problem) => [problem.title, problem.field]),
        title,
      ).toEqual([[title, field]]);
    }
    // The switch for voting writes the list of the modes that the rounds have.
    expect(
      said([
        "map_voting_gameplay_modes ArmySeige",
        ...round("map_name Linburg", "game_mode ArmySeige"),
      ]).map(({ field }) => field),
    ).toEqual(["game_mode", "map_voting_enabled"]);
  });

  it("are one problem for each round and for the whole server, however many there are", () => {
    const problems = said([
      "server_region mars",
      "map_voting_gameplay_modes ArmySeige",
      ...round("map_name SpanishFarm", "game_mode ArmySeige", "faction_attacking Frnch"),
      ...round(...FARM, "starting_weapons_selection_override French Grenadir 4 2"),
      ...round(...FARM, "faction_attacking French;", "faction_defending Brtish"),
    ]);
    expect(problems.map(({ title, why, field }) => [title, why, field])).toEqual([
      [
        "Round 1, Spanish Farm: ArmySeige and Frnch aren't names that Holdfast lists",
        MANY,
        undefined,
      ],
      ["Round 2, Spanish Farm: Grenadir isn't a class that Holdfast lists", ONE, "kept"],
      expect.arrayContaining(["Round 3, Spanish Farm: attackers are set twice"]),
      expect.arrayContaining(["Round 3, Spanish Farm: defenders are set twice"]),
      [
        "Round 3, Spanish Farm: French; and Brtish aren't sides that Holdfast lists",
        MANY,
        undefined,
      ],
      ["Whole server: mars and ArmySeige aren't names that Holdfast lists", MANY, undefined],
    ]);
  });

  it("are found in every line that names something", () => {
    const names = (line: string) =>
      titles(round(...FARM, line)).map((title) =>
        title.replace(/^Round 1, Spanish Farm: | that Holdfast lists$/g, ""),
      );
    const both = ["Frnch and Grenadir aren't names"];
    for (const line of [
      "starting_weapons_selection_override Frnch Grenadir 4 2",
      "starting_weapons_bayonet_enabled Frnch Grenadir true",
      "firearm_ammo_override Frnch Grenadir Musket_NewLandPatternBrownBess 2 0 2",
      "weapon_class_ammo_override Frnch Grenadir Musket 2 0 2",
      "SHIPS_SPAWN_DETAIL_OVERRIDE Frigate50gun\tFrnch  Grenadir 200",
    ]) {
      expect(names(line), line).toEqual(both);
    }
    expect(names("ships_health_detail_override Gunbot Frnch 5")).toEqual([
      "Gunbot and Frnch aren't names",
    ]);
    expect(names("fol_class rifelman radius 4")).toEqual(["rifelman isn't a class"]);
    // Nothing is known about the words of these.
    for (const line of ["exclusive_modded_uniforms british frnch", "nature_preset Moon", "rc x"]) {
      expect(names(line), line).toEqual([]);
    }
  });

  it("belong to a shared file, where the way to them is the text", () => {
    const problems = said([...round(...FARM, "import a.txt"), ...round(...FARM, "import a.txt")], {
      "a.txt": file("# Classes", "spawn_override A Guard 5", "spawn_override A Grenadir 5"),
    });
    expect(problems).toMatchObject([
      {
        title: "a.txt: Grenadir isn't a class that Holdfast lists",
        why: ONE,
        places: [{ file: "a.txt", line: 2 }],
      },
    ]);
    expect(problems[0]!.field).toBeUndefined();
    expect(problems[0]!.round).toBeUndefined();
  });

  it("aren't names that the registry has anywhere, in any letter case", () => {
    const listed = [...KNOWN_MAPS, ...Object.values(NAMES).flat()].map(({ id }) => id);
    expect(listed).toEqual(
      // Official maps that the editor doesn't offer, a mode under its old name, and an old map.
      expect.arrayContaining(["DrillGrounds", "FrontlinesOffensive", "GrassyPlains", "Mortar"]),
    );
    // Real things for which nobody has published the name in config files.
    const real = WITHOUT_ID.map(({ name }) => name);
    expect(real).toEqual(expect.arrayContaining(["Boston", "Bunker Hill"]));
    const names = [...listed, ...listed.map((name) => name.toLowerCase()), ...real];
    const lines = names.flatMap((name) => [
      `map_name ${name}`,
      `faction_attacking ${name}`,
      `spawn_override A ${name.replaceAll(" ", "")} 5`,
    ]);
    const isUnlisted = ({ id }: Problem) => id.startsWith("unlisted:");
    expect(lines.filter((line) => said(round(line)).some(isUnlisted))).toEqual([]);
  });

  it("can be maps and modes of a mod, and nothing else then", () => {
    const main = round("map_name MoonBase", "game_mode ZombieHorde", "faction_attacking Frnch");
    const modes = "map_voting_gameplay_modes ZombieHorde";
    const side = "Round 1, MoonBase: Frnch isn't a side that Holdfast lists";
    expect(titles([modes, ...main])).toEqual([
      "Round 1, MoonBase: MoonBase, ZombieHorde and Frnch aren't names that Holdfast lists",
      "Whole server: ZombieHorde isn't a mode that Holdfast lists",
    ]);
    for (const line of ["mods_installed 11", "mods_installed_server_only 11", "LOAD_MOD 11"]) {
      expect(titles([line, modes, ...main]), line).toContain(side);
      expect(titles([line, modes, ...main]).join("\n"), line).not.toMatch(/MoonBase,|a mode that/);
    }
    // The shared file that isn't there may load one.
    expect(titles([modes, "import mods.txt", ...main])).toEqual(["mods.txt is missing", side]);
    // One that is switched off brings nothing.
    expect(
      titles(["# mods_installed 11", ...round("map_name MoonBase", ...FARM.slice(1))]),
    ).toEqual(["Round 1, MoonBase: MoonBase isn't a map that Holdfast lists"]);
  });

  it("are told apart from names that only the game shows, and from placeholders", () => {
    const [problem, ...others] = said(
      round(...SEA, "ships_preset 37", "ships_spawn Gunboat 2 Britain 0"),
    );
    expect(others).toEqual([]);
    expect(problem).toMatchObject({
      title: "Round 1, Caribbean: Britain isn't a side that Holdfast lists",
      why: `In config files, Britain is British. ${ONE}`,
    });
    // The problem of the round has a button that writes the right name.
    expect(titles(round("map_name Spanish Farm", ...FARM.slice(1)))).toEqual([
      "Round 1, Spanish Farm: Spanish Farm has another name in config files",
    ]);
    for (const side of ["<YOUR_SIDE>", "<side>", "ChangeMe"]) {
      expect(titles(round(...FARM.slice(0, 2), `faction_attacking ${side}`)), side).toEqual([
        "Round 1, Spanish Farm: one line has a placeholder",
      ]);
    }
  });

  it("never tell a piece of a password", () => {
    const password = "not-a-real password-1";
    const problems = said([
      `server_password ${password}`,
      ...round(...FARM, `starting_weapons_selection_override Frnch ${password}`),
      ...round(...FARM.slice(0, 2), `faction_attacking ${password}`),
    ]);
    expect(problems).toMatchObject([
      { title: "Round 1, Spanish Farm: Frnch and •••••••• aren't names that Holdfast lists" },
      { title: "Round 2, Spanish Farm: •••••••• isn't a side that Holdfast lists" },
    ]);
    expect(JSON.stringify(problems)).not.toMatch(/not-a-real|password-1/);
  });
});

describe("values that nobody can be sure about", () => {
  it("only say so", () => {
    expect(told(...FARM, "spawn_immunity_timer 9", "spawn_immunity_timer 10")).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm: spawn protection is set twice",
        "This round sets it twice, to 9 and to 10 seconds. Which one counts is not documented. Both lines stay exactly as written.",
      ],
    ]);
    expect(told(...FARM, "maximum_players 300 # event")).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm: “Most players” is followed by a note",
        "The file says “300 # event”. Whether the server reads past the # is not documented. The line stays exactly as written.",
      ],
    ]);
    expect(told(...FARM, "friendly_fire perhaps")).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm: friendly fire is not readable",
        "The file says “perhaps”, and the builder can't tell what that means. The line stays exactly as written.",
      ],
    ]);
    expect(
      told(...FARM.slice(0, 3), "faction_defending French", "faction_defending British"),
    ).toEqual([
      [
        "warn",
        "Round 1, Spanish Farm: defenders are set twice",
        "This round sets it twice, to French and to British. Which one counts is not documented. Both lines stay exactly as written.",
      ],
    ]);
  });

  it("don't lead to any other claim, also not when a shared file is missing", () => {
    const only = (...lines: string[]) =>
      told(...lines).filter(([, title]) => !title!.endsWith(" is missing"));

    expect(only("map_name SpanishFarm", "game_mode ArmySiege", "game_mode ArmySiege")).toHaveLength(
      1,
    );
    expect(only(...SEA.slice(0, 2), "faction_attacking Prussian // no")).toHaveLength(1);
    expect(only("import shared/gone.txt")).toEqual([]);
    expect(only("map_name SpanishFarm", "import shared/gone.txt")).toEqual([]);
  });

  it("are one problem of the shared file, however many rounds read it", () => {
    const rounds = [round(...FARM, "import a.txt"), round(...SEA, "import a.txt")].flat();
    const problems = problemsOf(
      open(file(...rounds), { "a.txt": file("friendly_fire maybe", "made_up_rule 1") }),
    );
    expect(problems.map(({ title }) => title)).toEqual([
      "a.txt: friendly fire is not readable",
      "Sea and land battles are mixed",
      "a.txt: one line isn't recognised",
    ]);
  });

  it("belong to the round when it imports the same file twice", () => {
    const [problem] = problemsOf(
      open(file(...round(...FARM, "import a.txt", "import a.txt")), {
        "a.txt": file("friendly_fire true", "made_up_rule 1"),
      }),
    ).filter(({ field }) => field === "friendly_fire");
    expect(problem?.title).toBe("Round 1, Spanish Farm: friendly fire is set twice");
    expect(problem?.why).toBe(
      "This round reads a.txt twice. Remove the extra line under Edit as text. Both lines stay exactly as written.",
    );
  });

  it("never show a password", () => {
    const [problem] = problemsOf(
      open(file("server_password not-a-real-password-1 # old", "", ...round(...FARM))),
    );
    expect(problem).toMatchObject({
      title: "Join password is followed by a note",
      field: "server_password",
    });
    expect(JSON.stringify(problem)).not.toContain("not-a-real");
  });
});

describe("problems of the rotation", () => {
  it("have a rotation without rounds", () => {
    expect(problemsOf(open("server_name One\n"))).toMatchObject([
      {
        level: "block",
        title: "The rotation is empty",
        why: "The server needs at least one round to play.",
        help: "add-map",
      },
    ]);
  });

  it("have a player count that no round is for, and let the first one run then", () => {
    const starts = [
      "population_low_min_players 50",
      "population_medium_min_players 100",
      "population_high_min_players 150",
    ];
    const runs = (...on: boolean[]) =>
      ["verylow", "low", "medium", "high"].map(
        (range, at) => `population_${range}_playable ${on[at]}`,
      );
    const text = file(
      ...starts,
      ...round(...FARM, ...runs(false, true, true, false)),
      ...round(...FARM, ...runs(false, false, true, false)),
    );
    const doc = open(text);
    const problems = problemsOf(doc);

    expect(problems.map(({ title }) => title)).toEqual([
      "Nothing can run with fewer than 50 players",
      "Nothing can run with 150 or more players",
    ]);
    expect(problems[0]).toMatchObject({
      level: "warn",
      why: "No round is set to run at that size, so the server has nothing to pick from.",
      fix: { label: "Let round 1 run then" },
    });
    const fixed = fix(doc, problems[0]);
    expect(textOf(fixed)).toBe(text.replace("verylow_playable false", "verylow_playable true"));
    expect(problemsOf(fixed).map(({ id }) => id)).toEqual([problems[1]!.id]);

    // Without one of the numbers nobody knows which player counts a range is for.
    expect(problemsOf(open(text.replace(`${starts[0]}\n`, "")))).toEqual([]);
    // Nor when they don't climb.
    expect(problemsOf(open(text.replace("high_min_players 150", "high_min_players 60")))).toEqual(
      [],
    );
    expect(problemsOf(open(text.replace("population_verylow_playable false\n", "")))).toHaveLength(
      1,
    );
  });

  it("have sea and land battles in one rotation", () => {
    const problems = problemsOf(open(file(...round(...FARM), ...round(...SEA))));
    expect(problems).toMatchObject([
      {
        level: "warn",
        title: "Sea and land battles are mixed",
        why: "Holdfast's support page advises against switching between naval and army modes on one server. It doesn't say why.",
        places: [{ file: "event.txt", line: 8 }],
      },
    ]);
    expect(problemsOf(open(file(...round(...SEA), ...round("map_name SpanishFarm"))))).toEqual([]);
  });
});

describe("problems of the files", () => {
  it("have a shared file that is empty", () => {
    const empty = (...lines: string[]) =>
      problemsOf(open(file(...round(...FARM, ...lines)), { "a.txt": "\n  \n" })).map((problem) => [
        problem.level,
        problem.title,
        problem.why,
      ]);
    expect(empty("import a.txt")).toEqual([
      [
        "block",
        "a.txt is empty",
        "An empty file can't go on the server. Write a rule into it, or take out the line that reads it.",
      ],
    ]);
    expect(empty()).toEqual([
      ["block", "a.txt is empty", "An empty file can't go on the server. Write a rule into it."],
    ]);
  });

  it("lead to the round that reads a shared file, and for the server to the line in the text", () => {
    const leadsTo = (path: string, ...lines: string[]) => {
      const doc = open(file(...lines), { "a.txt": "" });
      return problemsOf(doc).map(({ id, round, field, places }) => {
        expect(round).toBe(field && doc.rounds[0]!.id);
        return [id, field, places.map(({ line }) => lines[line] === `import ${path}`)];
      });
    };
    for (const path of ["a.txt", "A.txt"]) {
      const ids = path === "a.txt" ? ["blank:a.txt"] : ["blank:a.txt", "letters:a.txt"];
      expect(leadsTo(path, ...round(...FARM, `import ${path}`))).toEqual(
        ids.map((id) => [id, "imports", [true]]),
      );
      expect(leadsTo(path, `import ${path}`, ...round(...FARM))).toEqual(
        ids.map((id) => [id, undefined, [true]]),
      );
    }
  });

  it("have a shared file whose name is written in other letters where it is imported", () => {
    const text = file("import ./Shared/A.txt", ...round(...FARM, "import shared/a.TXT  "));
    const doc = open(text, { "shared/a.txt": file("# Ours", "# Rules") });
    const [problem, ...others] = problemsOf(doc);

    expect(others).toEqual([]);
    expect(problem).toMatchObject({
      level: "block",
      title: "shared/a.txt is spelled with other capital letters where it is read",
      why: "Many servers only find a file under its exact name.",
      places: [{ line: 0 }, { line: 6 }],
      fix: { label: "Use the name of the file" },
    });
    const fixed = fix(doc, problem);
    expect(textOf(fixed)).toBe(
      file("import shared/a.txt", ...round(...FARM, "import shared/a.txt  ")),
    );
    expect(problemsOf(fixed)).toEqual([]);
    expect(
      problemsOf(
        open(text.replace("Shared/A", "shared/a").replace("TXT", "txt"), {
          "shared/a.txt": file("# Ours", "# Rules"),
        }),
      ),
    ).toEqual([]);
  });

  it("have a shared file that isn't there", () => {
    const rounds = [
      round(...FARM, "import shared/a.txt"),
      round(...FARM),
      round("import ./shared/a.txt"),
    ];
    const [problem, ...others] = problemsOf(open(file(...rounds.flat())));

    expect(others).toEqual([]);
    expect(problem).toMatchObject({
      level: "block",
      title: "shared/a.txt is missing",
      why: "2 rounds (1 and 3) read rules from it. Without it, nobody can tell what this file would really do, so it can't be exported safely.",
      help: "add-file",
      file: "shared/a.txt",
      field: "imports",
    });
    expect(problemsOf(open(file("import a.txt", ...round(...FARM, "import a.txt"))))[0]!.why).toBe(
      "1 round (1) reads rules from it. The whole server reads settings from it. " +
        "Without it, nobody can tell what this file would really do, so it can't be exported safely.",
    );
  });

  it("have rounds that can't be told apart, and nothing else then", () => {
    const why = (text: string) =>
      `${text} The rounds can't be told apart until that is fixed under Edit as text.`;
    const first = (main: string, shared = {}) => {
      const problems = problemsOf(open(main, shared)).filter(({ help }) => help === "edit-text");
      expect(problems).toHaveLength(1);
      return [problems[0]!.level, problems[0]!.title, problems[0]!.why];
    };
    expect(first("!map_rotation start\nspawn_immunity_timer 9\n")).toEqual([
      "block",
      "A round has no end",
      why("Line 1 starts it, and no !map_rotation end follows."),
    ]);
    expect(first("!map_rotation start\n!map_rotation start\n!map_rotation end\n")).toEqual([
      "block",
      "A round starts inside another one",
      why("Line 2 starts a round before the one above it has its !map_rotation end."),
    ]);
    expect(first("!map_rotation end\n")).toEqual([
      "block",
      "A round ends that never started",
      why("Line 1 says !map_rotation end, and no round is open there."),
    ]);
    const reads = file(...round("import a.txt"));
    expect(first(reads, { "a.txt": "friendly_fire true\nimport a.txt\n" })[1]).toBe(
      "a.txt reads itself",
    );
    expect(first(reads, { "a.txt": "import b.txt\n", "b.txt": "" })[1]).toBe(
      "a.txt reads another shared file",
    );
    expect(first(reads, { "a.txt": "!map_rotation end\n" })[1]).toBe(
      "a.txt starts or ends a round",
    );
  });
});

describe("problems of the whole server", () => {
  const server = (...lines: string[]) => open(file(...lines, "", ...round(...FARM)));

  it("have too many players for the network mode, in any letter case", () => {
    const doc = open(
      file("network_broadcast_mode competitive", ...round(...FARM, "maximum_players 65")),
    );
    expect(problemsOf(doc)).toMatchObject([
      {
        level: "block",
        title: "Round 1, Spanish Farm: 65 players is too many for Competitive network mode",
        why: "That mode is limited to 64 players on the whole server.",
      },
    ]);
  });

  it("have a network mode that was retired, or that nobody knows", () => {
    expect(problemsOf(server("network_broadcast_mode HighAccuracy"))).toMatchObject([
      {
        level: "warn",
        title: "Network mode HighAccuracy was retired",
        why: "Holdfast now has Standard and Competitive. The old value is probably ignored.",
        fix: { label: "Use Standard" },
      },
    ]);
    expect(problemsOf(server("network_broadcast_mode Turbo"))).toMatchObject([
      { title: "Network mode Turbo isn't one that Holdfast lists" },
    ]);
    expect(problemsOf(server("network_broadcast_mode Standard"))).toEqual([]);
    expect(problemsOf(server("server_name One"))).toEqual([]);
  });

  it("have rounds of the other era", () => {
    const offensive = round("map_name Foxhole", "game_mode Offensive");
    const era = (...lines: string[]) =>
      problemsOf(open(file(...lines))).map(({ title, why }) => [title, why]);
    const change =
      "One setting decides the era for all rounds. Change it in Server settings, or give";

    expect(era(...round(...FARM), ...offensive)).toEqual([
      [
        "The server plays Nations at War, and round 2 is for Frontlines",
        `${change} that round another mode.`,
      ],
    ]);
    expect(era("frontlines_mode true", ...round(...FARM), ...offensive, ...round(...FARM))).toEqual(
      [
        [
          "The server plays Frontlines, and rounds 1 and 3 are for Nations at War",
          `${change} those rounds another mode.`,
        ],
      ],
    );
    expect(era("frontlines_mode true", ...offensive)).toEqual([]);
    expect(era("frontlines_mode maybe", ...offensive)).toHaveLength(1);
  });

  it("have a webhook with only one of its two values", () => {
    const id = "discord_webhook_warning_id 123";
    const token = "discord_webhook_warning_token not-a-real-token";
    const titles = (...lines: string[]) => problemsOf(server(...lines)).map(({ title }) => title);

    expect(problemsOf(server(id))).toMatchObject([
      {
        level: "warn",
        title: "The warning webhook has no token",
        why: "The ID and the token belong together, and no message can arrive with only one of them.",
        field: "discord_webhook_warning_token",
        places: [{ line: 0 }],
      },
    ]);
    expect(titles(token, `#${id}`)).toEqual(["The warning webhook has no ID"]);
    expect(titles("discord_webhook_banmute_id KEPT-VALUE-AAAAAAAAAAAAAAAA")).toEqual([
      "The ban and mute webhook has no token",
    ]);
    expect(titles(id, token)).toEqual([]);
    // Nobody knows yet whether the other one is there.
    expect(titles(id, "import gone.txt")).toEqual(["gone.txt is missing"]);
    expect(titles(id, "discord_webhook_warning_token <WEBHOOK_TOKEN>")).toEqual([
      "The warning webhook token is a placeholder",
    ]);
  });

  it("have a password that stands in a public example", () => {
    for (const [setting, name] of [
      ["server_admin_password", "admin password"],
      ["server_password", "join password"],
    ]) {
      for (const password of ["ChangeThisPassword", "defaultAdminPWReplace"]) {
        const problems = problemsOf(server(`${setting} ${password}`));
        expect(problems).toMatchObject([
          {
            level: "warn",
            title: `Everyone can look up this ${name}`,
            why: "It is the one from a public example for Holdfast servers. Type your own in Server settings.",
            field: setting,
            places: [{ line: 0 }],
          },
        ]);
        expect(JSON.stringify(problems)).not.toContain(password);
      }
      expect(problemsOf(server(`${setting} ChangeThisPassword-1`)), setting).toEqual([]);
      const isKnown = ({ id }: Problem) => id.startsWith("known:");
      expect(problemsOf(server(`#${setting} ChangeThisPassword`)).some(isKnown)).toBe(false);
    }
  });

  it("have a placeholder where a password should be", () => {
    const titles = (...lines: string[]) =>
      problemsOf(server(...lines)).map(({ level, title, why }) => [level, title, why]);

    expect(titles("server_admin_password <ADMIN_PASSWORD>")).toEqual([
      [
        "block",
        "The admin password is a placeholder",
        "Everyone can read what stands there. Type a password, or switch the line off.",
      ],
    ]);
    expect(titles("server_password <SERVER_PASSWORD>")).toEqual([
      [
        "block",
        "The join password is a placeholder",
        "Everyone can read what stands there. Type a password, or let anyone join.",
      ],
    ]);
    expect(titles("discord_webhook_warning_id <WEBHOOK_ID>")).toEqual([
      [
        "block",
        "The warning webhook ID is a placeholder",
        "No Discord message can arrive with it. Type the real value, or take the line out.",
      ],
    ]);
    expect(titles("#server_admin_password <ADMIN_PASSWORD>")).toEqual([
      [
        "warn",
        "The admin password is still a placeholder",
        "Its line is switched off, so this file sets no admin password, and a hosting panel may not be able to fill one in. Type it in Server settings, or replace the placeholder on the server.",
      ],
    ]);
    expect(titles("#server_admin_password not-a-real-password-1")).toEqual([
      [
        "warn",
        "The admin password is switched off",
        "Its line is switched off, so this file sets no admin password, and a hosting panel may not be able to fill one in. Type it in Server settings if the server should have one.",
      ],
    ]);
    expect(titles("server_admin_password not-a-real-password-1")).toEqual([]);
    expect(titles("server_admin_password KEPT-VALUE-AAAAAAAAAAAAAAAA")).toEqual([]);
  });

  it("let everybody in while the join password is only a placeholder", () => {
    const notes = (...lines: string[]) => problemsOf(server(...lines));

    expect(notes("#server_password <SERVER_PASSWORD>")).toMatchObject([
      {
        id: "join",
        level: "warn",
        title: "The join password is still a placeholder",
        why: "Its line is switched off, so anyone can join, unless your hosting panel fills one in. If only some people should get in, type it in Server settings or replace the placeholder on the server.",
        field: "server_password",
        places: [{ line: 0 }],
      },
    ]);
    // Holdfast's own pages say to switch the line off for a public server.
    expect(notes("#server_password not-a-real-password-1")).toEqual([]);
    expect(notes("# server_password is changed every Friday")).toEqual([]);
    expect(notes("server_password not-a-real-password-1")).toEqual([]);
    expect(notes("server_name One")).toEqual([]);
  });

  it("send nothing to Discord while a webhook is only a placeholder", () => {
    const notes = (...lines: string[]) =>
      problemsOf(server(...lines)).map(({ id, level, title }) => [id, level, title]);
    const [id, token] = [
      "#discord_webhook_warning_id <WEBHOOK_ID>",
      "#discord_webhook_warning_token <WEBHOOK_TOKEN>",
    ];
    const waiting = [
      "waiting:discord_webhook_warning_id",
      "warn",
      "The warning webhook is still a placeholder",
    ];

    expect(notes(id, token)).toEqual([waiting]);
    expect(notes(id)).toEqual([waiting]);
    expect(notes(token)).toEqual([waiting]);
    expect(notes("#discord_webhook_banmute_token <WEBHOOK_TOKEN>")).toEqual([
      [
        "waiting:discord_webhook_banmute_id",
        "warn",
        "The ban and mute webhook is still a placeholder",
      ],
    ]);
    expect(problemsOf(server(id, token))).toMatchObject([
      {
        why: "It is switched off, so none of its messages can arrive. Type the ID and the token in Server settings, or replace the placeholders on the server.",
        field: "discord_webhook_warning_id",
        places: [{ line: 0 }, { line: 1 }],
      },
    ]);
    // The other half is there, or in the way: then only that is said.
    expect(notes(id, "discord_webhook_warning_token abc-not-real")).toEqual([
      ["half:discord_webhook_warning_id", "warn", "The warning webhook has no ID"],
    ]);
    expect(notes("discord_webhook_warning_id <WEBHOOK_ID>", token)).toEqual([
      [
        "placeholder:discord_webhook_warning_id",
        "block",
        "The warning webhook ID is a placeholder",
      ],
    ]);
    // Switched off with the real values in them, somebody meant it.
    expect(notes("#discord_webhook_warning_id 123", "#discord_webhook_warning_token abc")).toEqual(
      [],
    );
  });

  it("are told about every password and webhook that a draft came back without", () => {
    const doc = server(
      "server_admin_password not-a-real-password-1",
      "server_password not-a-real-password-2",
      "discord_webhook_warning_id 123456789012345678",
      "discord_webhook_warning_token not-a-real-token-1",
      "discord_webhook_banmute_id 123456789012345679",
      "discord_webhook_banmute_token not-a-real-token-2",
    );
    expect(problemsOf(doc)).toEqual([]);

    const back = problemsOf(openDoc(withoutSecrets(doc.files)));
    expect(back.map(({ level, title }) => [level, title])).toEqual([
      ["warn", "The admin password is still a placeholder"],
      ["warn", "The join password is still a placeholder"],
      ["warn", "The warning webhook is still a placeholder"],
      ["warn", "The ban and mute webhook is still a placeholder"],
    ]);
  });

  it("have a line that nobody knows", () => {
    expect(problemsOf(server("made_up_rule 4"))).toMatchObject([
      { id: "unknown:server", title: "Whole server: one line isn't recognised" },
    ]);
  });
});

describe("fixes", () => {
  const cases: readonly (readonly [
    name: string,
    id: string,
    label: string,
    before: string,
    after: string,
  ])[] = [
    [
      "spawn protection",
      "immunity",
      "Set to 5 seconds",
      file(...round(...FARM, "spawn_immunity_timer 9")),
      file(...round(...FARM, "spawn_immunity_timer 5")),
    ],
    [
      "too many players for Competitive",
      "net",
      "Limit to 64 players",
      file("network_broadcast_mode Competitive", ...round(...FARM, "maximum_players 150")),
      file("network_broadcast_mode Competitive", ...round(...FARM, "maximum_players 64")),
    ],
    [
      "too many players for the game",
      "max",
      "Limit to 200 players",
      file(...round(...FARM, "maximum_players 300")),
      file(...round(...FARM, "maximum_players 200")),
    ],
    [
      "a name from the game instead of the one for files",
      "name:map_name",
      "Write SpanishFarm",
      file(...round("map_name Spanish Farm", ...FARM.slice(1))),
      file(...round(...FARM)),
    ],
    [
      "an old network mode",
      "oldnet",
      "Use Standard",
      file("network_broadcast_mode Balanced", ...round(...FARM)),
      file("network_broadcast_mode Standard", ...round(...FARM)),
    ],
    [
      "a placeholder for the admin password",
      "placeholder:server_admin_password",
      "Switch the line off",
      file("server_admin_password <ADMIN_PASSWORD>", ...round(...FARM)),
      file("#server_admin_password <ADMIN_PASSWORD>", ...round(...FARM)),
    ],
    [
      "a placeholder for the join password",
      "placeholder:server_password",
      "Let anyone join",
      file("server_name One", "server_password <SERVER_PASSWORD>", ...round(...FARM)),
      file("server_name One", ...round(...FARM)),
    ],
    [
      "a placeholder for a webhook",
      "placeholder:discord_webhook_banmute_token",
      "Take the line out",
      file("server_name One", "discord_webhook_banmute_token <WEBHOOK_TOKEN>", ...round(...FARM)),
      file("server_name One", ...round(...FARM)),
    ],
  ];

  it.each(cases)("do what they say for %s", (_, id, label, before, after) => {
    const doc = open(before);
    const problems = problemsOf(doc);
    const problem = problems.find((each) => each.id.startsWith(id))!;

    expect(problem.fix!.label).toBe(label);
    const fixed = fix(doc, problem);
    expect(textOf(fixed)).toBe(after);
    expect(without("admin", problemsOf(fixed))).toEqual(without(problem.id, problems));
  });

  it("change a shared file only when that is what people chose", () => {
    const reads = round(...FARM, "import a.txt");
    const doc = open(file(...reads, ...reads), { "a.txt": "spawn_immunity_timer 9\n" });
    const [first, second] = problemsOf(doc);

    expect(first!.fix!.run(doc).kind).toBe("ask");
    const everywhere = fix(doc, first);
    expect(textOf(everywhere, 1)).toBe("spawn_immunity_timer 5\n");
    expect(problemsOf(everywhere)).toEqual([]);

    const here = first!.fix!.run(doc, "here");
    if (here.kind !== "done") throw new Error("Nothing was changed.");
    expect(textOf(here.doc, 1)).toBe("spawn_immunity_timer 9\n");
    expect(problemsOf(here.doc).map(({ id }) => id)).toEqual([second!.id]);
  });
});

describe("a list of problems", () => {
  it("starts with what has to be fixed", () => {
    const levels = problemsOf(
      open(
        file(
          "made_up_rule 4",
          ...round(...FARM, "made_up_rule 5"),
          ...round("map_name Linburg", "maximum_players 900"),
        ),
      ),
    ).map(({ level }) => level);
    expect(levels).toEqual(["block", "warn", "warn"]);
  });

  it("has an id for each that stays while other things are edited", () => {
    const text = file(
      "network_broadcast_mode Balanced",
      ...round(...FARM, "spawn_immunity_timer 9"),
      ...round(...FARM, "spawn_immunity_timer 9", "made_up_rule 1", "friendly_fire what"),
    );
    const doc = open(text);
    const ids = problemsOf(doc).map(({ id }) => id);
    expect(new Set(ids).size).toBe(5);

    const main = text.replace("Balanced", "HighAccuracy").replace("rule 1", "rule 2");
    const files: ConfigFiles = {
      ...doc.files,
      files: [{ name: "event.txt", text: `# Hi\n${main}` }],
    };
    expect(problemsOf({ ...doc, files }).map(({ id }) => id)).toEqual(ids);

    const [first] = problemsOf(doc);
    expect(problemsOf(fix(doc, first)).map(({ id }) => id)).toEqual(
      without(first!.id, problemsOf(doc)),
    );
  });

  it("never holds a secret, wherever somebody wrote it", () => {
    const random = numbers(99);
    for (let run = 0; run < 400; run++) {
      const { files, secrets } = secretConfig(random);
      const said = JSON.stringify(problemsOf(openDoc(files)));
      for (const secret of secrets) expect(said).not.toContain(JSON.stringify(secret).slice(1, -1));
    }
  });

  it("doesn't tell a password that is one of its own words", () => {
    for (const password of ["protection", "seconds", "Holdfast allows"]) {
      const problems = problemsOf(
        open(file(`server_password ${password}`, "", ...round(...FARM, "spawn_immunity_timer 9"))),
      );
      expect(problems).toMatchObject([
        {
          title: "Round 1, Spanish Farm: spawn protection is 9 seconds",
          why: expect.stringMatching(/^Holdfast allows 5 seconds/),
        },
      ]);
    }
  });

  it("takes a few milliseconds for 30 rounds", () => {
    const text = longSample().files.files[0]!.text.replaceAll(
      "!map_rotation end",
      "spawn_override A Rifleman 1\nmade_up_rule 1\nfriendly_fire maybe\n!map_rotation end",
    );
    const config = readConfig(open(text));
    findProblems(config);
    const started = performance.now();
    expect(findProblems(config).length).toBeGreaterThan(60);
    expect(performance.now() - started).toBeLessThan(100);
  });
});
