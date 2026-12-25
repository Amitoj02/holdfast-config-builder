// @vitest-environment jsdom
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ConfigFiles } from "../../src/core/files";
import type { ConfigBuilderProps } from "../../src/react/props";
import { prepareBuilderTests, show, type } from "./show-builder";

const SERVER = `server_name Friday
population_low_min_players 30
population_medium_min_players 50
population_high_min_players 100
`;

/** Everything that the panel has a control for on its first page. */
const FULL = `map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
faction_attacking French
faction_defending British
friendly_fire false
friendly_fire_melee_bounce true
wave_spawn_time_seconds 10
reinforcements_per_faction 500
population_verylow_playable false
population_low_playable true
population_medium_playable true
population_high_playable true
spawn_immunity_timer 5
max_player_respawns -1
`;

const round = (lines: string) => `!map_rotation start\n${lines.trim()}\n!map_rotation end\n`;
const without = (setting: string) => FULL.replace(new RegExp(`^${setting} .*\n`, "m"), "");
const withLine = (setting: string, line: string) =>
  FULL.replace(new RegExp(`^${setting} .*$`, "m"), line);

type Shared = readonly [name: string, text: string];

/** Opens the first of these rounds. */
function open(
  rounds: string | readonly string[],
  shared: readonly Shared[] = [],
  props: ConfigBuilderProps = {},
  width?: number,
) {
  const own = typeof rounds === "string" ? [rounds] : rounds;
  const files: ConfigFiles = {
    entry: "friday.txt",
    files: [
      { name: "friday.txt", text: `${SERVER}\n${own.map(round).join("\n")}` },
      ...shared.map(([name, text]) => ({ name, text })),
    ],
  };
  const shown = show({ files, ...props }, width);
  const textOf = (name = "friday.txt") =>
    shown
      .editor()
      .getFiles()
      .files.find((file) => file.name === name)!.text;
  return {
    ...shown,
    textOf,
    /** The values that a setting has in the file, one for each line. */
    linesOf: (setting: string) =>
      textOf()
        .split("\n")
        .filter((line) => line.startsWith(`${setting} `))
        .map((line) => line.slice(setting.length + 1)),
  };
}

