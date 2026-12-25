import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readConfigFile, toBytes, type ConfigFiles } from "../src/core/files";
import { openDoc, readConfig, sharedFileOf, valueOf } from "../src/core/read";
import type { Config, Round, StructureProblem } from "../src/core/types";

/** A config whose main file is `main.txt`. */
function filesOf(main: string, shared: Record<string, string> = {}): ConfigFiles {
  const files = Object.entries({ "main.txt": main, ...shared });
  return { entry: "main.txt", files: files.map(([name, text]) => ({ name, text })) };
}

function read(main: string, shared?: Record<string, string>): Config {
  return readConfig(openDoc(filesOf(main, shared)));
}

const round = (...lines: string[]) =>
  ["!map_rotation start", ...lines, "!map_rotation end", ""].join("\n");

/** The only round of a file that has these lines in it. */
function readRound(lines: string, shared?: Record<string, string>): Round {
  const { rounds } = read(round(lines), shared);
  expect(rounds).toHaveLength(1);
  return rounds[0]!;
}

const example = (name: string) => readFileSync(new URL(`./files/${name}`, import.meta.url), "utf8");

describe("the bytes of a file", () => {
  it("come back exactly, also when they aren't UTF-8", () => {
    const text = "\uFEFFserver_name Café\r\n";
    const latin = Uint8Array.from("server_name Caf\u00E9\r\n", (letter) => letter.charCodeAt(0));

    for (const bytes of [new TextEncoder().encode(text), latin]) {
      expect(toBytes(readConfigFile("main.txt", bytes))).toEqual(bytes);
    }
    expect(readConfigFile("main.txt", latin)).toMatchObject({ encoding: "latin-1" });
  });

  it("aren't read when they are UTF-16, because no password would be found in them", () => {
    const codes = Array.from("server_password not-a-real-password-1\n", (letter) =>
      letter.charCodeAt(0),
    );
    const [little, big] = [codes.flatMap((code) => [code, 0]), codes.flatMap((code) => [0, code])];

    for (const bytes of [[0xff, 0xfe, ...little], [0xfe, 0xff, ...big], little]) {
      expect(() => readConfigFile("main.txt", Uint8Array.from(bytes))).toThrow(
        "main.txt isn't a plain text file.",
      );
    }
  });
});

describe("opening a config", () => {
  it("gives every round an id that no other config has", () => {
    const docs = [0, 1].map(() => openDoc(filesOf(round("map_name Linburg").repeat(3))));

    expect(new Set(docs.flatMap(({ rounds }) => rounds.map(({ id }) => id))).size).toBe(6);
  });

  it("is called after its file, unless it has a name", () => {
    const files = (entry: string) => ({ entry, files: [{ name: entry, text: "" }] });

    expect(openDoc(files("configs/friday.lineup.TXT"))).toMatchObject({
      name: "friday.lineup",
      isNew: false,
    });
    expect(openDoc(files("main.txt"), { name: "Friday Lineup", isNew: true })).toMatchObject({
      name: "Friday Lineup",
      isNew: true,
    });
  });

  it("needs the main file", () => {
    expect(() => openDoc({ entry: "main.txt", files: [] })).toThrow("main.txt is missing");
  });

  it("takes the first of two files with the same name, so that an edit finds its line", () => {
    const { files } = filesOf(round("import a.txt"), { "a.txt": "\nfriendly_fire true\n" });
    const doc = openDoc({ entry: "main.txt", files: [...files, { name: "a.txt", text: "" }] });

    expect(doc.files.files).toEqual(files);
    expect(readConfig(doc).rounds[0]!.values.friendly_fire).toMatchObject({
      value: true,
      places: [{ file: "a.txt", line: 1 }],
    });
  });

  it("reads the same config only once", () => {
    const doc = openDoc(filesOf(round("map_name Linburg")));

    expect(readConfig(doc)).toBe(readConfig(doc));
    expect(readConfig({ ...doc })).toEqual(readConfig(doc));
  });

  it("works with an empty file", () => {
    expect(read("")).toMatchObject({ rounds: [], serverLines: [], missing: [], broken: null });
  });
});

