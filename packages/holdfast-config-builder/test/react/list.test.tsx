// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { ConfigFiles } from "../../src/core/files";
import type { ConfigBuilderProps } from "../../src/react/props";
import { prepareBuilderTests, show, type } from "./show-builder";

/** In the order of the file: which of the four player ranges a round runs with. */
type Ranges = readonly [boolean, boolean, boolean, boolean];
const ALWAYS: Ranges = [true, true, true, true];
const LARGE: Ranges = [false, false, true, true];
const NEVER: Ranges = [false, false, false, false];

const ranges = (on: Ranges) =>
  ["verylow", "low", "medium", "high"]
    .map((name, index) => `population_${name}_playable ${on[index]}\n`)
    .join("");
const raw = (lines: string) => `\n!map_rotation start\n${lines}!map_rotation end\n`;
const round = (map: string, on: Ranges = ALWAYS, more = "") =>
  raw(
    `map_name ${map}\ngame_mode ArmyBattlefield\nround_time_minutes 20\nfaction_attacking French\nfaction_defending British\n${ranges(on)}${more}`,
  );
const files = (...parts: string[]): ConfigFiles => ({
  entry: "friday.txt",
  files: [{ name: "friday.txt", text: `server_name Friday\n${parts.join("")}` }],
});
const FOUR = files(
  round("SpanishFarm"),
  round("Highlands"),
  round("FortChristiana"),
  round("Causeways", LARGE),
);

const open = (props: ConfigBuilderProps | ConfigFiles, width?: number) =>
  show("entry" in props ? { files: props } : props, width);
const rows = () => screen.getAllByRole("button", { name: /^Round \d+, / });
const row = (number: number) => screen.getByRole("button", { name: RegExp(`^Round ${number}, `) });
const itemOf = (number: number) => within(row(number).closest("li")!);
const maps = () => rows().map(({ ariaLabel }) => /^Round \d+, (.+?)\. /.exec(ariaLabel!)![1]);
const preview = () => screen.getByRole("group", { name: "Try a player count" });
const answer = () => within(preview()).getByRole("status").textContent;
const box = () => screen.getByRole("textbox", { name: "Number of players to try" });
const expectNoChange = () => screen.getByRole("button", { name: "Nothing to undo" });

prepareBuilderTests();

describe("a round in the list", () => {
  it("says everything that it shows", () => {
    open(files(round("SpanishFarm"), round("Causeways", LARGE, "spawn_immunity_timer 9\n")));
    expect(rows().map(({ ariaLabel }) => ariaLabel)).toEqual([
      "Round 1, Spanish Farm. Army Battlefield, 20 minutes. France attacks, Britain defends. Runs with any number of players.",
      "Round 2, Causeways. Army Battlefield, 20 minutes. France attacks, Britain defends. 50+ players. Has a problem to fix.",
    ]);
    expect(row(1).ariaCurrent).toBe("true");
    expect(row(2).ariaCurrent).toBeNull();
  });

  it("claims nothing about what the file doesn't set", () => {
    open(files(raw("map_name SpanishFarm\n"), raw("game_mode ArmySiege\n")));
    expect(rows().map(({ ariaLabel }) => ariaLabel)).toEqual([
      "Round 1, Spanish Farm. Mode not set, time not set. Attackers not set, defenders not set. Players not set.",
      "Round 2, Map not set. Army Siege, time not set. Attackers not set, defenders not set. Players not set.",
    ]);
    expect(screen.getByText("2 rounds, length unknown")).toBeTruthy();
    expectNoChange();
  });

  it("says unknown when a shared file is missing, and when nobody can tell what a line does", () => {
    const twice =
      "map_name SpanishFarm\nround_time_minutes 10\nround_time_minutes 15\ngame_mode ArmySiege # or not\nfaction_attacking French\nfaction_attacking British\npopulation_low_playable maybe\n";
    open(files(raw(twice), raw("map_name Highlands\nimport rules.txt\n")));
    expect(row(1).ariaLabel).toBe(
      "Round 1, Spanish Farm. Mode unknown, time unknown. Attackers unknown, defenders not set. Players unknown.",
    );
    expect(row(2).ariaLabel).toBe(
      "Round 2, Highlands. Mode unknown, time unknown. Attackers unknown, defenders unknown. Players unknown. Has a problem to fix.",
    );
  });

  it("shows what a shared file sets like everything else", () => {
    const shared = { name: "rules.txt", text: `round_time_minutes 35\n${ranges(LARGE)}` };
    const { files: own } = files(raw("map_name Highlands\nimport rules.txt\n"));
    open({ entry: "friday.txt", files: [...own, shared] });
    expect(row(1).ariaLabel).toContain("35 minutes");
    expect(row(1).ariaLabel).toContain("50+ players");
  });

  it("keeps the names of maps, modes and sides that nobody knows", () => {
    const text =
      "map_name MadeUpValley\ngame_mode SkyWar\nfaction_attacking Martian\nround_time_minutes -1\n";
    open(files(raw(text + ranges(ALWAYS))));
    expect(row(1).ariaLabel).toBe(
      "Round 1, MadeUpValley. SkyWar, no time limit. Martian attacks, defenders not set. Runs with any number of players.",
    );
    expect(screen.getByText("1 round, open-ended")).toBeTruthy();
  });

  it("leads to what has to be fixed", () => {
    open(files(round("SpanishFarm"), round("Highlands", ALWAYS, "spawn_immunity_timer 9\n")));
    fireEvent.click(screen.getByRole("button", { name: "Fix a problem in round 2" }));
    expect(row(2).ariaCurrent).toBe("true");
    const control = document.activeElement!.closest("[data-field]");
    expect(control?.getAttribute("data-field")).toBe("spawn_immunity_timer");
  });
});