const panel = () => within(screen.getByRole("article"));
const button = (name: string | RegExp) => panel().getByRole("button", { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const box = (name: string | RegExp) => panel().getByRole<HTMLInputElement>("textbox", { name });
const toggle = (name: string) => panel().getByRole("switch", { name });
const says = (text: string | RegExp) => expect(panel().getByText(text)).toBeTruthy();
const saysNot = (text: string | RegExp) => expect(panel().queryByText(text)).toBeNull();
const openGroup = (name: RegExp) =>
  fireEvent.click(within(panel().getByRole("heading", { name })).getByRole("button"));

/** Opens a list and gives its options. */
function optionsOf(list: string | RegExp) {
  press(list);
  return screen.getAllByRole("option");
}
function pick(list: string | RegExp, option: string | RegExp) {
  press(list);
  fireEvent.click(screen.getByRole("option", { name: option }));
}
function addRule(name: string | RegExp) {
  press("Add a rule");
  fireEvent.click(screen.getByRole("menuitem", { name }));
}

prepareBuilderTests();

describe("the five things a value can be", () => {
  it("is set: the control has the value, and a change is written into its line", () => {
    const { linesOf } = open(FULL);
    expect(box("Respawn, seconds").value).toBe("10");
    press("More respawn");
    expect(linesOf("wave_spawn_time_seconds")).toEqual(["15"]);
    fireEvent.click(toggle("Friendly fire"));
    expect(linesOf("friendly_fire")).toEqual(["true"]);
  });

  it("is set by a shared file: the row says who else gets it, and a change asks first", () => {
    const { textOf, find } = open(
      [`import event.txt\n${without("round_time_minutes")}`, `import event.txt\n${FULL}`],
      [["event.txt", "maximum_players 150\nround_time_minutes 25\n"]],
    );
    says("Changes here affect round 1 only. Shared rules ask you first.");
    expect(find('[data-field="round_time_minutes"]').textContent).toContain(
      "Shared by rounds 1 and 2 in event.txt",
    );
    press("More round time");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(textOf("event.txt")).toContain("round_time_minutes 25");
  });

  it("is set by a shared file: a number is typed to its end before it asks", () => {
    const { textOf } = open(`import event.txt\n${without("wave_spawn_time_seconds")}`, [
      ["event.txt", "wave_spawn_time_seconds 15\n"],
    ]);
    for (const text of ["2", "25"]) type(box("Respawn, seconds"), text);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(box("Respawn, seconds"), { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: /^Change it in the shared file/ }));
    expect(textOf("event.txt")).toBe("wave_spawn_time_seconds 25\n");
  });

  it("is set by a shared file: every answer can be taken back alone", () => {
    const {
      linesOf,
      textOf,
      button: anyButton,
    } = open(
      [`import event.txt\n${FULL}`, `import event.txt\n${FULL}`],
      [["event.txt", "minimum_players 10\n"]],
    );
    const answer = (name: RegExp) =>
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));
    openGroup(/^Players and balance/);
    press("More fewest players");
    answer(/^Change it in (?:all|both)/);
    expect(textOf("event.txt")).toBe("minimum_players 11\n");
    press("More fewest players");
    answer(/^Change it in round 1 only/);
    expect(linesOf("minimum_players")).toEqual(["12"]);

    fireEvent.click(anyButton(/^Undo: /));
    expect(linesOf("minimum_players")).toEqual([]);
    expect(textOf("event.txt")).toBe("minimum_players 11\n");
  });

  it("is not set: the row says so, and writes the usual value once somebody asks for it", () => {
    const { textOf, linesOf } = open(without("wave_spawn_time_seconds"));
    const before = textOf();
    expect(panel().queryByRole("textbox", { name: "Respawn, seconds" })).toBeNull();
    press("Set it here: Respawn");
    expect(linesOf("wave_spawn_time_seconds")).toHaveLength(1);
    expect(document.activeElement).toBe(box("Respawn, seconds"));
    expect(textOf()).not.toBe(before);
  });

  it("is unknown: a shared file is missing, so nothing can be set and nothing is guessed", () => {
    const { textOf } = open("import event.txt\nmap_name SpanishFarm\ngame_mode ArmyBattlefield");
    const before = textOf();
    says("Some of this round's rules are in event.txt, which isn't here.");
    expect(button("Add the file")).toBeTruthy();
    expect(panel().getAllByText("Not in this file. It may be set in event.txt.").length).toBe(5);
    expect(button(/^Spawning/).textContent).toContain("Not in this file");
    expect(panel().queryByRole("button", { name: /^Set it here/ })).toBeNull();
    expect(panel().queryByRole("switch")).toBeNull();
    expect(button("Swap sides")).toHaveProperty("disabled", true);
    expect(textOf()).toBe(before);
  });

  it.each([
    [
      "wave_spawn_time_seconds 10\nwave_spawn_time_seconds 15",
      "This round sets it twice, to 10 and to 15 seconds. Which one counts is not documented.",
      "Show both lines",
    ],
    [
      "wave_spawn_time_seconds 10 # event",
      "The file says “10 # event”. Whether the server reads past the # is not documented.",
      "Show the line",
    ],
    [
      "wave_spawn_time_seconds soon",
      "The file says “soon”, and the builder can't tell what that means.",
      "Show the line",
    ],
  ])("is unclear: %s", (line, why, way) => {
    const { textOf } = open(withLine("wave_spawn_time_seconds", line));
    const before = textOf();
    says(why);
    expect(panel().queryByRole("group", { name: "Respawn" })).toBeNull();
    press(way);
    expect(textOf()).toBe(before);
  });
});