describe("a whole file", () => {
  const config = read(example("read-community-night.txt"), {
    "shared/event-rules.txt": example("read-event-rules.txt"),
  });
  const [first, second] = config.rounds as [Round, Round];

  it("has its rounds with the comments right above them", () => {
    expect(config.broken).toBeNull();
    expect(config.rounds.map(({ number, from, start, end }) => [number, from, start, end])).toEqual(
      [
        [1, 10, 10, 23],
        [2, 25, 27, 36],
      ],
    );
    expect(first.imports).toEqual(["shared/event-rules.txt"]);
  });

  it("says what is set, by whom and where", () => {
    expect(first.values.round_time_minutes).toEqual({
      state: "set",
      value: 15,
      raw: "15",
      places: [{ file: "main.txt", line: 13 }],
      shared: null,
    });
    expect(first.values.wave_spawn_time_seconds).toEqual({
      state: "set",
      value: 15,
      raw: "15",
      places: [{ file: "shared/event-rules.txt", line: 3 }],
      shared: "shared/event-rules.txt",
    });
    expect(first.values.maximum_players).toEqual({ state: "unset" });
    expect(config.server.server_name).toMatchObject({ value: "Community Night #1 // EU" });
  });

  it("has names in the usual spelling next to the one in the file", () => {
    expect(first.values.faction_attacking).toMatchObject({ value: "French", raw: "french" });
    expect(config.server.network_broadcast_mode).toMatchObject({
      value: "Standard",
      raw: "standard",
    });
  });

  it("keeps the lines without a control where they are", () => {
    expect(first.lines.at(-1)).toMatchObject({
      file: "main.txt",
      line: 22,
      content: { key: "objects_override" },
    });
    expect(config.serverLines.map(({ content }) => content.key)).toContain("server_port");
    expect(config.serverLines).toHaveLength(10);
  });

  it("doesn't guess what lines mean that can be read in two ways", () => {
    expect(second.values.round_time_minutes).toMatchObject({
      state: "unclear",
      reason: "tail",
      raws: ["25 # event"],
    });
    expect(second.values.friendly_fire).toMatchObject({
      state: "unclear",
      reason: "twice",
      raws: ["true", "false"],
    });
  });
});

describe("a round", () => {
  it("starts with the comments directly above it and nothing further up", () => {
    const main = [
      "server_name Friday",
      "# The rotation",
      "",
      "# Round 1",
      "# Bring your friends",
      round("map_name Linburg"),
      "  // Heading",
      "",
      round("map_name Linburg"),
    ].join("\n");

    expect(read(main).rounds.map(({ from, start }) => [from, start])).toEqual([
      [3, 5],
      [11, 11],
    ]);
  });

  it("doesn't take a switched-off setting for the whole server along", () => {
    const { rounds, serverLines, server } = read(
      `#server_password not-a-real-password-1\n# Round 1\n#friendly_fire true\n${round()}`,
    );

    expect(rounds[0]).toMatchObject({ from: 1, start: 3 });
    expect(serverLines).toHaveLength(1);
    expect(server.server_password).toMatchObject({ state: "set", value: "off" });
  });

  it("doesn't take a whole round along that is switched off above it", () => {
    for (const mark of ["#", "# ", "// ", "  ## "]) {
      const off = ["!map_rotation start", "map_name Linburg", "!map_rotation end"];
      const lines = [...off.map((line) => mark + line), "# The farm", round("map_name Canyon")];

      expect(read(lines.join("\n")).rounds).toMatchObject([{ from: 3, start: 4 }]);
    }
    const note = "# See !map_rotation below\n";
    expect(read(note + round("map_name Canyon")).rounds).toMatchObject([{ from: 0 }]);
  });

  it("is found with any line ending and any way to write its marker", () => {
    const main = "\uFEFF!MAP_ROTATION start\r\nmap_name Linburg\r  !map_rotation   End";

    expect(read(main).rounds).toMatchObject([{ start: 0, end: 2, values: { map_name: {} } }]);
  });
});