describe("trying a number of players", () => {
  it("says which rounds would run, and leads to the rule that skips one", () => {
    const { editor } = open(FOUR);
    expect(answer()).toBe("All 4 rounds can run. ");
    fireEvent.click(screen.getByRole("button", { name: "Try 25 players" }));
    expect(answer()).toBe("3 of 4 rounds can run. Causeways is skipped. ");
    expect(row(4).ariaLabel).toContain("Skipped with 25 players.");
    expect(itemOf(4).getByText("Skipped, needs 50 or more players")).toBeTruthy();

    fireEvent.click(itemOf(4).getByRole("button", { name: /^Skipped, needs / }));
    expect(row(4).ariaCurrent).toBe("true");
    const control = document.activeElement!.closest("[data-field]");
    expect(control?.getAttribute("data-field")).toBe("population");
    expect(editor().getFiles()).toBe(FOUR);
  });

  it("can be typed, and an empty box on the way changes nothing", () => {
    open(FOUR);
    fireEvent.change(box(), { target: { value: "" } });
    expect((box() as HTMLInputElement).value).toBe("");
    expect(answer()).toContain("All 4 rounds");
    fireEvent.change(box(), { target: { value: "2x5" } });
    expect((box() as HTMLInputElement).value).toBe("25");
    expect(answer()).toContain("3 of 4 rounds");
    fireEvent.change(box(), { target: { value: "" } });
    fireEvent.blur(box());
    expect((box() as HTMLInputElement).value).toBe("25");
  });

  it("comes back into an empty box with Ctrl+Z, which undoes nothing else", () => {
    open(FOUR);
    fireEvent.keyDown(row(1), { key: "ArrowDown", altKey: true });
    fireEvent.change(box(), { target: { value: "" } });
    fireEvent.keyDown(box(), { key: "z", ctrlKey: true });
    expect((box() as HTMLInputElement).value).toBe("60");
    expect(maps()[0]).toBe("Highlands");
    fireEvent.keyDown(box(), { key: "z", ctrlKey: true });
    expect(maps()[0]).toBe("Spanish Farm");
  });

  it("can be moved on the scale", () => {
    open(FOUR);
    const slider = screen.getByRole("slider", { name: "Number of players to try" });
    fireEvent.change(slider, { target: { value: "49" } });
    expect(slider.getAttribute("aria-valuetext")).toBe(
      "49 players. 3 of 4 rounds can run. Causeways is skipped.",
    );
  });

  it("has other words when players vote or the order is shuffled", () => {
    const { files: plain } = FOUR;
    const withLine = (line: string) =>
      show({ files: { ...FOUR, files: [{ ...plain[0]!, text: `${line}\n${plain[0]!.text}` }] } });
    const vote = withLine("map_voting_enabled true");
    expect(vote.element.textContent).toContain(
      "Any of the 4 rounds can come up in the vote. Players choose, so the order is open.",
    );
    const shuffled = withLine("map_rotation_start_randomise true");
    expect(shuffled.element.textContent).toContain(
      "All 4 rounds can run. The order is shuffled when the server starts.",
    );
  });

  it("says when nobody can tell", () => {
    open(files(raw("map_name SpanishFarm\n"), raw("map_name Highlands\n")));
    expect(answer()).toBe(
      "Nobody can tell from this file which rounds would run with 60 players. ",
    );
    expect(screen.queryByRole("button", { name: /^Let round 1/ })).toBeNull();
  });

  it("counts only the rounds that it can tell about", () => {
    open(files(round("SpanishFarm"), round("Highlands", NEVER), raw("map_name Causeways\n")));
    expect(answer()).toBe(
      "1 of 3 rounds can run. Highlands is skipped. Nobody can tell about Causeways. ",
    );
    expect(itemOf(2).getByRole("button", { name: "Skipped, never runs" })).toBeTruthy();
  });

  it.each([
    ["are set twice", "population_low_min_players 20\npopulation_low_min_players 40\n"],
    ["don't climb", "population_high_min_players 40\n"],
  ])("promises nothing when the numbers of the ranges %s", (_, numbers) => {
    const { files: own } = files(round("Causeways", LARGE));
    const text = `${numbers}${own[0]!.text}`;
    open({ entry: "friday.txt", files: [{ name: "friday.txt", text }] });
    expect(answer()).toContain("Nobody can tell from this file whether the round would run");
    expect(row(1).ariaLabel).toContain("Players unknown.");
  });

  it("lets round 1 run, and writes only the range that somebody chose", () => {
    const before = files(round("SpanishFarm", LARGE), round("Highlands", LARGE));
    const { editor } = open(before);
    fireEvent.click(screen.getByRole("button", { name: "Try 25 players" }));
    expect(answer()).toBe("Nothing is set to run with 25 players. ");
    fireEvent.click(
      screen.getByRole("button", { name: "Let round 1 run with fewer than 30 players" }),
    );
    expect(answer()).toBe("1 of 2 rounds can run. Highlands is skipped. ");
    expect(editor().getFiles().files[0]!.text).toBe(
      before.files[0]!.text.replace(
        "population_verylow_playable false",
        "population_verylow_playable true",
      ),
    );
  });

  it("asks for a map when there is none", () => {
    open(files());
    expect(answer()).toBe("Add a map to see what would run. ");
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(screen.getByText("Empty")).toBeTruthy();
  });
});