describe("a round that says nothing", () => {
  it("shows everything as not set, and stays empty", () => {
    const { textOf } = open("# Nothing here yet");
    const before = textOf();
    expect(panel().getByRole("heading", { name: "Map not set" })).toBeTruthy();
    says("This file does not set the map.");
    openGroup(/^Spawning/);
    openGroup(/^Players and balance/);
    expect(panel().getAllByRole("button", { name: /^Set it here/ }).length).toBeGreaterThan(10);
    expect(textOf()).toBe(before);
  });

  it("has a mode and sides to pick instead of a usual one", () => {
    const { linesOf } = open("map_name SpanishFarm");
    pick("Mode: not set", /^Army Battlefield/);
    expect(linesOf("game_mode")).toEqual(["ArmyBattlefield"]);
    pick(/^Not set\s*Attacking/, "Prussia");
    expect(linesOf("faction_attacking")).toEqual(["Prussian"]);
    expect(linesOf("faction_defending")).toEqual([]);
  });
});

describe("names that the builder doesn't know", () => {
  const ODD = `map_name MadeUpValley
game_mode MadeUpMode
round_time_minutes 20
faction_attacking Martian
faction_defending British
spawn_override A Pikeman 12
`;

  it("keeps them, says so, and changes only what somebody picks", () => {
    const { textOf, linesOf } = open(ODD);
    const before = textOf();
    expect(panel().getByRole("heading", { name: "MadeUpValley" })).toBeTruthy();
    says(/This map isn't in the builder's list\./);
    says("This mode isn't in the builder's list. Its name stays exactly as written.");
    press("Mode: MadeUpMode");
    expect(screen.getByRole("option", { selected: true }).textContent).toContain("MadeUpMode");
    expect(
      screen.getByRole("group", {
        name: "The builder doesn't know which modes this map has.",
      }),
    ).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(textOf()).toBe(before);

    press("Swap sides");
    expect(linesOf("faction_attacking")).toEqual(["British"]);
    expect(linesOf("faction_defending")).toEqual(["Martian"]);
    openGroup(/^Class limits/);
    press("More limit for pikeman at spawn a");
    expect(linesOf("spawn_override")).toEqual(["A Pikeman 13"]);
  });

  it("keeps ships that it doesn't know, and ships of a side that isn't in the round", () => {
    const { linesOf } = open(`map_name Caribbean
game_mode NavalBattlefield
faction_attacking British
faction_defending French
ships_spawn Raft 3 French 0
ships_spawn Gunboat 1 Russian 0
`);
    says("Not in the builder's list");
    says(
      /ships for sides that aren't in this round: 1 Gunboat for Russia\. They stay as written\./,
    );
    press("More raft, france");
    expect(linesOf("ships_spawn")).toEqual(["Raft 4 French 0", "Gunboat 1 Russian 0"]);
  });
});

describe("rules that only count while a switch is on or off", () => {
  const BOTH = FULL.replace("friendly_fire false", "friendly_fire false\ndamage_split 50");

  it("are there while they count, and stay in the file while they don't", () => {
    const { linesOf } = open(BOTH);
    says("Teammates can't hurt each other. Blades bounce off.");
    expect(toggle("Blades bounce off teammates").getAttribute("aria-checked")).toBe("true");
    saysNot("Send damage back");
    fireEvent.click(toggle("Friendly fire"));
    says("Teammates can hurt each other. 50% of the damage goes back to whoever dealt it.");
    expect(box("Damage sent back, %").value).toBe("50");
    saysNot("Blades bounce off teammates");
    expect(linesOf("friendly_fire_melee_bounce")).toEqual(["true"]);
  });

  it("have a line in the config that leads to the switch while they don't count", () => {
    const { find } = open(BOTH);
    fireEvent.click(screen.getByRole("button", { name: "View config" }));
    const text = within(screen.getByRole("region", { name: "Config text" }));
    fireEvent.click(text.getByRole("button", { name: /damage_split 50$/ }));
    expect(find('[data-field="friendly_fire"]').contains(document.activeElement)).toBe(true);
  });
});