describe("rounds that can't be told apart", () => {
  const problemOf = (main: string, shared?: Record<string, string>): StructureProblem | null =>
    read(main, shared).broken;
  const inMain = (line: number) => ({ file: "main.txt", line });
  const start = "!map_rotation start\n";
  const end = "!map_rotation end\n";

  it("are a round without an end", () => {
    const { broken, rounds } = read(`${round()}${start}map_name Linburg\nfriendly_fire true`);

    expect(broken).toEqual({ reason: "unclosed", place: inMain(2) });
    expect(rounds[1]).toMatchObject({
      start: 2,
      end: 4,
      values: { friendly_fire: { value: true } },
    });
  });

  it("are a start inside a round", () => {
    const { broken, rounds } = read(
      `${start}map_name Linburg\n# Next\n${start}map_name Canyon\n${end}`,
    );

    expect(broken).toEqual({ reason: "nested", place: inMain(3) });
    expect(rounds.map(({ values }) => valueOf(values.map_name))).toEqual(["Linburg", "Canyon"]);
    expect(rounds.map(({ from, end }) => [from, end])).toEqual([
      [0, 1],
      [2, 5],
    ]);
  });

  it("are an end without a start", () => {
    expect(problemOf(`server_name Friday\n${end}${round()}`)).toEqual({
      reason: "stray-end",
      place: inMain(1),
    });
  });

  it("are told by the first problem in the file", () => {
    expect(problemOf(`${end}${start}${start}`)?.reason).toBe("stray-end");
  });

  it("are a file that imports itself", () => {
    expect(problemOf("import ./MAIN.txt")).toEqual({ reason: "imports-itself", place: inMain(0) });
    expect(problemOf("import a.txt", { "a.txt": "# A\nimport a.txt" })).toEqual({
      reason: "imports-itself",
      place: { file: "a.txt", line: 1 },
    });
  });

  it("are a shared file that imports another, also one that isn't there", () => {
    const place = { file: "a.txt", line: 0 };
    for (const path of ["b.txt", "gone.txt", "main.txt"]) {
      expect(problemOf(round("import a.txt"), { "a.txt": `import ${path}`, "b.txt": "" })).toEqual({
        reason: "imports-another",
        place,
      });
    }
  });

  it("are a shared file with a round in it", () => {
    expect(problemOf("import a.txt", { "a.txt": round("map_name Linburg") })).toEqual({
      reason: "round-in-shared",
      place: { file: "a.txt", line: 0 },
    });
  });

  it("aren't a file that nothing imports", () => {
    expect(problemOf(round(), { "a.txt": start })).toBeNull();
  });
});