describe("the keyboard", () => {
  it("moves a round, which keeps the focus", () => {
    open(FOUR);
    row(2).focus();
    fireEvent.keyDown(row(2), { key: "ArrowUp", altKey: true });
    expect(maps()).toEqual(["Highlands", "Spanish Farm", "Fort Christina", "Causeways"]);
    expect(document.activeElement).toBe(row(1));
    fireEvent.keyDown(row(1), { key: "ArrowUp", altKey: true });
    expect(document.activeElement).toBe(row(1));
    expect(screen.getByText("Highlands moved to position 1 of 4")).toBeTruthy();
  });

  it("goes through the rounds and shows them", () => {
    open(FOUR);
    row(1).focus();
    fireEvent.keyDown(row(1), { key: "ArrowDown" });
    expect(document.activeElement).toBe(row(2));
    expect(row(2).ariaCurrent).toBe("true");
    fireEvent.keyDown(row(2), { key: "ArrowUp" });
    fireEvent.keyDown(row(1), { key: "ArrowUp" });
    expect(document.activeElement).toBe(row(1));
  });

  it("removes a round and goes on with the next one", () => {
    open(FOUR);
    row(4).focus();
    fireEvent.keyDown(row(4), { key: "Delete" });
    expect(document.activeElement).toBe(row(3));
    row(1).focus();
    fireEvent.keyDown(row(1), { key: "Delete" });
    expect(maps()).toEqual(["Highlands", "Fort Christina"]);
    expect(document.activeElement).toBe(row(1));
  });

  it("removes one round, however long the key is held", () => {
    open(FOUR);
    row(2).focus();
    fireEvent.keyDown(row(2), { key: "Delete" });
    const isLeftToTheBrowser = fireEvent.keyDown(document.activeElement!, {
      key: "Delete",
      repeat: true,
    });
    expect(maps()).toEqual(["Spanish Farm", "Fort Christina", "Causeways"]);
    expect(isLeftToTheBrowser).toBe(false);
  });

  it("keeps the focus on the button that moves a round, until it can't move it any more", () => {
    open(FOUR);
    const down = () => screen.getByRole("button", { name: "Move down (Alt + Down)" });
    down().focus();
    fireEvent.click(down());
    fireEvent.click(down());
    expect(document.activeElement).toBe(down());
    fireEvent.click(down());
    expect(maps().at(-1)).toBe("Spanish Farm");
    expect(document.activeElement).toBe(row(4));
  });
});