describe("numbers", () => {
  it("remembers the number behind no time limit, but only for the same round", () => {
    const { linesOf } = open([
      withLine("round_time_minutes", "round_time_minutes 35"),
      withLine("round_time_minutes", "round_time_minutes -1"),
    ]);
    press("No time limit");
    says("The round goes on until one side wins.");
    press("No time limit");
    expect(linesOf("round_time_minutes")).toEqual(["35", "-1"]);

    fireEvent.click(screen.getByRole("button", { name: /^Round 2, / }));
    press("No time limit");
    expect(linesOf("round_time_minutes")).toEqual(["35", "20"]);
  });

  it("leaves a number over the limit as it was typed, and says what is wrong", () => {
    const { linesOf } = open(FULL);
    openGroup(/^Spawning/);
    type(box("Spawn protection, seconds"), "9");
    expect(linesOf("spawn_immunity_timer")).toEqual(["9"]);
    says("Holdfast allows 5 seconds at most");
    expect(box("Spawn protection, seconds").getAttribute("aria-invalid")).toBe("true");
    press("Less spawn protection");
    expect(linesOf("spawn_immunity_timer")).toEqual(["5"]);
  });
});

describe("Ctrl+Z in a number box", () => {
  const EVENT = ["event.txt", "reinforcements_per_faction 750\n"] as const;
  const undoIn = (field: HTMLInputElement, key: object = { ctrlKey: true }) =>
    fireEvent.keyDown(field, { key: "z", ...key });

  it.each([
    ["waits, because it is for other rounds too", "Reinforcements, per side", "750", "800"],
    ["is empty", "Round time, minutes", "20", ""],
    ["is too low", "Round time, minutes", "20", "0"],
  ])("takes back what is typed while it %s, and nothing else", (_, name, before, typed) => {
    const own = `import event.txt\n${without("reinforcements_per_faction")}`;
    const { linesOf, textOf } = open([own, own], [EVENT]);
    press("Swap sides");
    const swapped = textOf();
    for (const key of [{ ctrlKey: true }, { metaKey: true }]) {
      type(box(name), typed);
      undoIn(box(name), key);
      expect(box(name).value).toBe(before);
      expect(textOf()).toBe(swapped);
    }
    fireEvent.blur(box(name));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Now it is the edit before that.
    undoIn(box(name));
    expect(linesOf("faction_attacking")).toEqual(["French", "French"]);
  });
});

describe("the sides", () => {
  it("swaps them when somebody picks the nation of the other side", () => {
    const { linesOf } = open(FULL);
    pick(/^France\s*Attacking/, /^Britain/);
    expect(linesOf("faction_attacking")).toEqual(["British"]);
    expect(linesOf("faction_defending")).toEqual(["French"]);
  });

  it("doesn't offer nations without ships at sea", () => {
    open(`map_name Caribbean
game_mode NavalBattlefield
faction_attacking British
faction_defending Russian
`);
    says("Russia has no ships. Only Britain and France fight at sea.");
    const off = optionsOf(/^Britain\s*Attacking/).filter(
      (option) => option.getAttribute("aria-disabled") === "true",
    );
    expect(off.map((option) => option.textContent)).toEqual(
      expect.arrayContaining(["Prussia", "Russia"]),
    );
  });
});

describe("another mode", () => {
  const message = () => screen.getByRole("button", { name: "Dismiss" }).parentElement!.textContent;
  const CONQUEST = `map_name SpanishFarm
game_mode ArmyConquest
faction_attacking French
faction_defending British
conquest_max_tickets 800
conquest_tickets_per_capture 50
`;

  it("says what was set aside, for how long, and brings it back", () => {
    const { linesOf, textOf } = open(CONQUEST);
    pick("Mode: Army Conquest", /^Army Battlefield/);
    expect(linesOf("conquest_max_tickets")).toEqual([]);
    expect(message()).toContain(
      "Army Battlefield. Ticket rules set aside while this config is open.",
    );
    pick("Mode: Army Battlefield", /^Army Conquest/);
    expect(linesOf("conquest_max_tickets")).toEqual(["800"]);
    expect(textOf()).toContain("conquest_tickets_per_capture 50");
  });

  it("says to check the usual numbers of rules that are new", () => {
    open(FULL);
    pick("Mode: Army Battlefield", /^Army Conquest/);
    expect(message()).toContain(
      "Army Conquest. Check the new ticket rules. Reinforcements set aside while this config is open.",
    );
  });

  it("only offers modes that Holdfast's list has for the map", () => {
    open(FULL);
    press("Mode: Army Battlefield");
    const unfit = screen.getByRole("group", { name: /^Not for Spanish Farm\./ });
    for (const option of within(unfit).getAllByRole("option")) {
      expect(option.getAttribute("aria-disabled")).toBe("true");
    }
  });
});