describe("a shared file", () => {
  it("is found by its exact name first", () => {
    const files = filesOf("", { "Rules.txt": "a", "rules.txt": "b", "./rules.txt": "c" });
    const found = (path: string) => sharedFileOf(files, path)?.text;

    expect(found("rules.txt")).toBe("b");
    expect(found("Rules.txt")).toBe("a");
    expect(found("./rules.txt")).toBe("c");
  });

  it("is found when the line writes its path in another way", () => {
    const files = filesOf("", { "shared/Rules.txt": "", "events\\late.txt": "" });
    for (const path of ["./shared/Rules.txt", "shared\\Rules.txt", ".\\SHARED/rules.TXT"]) {
      expect(sharedFileOf(files, path)?.name).toBe("shared/Rules.txt");
    }
    expect(sharedFileOf(files, "events/late.txt")?.name).toBe("events\\late.txt");
    expect(sharedFileOf(files, "Rules.txt")).toBeUndefined();
  });

  it("stands in the place of its line", () => {
    const { lines } = readRound("map_name Linburg\nimport a.txt\nfriendly_fire true", {
      "a.txt": "damage_split 50\n# Half",
    });

    expect(lines.map(({ file, line, content }) => [file, line, content.text])).toEqual([
      ["main.txt", 1, "map_name Linburg"],
      ["a.txt", 0, "damage_split 50"],
      ["a.txt", 1, "# Half"],
      ["main.txt", 3, "friendly_fire true"],
    ]);
  });

  it("that is missing makes only its own rounds unknown", () => {
    const main = round("friendly_fire true", "import a.txt") + round("map_name Linburg");
    const { rounds, server, missing } = read(main);

    expect(missing).toEqual(["a.txt"]);
    expect(rounds[0]!.values.friendly_fire.state).toBe("set");
    expect(rounds[0]!.values.damage_split).toEqual({ state: "unknown", missing: ["a.txt"] });
    expect(rounds[0]!.values.limits.state).toBe("unknown");
    expect(rounds[1]!.values.damage_split).toEqual({ state: "unset" });
    expect(server.server_name).toEqual({ state: "unset" });
  });

  it("that is missing for the whole server makes the server's settings unknown", () => {
    const { rounds, server } = read(`#server_password x\nimport a.txt\n${round()}`);

    expect(server.server_name).toEqual({ state: "unknown", missing: ["a.txt"] });
    expect(server.server_password).toEqual({ state: "unknown", missing: ["a.txt"] });
    expect(rounds[0]!.values.map_name).toEqual({ state: "unset" });
  });

  it("is missing once, however many lines import it", () => {
    const main = round("import a.txt") + round("import .\\A.txt", "import b.txt") + "import a.txt";

    expect(read(main).missing).toEqual(["a.txt", "b.txt"]);
  });
});

describe("a value", () => {
  it("is unclear when a round and its shared file both set it", () => {
    const { friendly_fire } = readRound("friendly_fire true\nimport a.txt", {
      "a.txt": "Friendly_Fire true",
    }).values;

    expect(friendly_fire).toEqual({
      state: "unclear",
      reason: "twice",
      raws: ["true", "true"],
      places: [
        { file: "main.txt", line: 1 },
        { file: "a.txt", line: 0 },
      ],
    });
  });

  it("counts only when it is a whole number", () => {
    const timeOf = (text: string) =>
      readRound(`round_time_minutes ${text}`).values.round_time_minutes;

    expect(valueOf(timeOf("-1"))).toBe(-1);
    expect(timeOf("030")).toMatchObject({ value: 30, raw: "030" });
    for (const text of ["", "25.5", "20m", "1e3", "٣", "20 30", "99999999999999999999"]) {
      expect(timeOf(text)).toMatchObject({ state: "unclear", reason: "unreadable", raws: [text] });
    }
  });

  it("is on or off in any letter case, and nothing else", () => {
    const fireOf = (text: string) => readRound(`friendly_fire ${text}`).values.friendly_fire;

    expect(fireOf("TRUE")).toMatchObject({ value: true, raw: "TRUE" });
    expect(valueOf(fireOf("False"))).toBe(false);
    for (const text of ["", "1", "yes", "constructor"]) {
      expect(fireOf(text)).toMatchObject({ state: "unclear", reason: "unreadable" });
    }
  });

  it("stays as it is when nobody knows the map, the mode or the side", () => {
    const { values } = readRound(
      "map_name MadeUpValley\ngame_mode MadeUpMode\nfaction_attacking madeup\nfaction_defending",
    );

    expect(valueOf(values.map_name)).toBe("MadeUpValley");
    expect(valueOf(values.game_mode)).toBe("MadeUpMode");
    expect(valueOf(values.faction_attacking)).toBe("madeup");
    expect(values.faction_defending.state).toBe("unclear");
  });

  it("can be an empty text", () => {
    expect(read("server_welcome_message ").server.server_welcome_message).toMatchObject({
      state: "set",
      value: "",
    });
  });

  it("isn't taken from a place where its setting doesn't belong", () => {
    const { rounds, server, serverLines } = read(
      `friendly_fire true\n${round("server_name Inside")}server_region europe`,
    );

    expect(rounds[0]!.values.friendly_fire).toEqual({ state: "unset" });
    expect(rounds[0]!.lines[0]!.content.key).toBe("server_name");
    expect(server.server_name).toEqual({ state: "unset" });
    expect(server.server_region).toEqual({ state: "unset" });
    expect(serverLines[0]!.content.key).toBe("friendly_fire");
  });

  it("isn't taken from a line that is switched off", () => {
    expect(readRound("# friendly_fire true").values.friendly_fire).toEqual({ state: "unset" });
  });
});