describe("dragging a round", () => {
  const HEIGHT = 50;
  // jsdom doesn't lay anything out. Without a height, the pointer is always at the edge that scrolls.
  beforeAll(() => {
    HTMLElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 300, 2_000);
    const place = (name: string, get: (this: HTMLElement) => number) =>
      Object.defineProperty(HTMLElement.prototype, name, { get, configurable: true });
    place("offsetHeight", function () {
      return this.localName === "li" ? HEIGHT : 0;
    });
    place("offsetTop", function () {
      return this.localName === "li" ? [...this.parentElement!.children].indexOf(this) * HEIGHT : 0;
    });
  });

  const grab = (number: number) => {
    const grip = itemOf(number).getByTitle("Drag to reorder");
    fireEvent.pointerDown(grip, { button: 0, pointerId: 1, clientY: 100 });
  };
  const moveTo = (clientY: number, pointerId = 1) =>
    fireEvent.pointerMove(window, { pointerId, clientY });
  const letGo = (clientY: number) => fireEvent.pointerUp(window, { pointerId: 1, clientY });
  /** The numbers that people see, in the order of the file. */
  const numbers = () =>
    rows().map((row) => within(row.closest("li")!).getByText(/^\d+$/).textContent);

  it("shows the new numbers on the way and changes the file at the end", async () => {
    const { editor } = open(FOUR);
    grab(1);
    moveTo(100 + 2.2 * HEIGHT);
    await waitFor(() => expect(numbers()).toEqual(["3", "1", "2", "4"]));
    expect(editor().getFiles()).toBe(FOUR);
    letGo(100 + 2.2 * HEIGHT);
    expect(maps()).toEqual(["Highlands", "Fort Christina", "Spanish Farm", "Causeways"]);
    expect(numbers()).toEqual(["1", "2", "3", "4"]);
    // Ctrl+Z works right away, because the focus is in the editor.
    expect(document.activeElement).toBe(row(3));
    fireEvent.keyDown(document.activeElement!, { key: "z", ctrlKey: true });
    expect(editor().getFiles()).toBe(FOUR);
  });

  it("has the focus afterwards, but not the outline that is for the keyboard", () => {
    open(FOUR);
    const focus = vi.spyOn(row(2), "focus");
    grab(2);
    letGo(100);
    expect(document.activeElement).toBe(row(2));
    expect(focus.mock.calls.every(([options]) => options?.focusVisible === false)).toBe(true);
  });

  it("lands where it was let go, even when the screen hasn't caught up", () => {
    open(FOUR);
    grab(4);
    letGo(100 - 9 * HEIGHT);
    expect(maps()[0]).toBe("Causeways");
  });

  it("ends with Escape, which does nothing else", async () => {
    const { editor } = open(FOUR);
    fireEvent.click(screen.getByRole("button", { name: "View config" }));
    grab(1);
    moveTo(100 + 2.2 * HEIGHT);
    await waitFor(() => expect(numbers()[0]).toBe("3"));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(numbers()).toEqual(["1", "2", "3", "4"]);
    letGo(100 + 2.2 * HEIGHT);
    expect(editor().getFiles()).toBe(FOUR);
    const button = screen.getByRole("button", { name: "View config" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });

  it("follows one finger, and stops when the browser takes the touch away", async () => {
    const { editor } = open(FOUR);
    grab(1);
    moveTo(100 + 3 * HEIGHT, 2);
    fireEvent.pointerUp(window, { pointerId: 2, clientY: 400 });
    moveTo(100 + 1.2 * HEIGHT);
    await waitFor(() => expect(numbers()).toEqual(["2", "1", "3", "4"]));
    fireEvent.pointerCancel(window, { pointerId: 1 });
    expect(numbers()).toEqual(["1", "2", "3", "4"]);
    expect(editor().getFiles()).toBe(FOUR);
  });

  it("leaves the keys of the list alone while a round is held", () => {
    open(FOUR);
    grab(1);
    fireEvent.keyDown(document.activeElement!, { key: "Delete" });
    letGo(100);
    expect(rows()).toHaveLength(4);
    expectNoChange();
  });

  it("only starts with the main button", () => {
    open(FOUR);
    const grip = itemOf(1).getByTitle("Drag to reorder");
    fireEvent.pointerDown(grip, { button: 2, pointerId: 1, clientY: 100 });
    letGo(100 + 2.2 * HEIGHT);
    expect(maps()[0]).toBe("Spanish Farm");
  });
});

describe("a narrow list", () => {
  it("has the actions of a round in a menu", () => {
    open(FOUR, 390);
    const menu = screen.getByRole("button", { name: "Actions for round 1, Spanish Farm" });
    fireEvent.click(menu);
    expect(screen.getByRole<HTMLButtonElement>("menuitem", { name: "Move up" }).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    expect(maps()[1]).toBe("Spanish Farm");
    expect(document.activeElement).toBe(menu);
  });

  it("doesn't leave the list when the keyboard goes through it", () => {
    open(FOUR, 390);
    row(1).focus();
    fireEvent.keyDown(row(1), { key: "ArrowDown" });
    expect(document.activeElement).toBe(row(2));
    expect(row(1).ariaCurrent).toBe("true");
  });

  it("stays in the page behind a round, so that it keeps its place", () => {
    open(FOUR, 390);
    const list = screen.getByRole("navigation", { name: "Rotation and server settings" });
    fireEvent.click(row(3));
    expect(list.closest("[inert]")).toBe(list);
    fireEvent.click(screen.getByRole("button", { name: "Back to list" }));
    expect(screen.getByRole("navigation", { name: "Rotation and server settings" })).toBe(list);
    expect(list.closest("[inert]")).toBeNull();
  });

  it.each(["Back to list", "Back to the rotation"])(
    "goes on at the round that was open after “%s” with the keyboard",
    (name) => {
      open(FOUR, 390);
      row(3).focus();
      fireEvent.click(row(3));
      const back = screen.getByRole("button", { name });
      back.focus();
      fireEvent.click(back);
      expect(document.activeElement).toBe(row(3));
    },
  );
});

describe("the toolbar", () => {
  const TWO = files(round("SpanishFarm"), round("Highlands"));
  const said = () => screen.getAllByRole("status")[0]!.textContent;

  it("offers what the page allows, by names that stay when there is no room for the texts", () => {
    open({ files: TWO });
    expect(screen.queryByRole("button", { name: "New" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Config name" })).toBeNull();
    const { element } = show({ files: TWO, fileActions: true, showName: true, finish: "save" });
    const bar = within(element);
    for (const name of ["New", "Open .txt", "View config", "Review & save"]) {
      expect(bar.getByRole("button", { name })).toBeTruthy();
    }
    expect(bar.getByRole<HTMLInputElement>("textbox", { name: "Config name" }).value).toBe(
      "friday",
    );
  });

  it("moves into a menu when it is narrow", () => {
    open({ files: TWO, fileActions: true }, 390);
    expect(screen.queryByRole("button", { name: "View config" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getAllByRole("menuitem").map(({ textContent }) => textContent)).toEqual([
      "New",
      "Open .txt",
      "Find a setting",
      "View config",
    ]);
  });

  it("says what isn't kept yet", async () => {
    const onSave = vi.fn().mockResolvedValue({ savedAt: new Date("2026-12-23T14:02:00") });
    const { editor } = open({ files: TWO, finish: "save", onSave });
    expect(said()).toBe("No changes yet");
    fireEvent.keyDown(row(1), { key: "ArrowDown", altKey: true });
    expect(said()).toBe("Unsaved changes");
    const saving = editor().save();
    await waitFor(() => expect(said()).toBe("Draft saved 14:02"));
    await saving;
    // The files are the ones from before the save again, and those are not the saved ones.
    fireEvent.click(screen.getByRole("button", { name: /^Undo: / }));
    expect(said()).toBe("Unsaved changes");
  });

  it("changes the name in one step", () => {
    open({ files: TWO, showName: true });
    const name = screen.getByRole<HTMLInputElement>("textbox", { name: "Config name" });
    type(name, "Saturday");
    type(name, "Saturday night");
    expect(screen.getByRole("button", { name: "Undo: rename to “Saturday night”" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Undo: / }));
    expect(name.value).toBe("friday");
  });
});

describe("the button for the server settings", () => {
  it("says when something there has to be fixed", () => {
    const text = `server_admin_password <ADMIN_PASSWORD>\n${files(round("Highlands")).files[0]!.text}`;
    open({ entry: "friday.txt", files: [{ name: "friday.txt", text }] });
    const button = screen.getByRole("button", {
      name: /^Server settings.*Fix$/,
    });
    fireEvent.click(button);
    expect(button.ariaCurrent).toBe("true");
    expect(row(1).ariaCurrent).toBeNull();
  });
});