describe("when a round runs", () => {
  const range = (name: RegExp) =>
    within(
      panel().getByRole("group", { name: "Player ranges in which this round runs" }),
    ).getByRole("button", { name });

  it("shows the four ranges with their numbers", () => {
    const { linesOf } = open(FULL);
    says("Runs with 30 or more players. Otherwise the server skips it.");
    expect(range(/^0–29/).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(range(/^0–29/));
    expect(linesOf("population_verylow_playable")).toEqual(["true"]);
    says("Runs with any number of players.");
  });

  describe("when the config doesn't say where the ranges start", () => {
    const openWith = (server: string) =>
      show({
        files: { entry: "friday.txt", files: [{ name: "friday.txt", text: server + round(FULL) }] },
      });

    it.each([
      ["", "30, 50 and 100 are the usual numbers. This config doesn't set them."],
      [
        "population_low_min_players 20\n",
        "50 and 100 are the usual numbers. This config doesn't set them.",
      ],
      [
        "population_low_min_players 20\npopulation_medium_min_players 60\n",
        "100 is the usual number. This config doesn't set it.",
      ],
    ])("says once that the others are the usual numbers: %j", (server, words) => {
      openWith(server);
      expect(range(/^100\+/)).toBeTruthy();
      says(words);
      expect(
        panel().getByRole("group", { name: /^Player ranges/, description: words }),
      ).toBeTruthy();
    });

    it("goes on saying it when somebody picks a range, which writes no number", () => {
      const { editor } = openWith("");
      fireEvent.click(range(/^0–29/));
      says(/^30, 50 and 100 are the usual numbers\./);
      const [file] = editor().getFiles().files;
      expect(file!.text).not.toContain("_min_players");
    });

    it.each([
      ["set twice", "population_low_min_players 20\npopulation_low_min_players 40\n"],
      ["lower than the one before", "population_high_min_players 40\n"],
      [
        "all zero",
        "population_low_min_players 0\npopulation_medium_min_players 0\npopulation_high_min_players 0\n",
      ],
    ])("shows the names of the ranges instead of numbers that are %s", (_, server) => {
      openWith(server);
      const ranges = panel().getByRole("group", { name: /^Player ranges/, description: "" });
      expect(
        within(ranges)
          .getAllByRole("button")
          .map(({ textContent }) => textContent),
      ).toEqual(["First", "Second", "Third", "Fourth"].map((name) => `${name} rangeplayers`));
      says("Where the ranges start is not clear in the server settings.");
      saysNot(/usual number/);
    });
  });

  it("doesn't talk about usual numbers when the config sets them", () => {
    open(FULL);
    saysNot(/usual number/);
  });

  it("doesn't guess ranges that the file leaves out", () => {
    const { textOf, linesOf } = open(without("population_high_playable"));
    const before = textOf();
    says(/^This file does not set all four ranges/);
    expect(range(/^100\+.*not set/).getAttribute("aria-pressed")).toBe("mixed");
    expect(textOf()).toBe(before);
    fireEvent.click(range(/^100\+/));
    expect(linesOf("population_high_playable")).toEqual(["true"]);
  });

  it("can't set a range that a missing file may set", () => {
    open(`import event.txt\n${without("population_high_playable")}`);
    expect(range(/^100\+.*unknown/)).toHaveProperty("disabled", true);
  });
});

describe("class limits", () => {
  it("call the soldiers of the First World War by their own names", () => {
    open("map_name Foxhole\ngame_mode Offensive\nspawn_override A ArmyLineInfantry 4");
    openGroup(/^Class limits/);
    expect(panel().getAllByText(/Riflemen/).length).toBeGreaterThan(0);
    expect(panel().queryByText(/Riflemans/)).toBeNull();
  });

  it("start with one class, and say who uses the point", () => {
    const { linesOf, textOf } = open(FULL);
    addRule(/^Class limits/);
    press("Add a class limit");
    expect(linesOf("spawn_override")).toEqual(["A Rifleman 4"]);
    expect(textOf()).toContain("# Spawn A: attackers");
    says(/^Only Riflemen can spawn at A now\./);
    press("Line Infantry");
    expect(linesOf("spawn_override")).toEqual(["A Rifleman 4", "A ArmyLineInfantry 100"]);
    press("Add another spawn point");
    expect(textOf()).toContain("# Spawn B: defenders");
  });

  it("doesn't guess who uses a point without a note", () => {
    const { linesOf } = open(`${FULL}spawn_override C Rifleman 8\n`);
    openGroup(/^Class limits/);
    expect(button("Who uses it: not noted")).toBeTruthy();
    press("Add another spawn point");
    expect(panel().getAllByRole("button", { name: "Who uses it: not noted" })).toHaveLength(2);
    expect(linesOf("spawn_override")).toEqual(["C Rifleman 8", "A Rifleman 4"]);
  });

  it("go away with the button for the whole rule, or one by one", () => {
    const { linesOf } = open(`${FULL}spawn_override A Rifleman 8\nspawn_override A Surgeon 2\n`);
    openGroup(/^Class limits/);
    press("Remove the limit for Riflemen at spawn A");
    expect(linesOf("spawn_override")).toEqual(["A Surgeon 2"]);
    press("Remove this rule");
    expect(linesOf("spawn_override")).toEqual([]);
    expect(panel().queryByRole("heading", { name: /^Class limits/ })).toBeNull();
  });
});

describe("rules that people add", () => {
  it.each([
    [/^Sapper supplies/, "Sapper supplies", "sappers_attacking_starting_materials"],
    [/^Melee weapons only/, "Melee weapons only", "melee_weapons_only"],
    [/^Name shown to players/, "Name shown to players", "map_name_override"],
  ])("adds and removes %s", (item, title, setting) => {
    const { linesOf, textOf } = open(FULL);
    const before = textOf();
    addRule(item);
    expect(linesOf(setting)).toHaveLength(1);
    expect(panel().getByRole("heading", { name: title })).toBeTruthy();
    press("Remove this rule");
    expect(textOf()).toBe(before);
  });

  it("doesn't write an empty name", () => {
    const { linesOf } = open(`${FULL}map_name_override Night fight\n`);
    openGroup(/^Name shown to players/);
    const name = box("Name shown to players");
    // Emptied at once, and letter by letter.
    for (const texts of [[""], ["Nig", "N", ""]]) {
      for (const text of texts) type(name, text);
      expect(linesOf("map_name_override")).toEqual(["Night fight"]);
      fireEvent.blur(name);
      expect(box("Name shown to players").value).toBe("Night fight");
    }
    type(box("Name shown to players"), "Dawn fight");
    expect(linesOf("map_name_override")).toEqual(["Dawn fight"]);
  });

  it("can't add one that a missing file may have", () => {
    open(`import event.txt\n${FULL}`);
    press("Add a rule");
    const item = screen.getByRole("menuitem", { name: /^Class limits/ });
    expect(item).toHaveProperty("disabled", true);
    expect(item.textContent).toContain("It may be set in event.txt.");
  });
});

describe("ships", () => {
  const SEA = `map_name Caribbean
game_mode NavalBattlefield
faction_attacking British
faction_defending French
ships_preset 37
ships_spawn Frigate50gun 1 French 4
ships_spawn Frigate50gun 2 French 0
`;

  it("keeps the preset, the colors and lines that stand apart", () => {
    const { linesOf } = open(SEA);
    press("More 50-gun frigate, france, line 1");
    expect(linesOf("ships_spawn")).toEqual(["Frigate50gun 2 French 4", "Frigate50gun 2 French 0"]);
    expect(linesOf("ships_preset")).toEqual(["37"]);
    press("More gunboat, britain");
    expect(linesOf("ships_spawn")).toHaveLength(3);
    expect(linesOf("ships_preset")).toEqual(["37"]);
  });

  it("keep their lines when all of them are taken away, so that they are easy to add again", () => {
    const { linesOf } = open(SEA);
    for (const name of ["line 1", "line 2", "line 2"])
      press(`Less 50-gun frigate, france, ${name}`);
    expect(linesOf("ships_spawn")).toEqual(["Frigate50gun 0 French 4", "Frigate50gun 0 French 0"]);
    panel().getByRole("textbox", { name: /^50-gun frigate, France, line 1$/i });
    press("More 50-gun frigate, france, line 2");
    expect(linesOf("ships_spawn")).toEqual(["Frigate50gun 0 French 4", "Frigate50gun 1 French 0"]);
  });
});

describe("what the builder has no control for", () => {
  const KEPT = `${FULL}objects_override Barrel 1 2 3
objects_override Barrel 1 2 4
made_up_setting 5
#time_hour 8
# Played on Fridays
`;

  it("is one row for each kind, with the way to its lines", () => {
    const { textOf } = open(KEPT);
    const before = textOf();
    openGroup(/^Kept from your file/);
    says("2 placed objects");
    says(
      "The builder has no control for these yet. They stay exactly as written, in the same place.",
    );
    expect(panel().queryByText("objects_override Barrel 1 2 3")).toBeNull();
    says("made_up_setting 5");
    says("Not recognised. It stays exactly as written, in the same place.");
    says("#time_hour 8");
    says("Switched off with a # in front. It stays exactly as written, in the same place.");
    says("# Played on Fridays");
    says("A comment. It stays where it is.");
    press("Show in config: 2 placed objects");
    expect(screen.getAllByText(/objects_override/).length).toBeGreaterThan(0);
    expect(textOf()).toBe(before);
  });
});

describe("the page around the editor", () => {
  it("can say which settings it replaces at every start", () => {
    open(FULL.concat("maximum_players 150\n"), [], { replacedAtStart: ["maximum_players"] });
    openGroup(/^Players and balance/);
    expect(panel().getAllByText("Your host replaces this at every start.")).toHaveLength(1);
    says("Holdfast supports up to 200.");
  });

  it("may not say it, and then the player limit does", () => {
    open(FULL.concat("maximum_players 150\n"));
    openGroup(/^Players and balance/);
    says(
      "Holdfast supports up to 200. Some hosting panels replace this in every round when the server starts.",
    );
  });

  it("can say who else reads a shared file", () => {
    open(`import event.txt\n${FULL}`, [["event.txt", "maximum_players 150\n"]], {
      sharedWith: { "event.txt": ["Weekend"] },
    });
    openGroup(/^Shared rules/);
    says(/Weekend reads it as well\./);
  });
});

describe("when there is no round to show", () => {
  it("leads to the text when the rounds can't be told apart", () => {
    const text = `${SERVER}\n!map_rotation start\nmap_name SpanishFarm\n!map_rotation start\nmap_name Highlands\n!map_rotation end\n`;
    const { editor } = show({
      files: { entry: "friday.txt", files: [{ name: "friday.txt", text }] },
    });
    expect(screen.getByRole("heading", { name: "The rounds can't be told apart" })).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Edit as text" }));
    expect(editor().getFiles().files[0]!.text).toBe(text);
  });

  it("offers a first map", () => {
    show({
      fileActions: true,
      files: { entry: "a.txt", files: [{ name: "a.txt", text: SERVER }] },
    });
    expect(screen.getByRole("heading", { name: "Your rotation is empty" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "See starting points" })).toBeTruthy();
  });
});

describe("a narrow editor", () => {
  it("offers in the round what the row in the list has no room for", () => {
    const { linesOf } = open([FULL, FULL.replace("SpanishFarm", "Highlands")], [], {}, 390);
    fireEvent.click(screen.getByRole("button", { name: /^Round 1, / }));
    press("More for this round");
    expect(screen.getByRole("menuitem", { name: "Move up" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    expect(linesOf("map_name")).toEqual(["Highlands", "SpanishFarm"]);
    press("Duplicate");
    expect(linesOf("map_name")).toEqual(["Highlands", "SpanishFarm", "SpanishFarm"]);
  });
});