describe("the player ranges", () => {
  const rangesOf = (lines: string, shared?: Record<string, string>) =>
    readRound(lines, shared).values.population;

  it("are only the ones that are set", () => {
    expect(rangesOf("map_name Linburg").state).toBe("unset");
    expect(rangesOf("population_low_playable true\npopulation_high_playable FALSE")).toMatchObject({
      state: "set",
      value: { low: true, high: false },
      places: [{ line: 1 }, { line: 2 }],
    });
  });

  it("are unclear when one of them is", () => {
    const lines = "population_low_playable true\npopulation_high_playable maybe";

    expect(rangesOf(lines)).toMatchObject({
      state: "unclear",
      reason: "unreadable",
      raws: ["maybe"],
      places: [{ line: 2 }],
    });
  });

  it("can come from a shared file in part", () => {
    const lines = "population_low_playable true\nimport a.txt";

    expect(rangesOf(lines, { "a.txt": "population_high_playable true" })).toMatchObject({
      value: { low: true, high: true },
      shared: "a.txt",
    });
    expect(rangesOf(lines)).toMatchObject({ state: "set", value: { low: true } });
  });
});

describe("the ships", () => {
  const shipsOf = (lines: string) => readRound(lines).values.ships;

  it("are one entry for each line, also two for the same ship and side", () => {
    const line = "ships_spawn frigate50GUN 2 british 0";

    expect(
      shipsOf(`ships_preset 37\n${line}\n${line}\nships_spawn MadeUpShip 1 French`),
    ).toMatchObject({
      state: "set",
      value: [
        { ship: "Frigate50gun", count: 2, side: "British", color: 0, place: { line: 2 } },
        { ship: "Frigate50gun", count: 2, side: "British", color: 0, place: { line: 3 } },
        { ship: "MadeUpShip", count: 1, side: "French", color: null, place: { line: 4 } },
      ],
      places: [{ line: 1 }, { line: 2 }, { line: 3 }, { line: 4 }],
    });
  });

  it("are unclear when a line has another form", () => {
    const wrong = "ships_spawn Frigate50gun British 2";

    expect(shipsOf(`ships_spawn Frigate50gun 2 British 0\n${wrong}`)).toMatchObject({
      state: "unclear",
      reason: "unreadable",
      places: [{ line: 2 }],
    });
    for (const value of [
      "Frigate50gun",
      "Frigate50gun 1 British 0 Victory",
      "Frigate50gun 1 British x",
    ]) {
      expect(shipsOf(`ships_spawn ${value}`).state).toBe("unclear");
    }
    expect(shipsOf("ships_spawn Frigate50gun 2 British 0 # big")).toMatchObject({ reason: "tail" });
  });

  it("are unclear with a preset that nobody has documented", () => {
    expect(shipsOf("ships_preset 12")).toMatchObject({ state: "unclear", raws: ["12"] });
    expect(shipsOf("ships_preset 37\nships_preset 37")).toMatchObject({ reason: "twice" });
    expect(shipsOf("ships_preset 37")).toMatchObject({ state: "set", value: [] });
  });
});

describe("the class limits", () => {
  const limitsOf = (...lines: string[]) => valueOf(readRound(lines.join("\n")).values.limits);
  const usersIn = (...lines: string[]) => limitsOf(...lines)?.map(({ usedBy }) => usedBy);

  it("are one entry for each line", () => {
    expect(limitsOf("spawn_override A rifleman 40", "spawn_override K MadeUpClass 0")).toEqual([
      {
        point: "A",
        class: "Rifleman",
        count: 40,
        usedBy: null,
        place: { file: "main.txt", line: 1 },
      },
      {
        point: "K",
        class: "MadeUpClass",
        count: 0,
        usedBy: null,
        place: { file: "main.txt", line: 2 },
      },
    ]);
    expect(readRound("spawn_override A Rifleman").values.limits.state).toBe("unclear");
  });

  it("are one entry for a line that is read twice, because it can only change as one", () => {
    const lines = ["import a.txt", "spawn_override A Guard 1", "import a.txt"].join("\n");
    const { limits } = readRound(lines, { "a.txt": "spawn_override A Surgeon 4\n" }).values;

    expect(limits).toMatchObject({
      value: [{ class: "Surgeon" }, { class: "Guard" }],
      places: [
        { file: "a.txt", line: 0 },
        { file: "main.txt", line: 2 },
      ],
    });
  });

  it("have a side only when the comment right above says so", () => {
    expect(
      usersIn(
        "# Spawn A: attackers",
        "spawn_override A Guard 10",
        "spawn_override A Rifleman 10",
        "spawn_override B Guard 10",
        "# Defenders hold the fort",
        "spawn_override C Guard 10",
      ),
    ).toEqual(["attackers", "attackers", null, "defenders"]);
    expect(usersIn("# Spawn A: attackers", "", "spawn_override A Guard 10")).toEqual([null]);
  });

  it("have the side of their spawn point, wherever they stand", () => {
    const lines = ["# Spawn A: attackers", "spawn_override A Guard 10", "friendly_fire true"];

    expect(usersIn(...lines, "spawn_override A Rifleman 10")).toEqual(["attackers", "attackers"]);
  });

  it("have no side when the comments don't agree", () => {
    const line = "spawn_override A Guard 10";

    expect(usersIn("# Spawn B: attackers", line)).toEqual([null]);
    expect(usersIn("# Attackers, not defenders", line)).toEqual([null]);
    expect(usersIn("# attackers", line, "# defenders", line, "# attackers", line)).toEqual([
      null,
      null,
      null,
    ]);
  });
});

describe("a secret", () => {
  const passwordIn = (main: string) => read(main).server.server_password;

  it("is only told as what is there", () => {
    expect(passwordIn("server_password not-a-real-password-1")).toEqual({
      state: "set",
      value: "typed",
      raw: "",
      places: [{ file: "main.txt", line: 0 }],
      shared: null,
    });
  });

  it("counts as switched off only without a line that is on", () => {
    expect(passwordIn("# server_password one\n#server_password two")).toMatchObject({
      value: "off",
      raw: "",
      places: [{ line: 0 }, { line: 1 }],
    });
    expect(passwordIn("#server_password one\nserver_password two")).toMatchObject({
      value: "typed",
      places: [{ line: 1 }],
    });
    expect(passwordIn("server_name Friday")).toEqual({ state: "unset" });
  });

  it("isn't told when its lines are unclear", () => {
    expect(passwordIn("server_password one\nserver_password two")).toMatchObject({
      reason: "twice",
      raws: ["", ""],
    });
    expect(passwordIn("server_password one #two")).toMatchObject({ reason: "tail", raws: [""] });
  });
});

describe("a long config", () => {
  it("is read again after every key press without a delay", () => {
    const own = Array.from(
      { length: 95 },
      (_, index) => `objects_override Barrel ${index} 0 0 0 0 0`,
    );
    const main = (name: string) =>
      `server_name ${name}\n` +
      round("map_name Linburg", "game_mode ArmyBattlefield", "import a.txt", ...own).repeat(30);
    const shared = { "a.txt": "friendly_fire true\ndamage_split 50\n".repeat(20) };
    const files = filesOf(main("Friday"), shared);
    readConfig(openDoc(files));

    const times = Array.from({ length: 10 }, (_, run) => {
      const typed = { name: "main.txt", text: main(`Friday ${run}`) };
      const before = performance.now();
      const { rounds } = readConfig(openDoc({ ...files, files: [typed, files.files[1]!] }));
      expect(rounds).toHaveLength(30);
      return performance.now() - before;
    });
    // It takes about 2 milliseconds. A busy computer gets some room.
    expect(Math.min(...times)).toBeLessThan(40);
  });
});
