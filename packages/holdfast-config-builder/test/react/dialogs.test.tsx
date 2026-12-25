// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MAPS } from "../../src/core/data/game";
import type { ConfigFile, ConfigFiles } from "../../src/core/files";
import type { ConfigBuilderProps } from "../../src/react/props";
import { prepareBuilderTests, resize, show, type } from "./show-builder";

prepareBuilderTests();
afterEach(() => {
  vi.restoreAllMocks();
});

// ── A config to work with ──

const SERVER = `server_name Friday
server_admin_password not-a-real-password-1
population_low_min_players 30
population_medium_min_players 50
population_high_min_players 100
map_voting_enabled false
`;
const BATTLE = `map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
faction_attacking French
faction_defending British
friendly_fire false
wave_spawn_time_seconds 10
reinforcements_per_faction 500
spawn_immunity_timer 5
population_verylow_playable true
population_low_playable true
population_medium_playable true
population_high_playable true`;
const OTHER = BATTLE.replace("SpanishFarm", "FortChristiana").replace("500", "400");

const round = (lines: string) => `!map_rotation start\n${lines.trim()}\n!map_rotation end\n`;
const config = (...rounds: readonly string[]) => `${SERVER}\n${rounds.map(round).join("\n")}`;
const filesOf = (text: string, ...shared: readonly ConfigFile[]): ConfigFiles => ({
  entry: "friday.txt",
  files: [{ name: "friday.txt", text }, ...shared],
});

const PROPS: ConfigBuilderProps = { fileActions: true };

function open(files: ConfigFiles | string, props: ConfigBuilderProps = PROPS, width?: number) {
  const all = typeof files === "string" ? filesOf(files) : files;
  const shown = show({ files: all, ...props }, width);
  return {
    ...shown,
    textOf: (name = all.entry) =>
      shown
        .editor()
        .getFiles()
        .files.find((file) => file.name === name)?.text,
  };
}

const press = (name: string | RegExp, within_: HTMLElement = document.body) =>
  fireEvent.click(within(within_).getByRole("button", { name }));
const dialog = () => screen.getByRole("dialog");
const inDialog = () => within(dialog());
const footerButton = (name: string | RegExp) => inDialog().getByRole("button", { name });
const undo = (root: HTMLElement) => fireEvent.keyDown(root, { key: "z", ctrlKey: true });

// ── Files from this device ──

/** The next click on a button that opens the window for files picks these. */
function willPick(...files: readonly File[]): void {
  vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (
    this: HTMLInputElement,
  ) {
    Object.defineProperty(this, "files", { value: files });
    this.dispatchEvent(new Event("change"));
  });
}
const file = (name: string, content: string | Uint8Array<ArrayBuffer>) => new File([content], name);

async function openFromDevice(...files: readonly File[]): Promise<void> {
  willPick(...files);
  press("Open .txt");
  await act(async () => press(/^Choose files/));
}

/** What a browser hands over when files or folders are dropped. */
function drop(root: HTMLElement, files: Readonly<Record<string, string>>): void {
  const entry = (path: string): object => {
    const children = Object.keys(files).filter((name) => name.startsWith(`${path}/`));
    const names = [...new Set(children.map((name) => name.slice(path.length + 1).split("/")[0]))];
    let isRead = false;
    return children.length === 0
      ? {
          isFile: true,
          name: path,
          fullPath: `/${path}`,
          file: (done: (file: File) => void) =>
            done(file(path.split("/").pop()!, files[path] ?? "")),
        }
      : {
          isDirectory: true,
          name: path,
          fullPath: `/${path}`,
          createReader: () => ({
            readEntries: (done: (entries: object[]) => void) => {
              done(isRead ? [] : names.map((name) => entry(`${path}/${name}`)));
              isRead = true;
            },
          }),
        };
  };
  const tops = [...new Set(Object.keys(files).map((name) => name.split("/")[0]!))];
  const items = tops.map((top) => ({ webkitGetAsEntry: () => entry(top) }));
  fireEvent.drop(root, { dataTransfer: { types: ["Files"], items, files: [] } });
}

const SHARED_RULES = "reinforcements_per_faction 500\nwave_spawn_time_seconds 15\n";
const WITH_SHARED = config(
  "map_name SpanishFarm\ngame_mode ArmyBattlefield\nimport shared/rules.txt",
  "map_name FortChristiana\ngame_mode ArmySiege\nimport shared/rules.txt",
);

describe("opening files", () => {
  it("opens a config with its shared file, whichever was picked first", async () => {
    const { textOf, root } = open(config(BATTLE));
    await openFromDevice(file("rules.txt", SHARED_RULES), file("event.txt", WITH_SHARED));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getAllByText("Opened event.txt with its shared rules")).not.toHaveLength(0);
    // The file has the name that the config knows it by, or nothing would find it.
    expect(textOf("shared/rules.txt")).toBe(SHARED_RULES);
    undo(root);
    expect(textOf("friday.txt")).toBe(config(BATTLE));
  });

  it("says who misses a shared file, and takes it afterwards", async () => {
    const { textOf } = open(config(BATTLE));
    await openFromDevice(file("event.txt", WITH_SHARED));

    expect(screen.getByRole("dialog", { name: "event.txt" })).toBe(dialog());
    inDialog().getByText("shared/rules.txt is missing");
    inDialog().getByText(/^Rounds 1 and 2 read rules from this file\. You can look around/);
    inDialog().getByRole("button", { name: "Open without it" });

    willPick(file("a copy of rules.txt", SHARED_RULES));
    await act(async () => press("Add the file"));
    inDialog().getByText("Rounds 1 and 2 read 2 rules from it.");
    // The button that was used is gone, and the keyboard needs a place to go on.
    expect(document.activeElement).toBe(footerButton("Open in the editor"));

    press("Open in the editor");
    expect(textOf("shared/rules.txt")).toBe(SHARED_RULES);
  });

  it("opens a config without its shared file and says what is still missing", async () => {
    open(config(BATTLE));
    await openFromDevice(file("event.txt", WITH_SHARED));
    press("Open without it");
    expect(
      screen.getAllByText("Opened event.txt. 2 rounds still need the shared file."),
    ).not.toHaveLength(0);
  });

  it("takes several missing files by their names, and says when none of them is wanted", async () => {
    const { textOf } = open(config(BATTLE), { ...PROPS, finish: "save" });
    await openFromDevice(file("event.txt", `import shared/server.txt\n${WITH_SHARED}`));
    inDialog().getByText("2 shared files are missing");
    inDialog().getByText(
      /^shared\/server\.txt and shared\/rules\.txt\. The whole server and rounds/,
    );
    // A page that saves has nothing to export.
    expect(dialog().textContent).not.toContain("export");

    willPick(file("else.txt", SHARED_RULES));
    await act(async () => press("Add the files"));
    expect(screen.getAllByText("None of these files is a missing one.")).not.toHaveLength(0);

    willPick(file("server.txt", "server_region europe\n"), file("rules.txt", SHARED_RULES));
    await act(async () => press("Add the files"));
    inDialog().getByText("2 shared files added");
    press("Open in the editor");
    expect(textOf("shared/server.txt")).toBe("server_region europe\n");
  });

  it("names a line in the wrong place once, and doesn't list it as a problem as well", async () => {
    open(config(BATTLE));
    const text = `round_time_minutes 20
#server_port 20100
${config(`${BATTLE}\nserver_region usa\nimport shared/rules.txt`)}
server_welcome_message Hi
import shared/rules.txt
`;
    const shared = "# Our rules\nserver_name Saturday\n#damage_split 50\nfriendly_fire true\n";
    await openFromDevice(file("event.txt", text), file("rules.txt", shared));
    // Above the rounds, in one of them, behind them, a shared file there, and one in a shared file.
    inDialog().getByText(/5 lines are in a part of the file where they don't belong\./);
    inDialog().getByText("2 switched-off lines stay where they are.");
    inDialog().getByText("1 comment stays where it is.");
    expect(dialog().textContent).not.toMatch(/in the wrong place|has no control/);
  });

  it("asks for the main file when two could be it", async () => {
    const { textOf } = open(config(BATTLE));
    await openFromDevice(
      file("one.txt", config(BATTLE)),
      file("two.txt", WITH_SHARED),
      file("rules.txt", SHARED_RULES),
    );
    expect(screen.getByRole("dialog", { name: "Which one is the main file?" })).toBe(dialog());
    press(/^one\.txt 1 round$|^one\.txt1 round$/);
    // The rules belong to the other one, so somebody should know that they are not used.
    inDialog().getByText("rules.txt stays out, because this config doesn't read it.");
    press("Open in the editor");
    expect(textOf("one.txt")).toBe(config(BATTLE));
    expect(textOf("rules.txt")).toBeUndefined();
  });

  it.each([
    ["is empty", file("a.txt", " \n"), "a.txt is empty."],
    [
      "is a picture",
      file("a.png", new Uint8Array([137, 80, 78, 71, 0, 0])),
      "a.png isn't a plain text file.",
    ],
    [
      "is too large",
      file("a.txt", new Uint8Array(1024 * 1024 + 1).fill(35)),
      "a.txt is larger than 1 MB. A config is a lot smaller than that.",
    ],
    [
      "is only a shared file",
      file("rules.txt", SHARED_RULES),
      "rules.txt has rules and no rounds. It looks like a shared file, so open it together with the config that reads it.",
    ],
    [
      "is some other text",
      file("notes.txt", "buy milk\n"),
      "notes.txt has no rounds and no server settings, so it isn't a config.",
    ],
  ])("refuses a file that %s and keeps the config", async (_, bad, sentence) => {
    const { textOf } = open(config(BATTLE));
    await openFromDevice(bad);
    expect(inDialog().getByRole("alert").textContent).toContain(sentence);
    expect(textOf("friday.txt")).toBe(config(BATTLE));
  });

  it("lists what it doesn't know, without any secret", async () => {
    const odd = `# Our server
discord_webhook_warning_id 100000000000000001
discord_webhook_warning_token made-up-token-1
network_broadcast_mode LowBandwidth
${config(`${BATTLE}\nmade_up_rule not-a-real-password-1`)}`;
    open(config(BATTLE));
    await openFromDevice(file("odd.txt", odd));

    inDialog().getByText(
      "Round 1. The builder doesn't recognise this line, so it stays in its place and can't be checked.",
    );
    inDialog().getByText("1 comment stays where it is.");
    inDialog().getByText("1 password and 2 webhook values are hidden here and stay in the file.");
    inDialog().getByText("network_broadcast_mode LowBandwidth");
    const text = document.body.textContent;
    for (const secret of ["not-a-real-password-1", "made-up-token-1", "100000000000000001"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("counts the ID and the token in the address of a webhook", async () => {
    const address = "https://discord.com/api/webhooks/990000000000000001/not-a-real-token-1";
    const text = config(BATTLE).replace("server_admin_password not-a-real-password-1\n", "");
    open(config(BATTLE));
    await openFromDevice(file("odd.txt", `made_up_url ${address}\n${text}`));

    inDialog().getByText("2 webhook values are hidden here and stay in the file.");
    expect(document.body.textContent).not.toMatch(/990000|not-a-real/);
  });

  it("opens a file whose rounds can't be told apart, after saying so", async () => {
    const { textOf } = open(config(BATTLE));
    const broken = `${SERVER}!map_rotation start\nmap_name SpanishFarm\n`;
    await openFromDevice(file("broken.txt", broken));
    inDialog().getByText(/never ends|isn't closed|has no end|not closed/i);
    press("Open in the editor");
    expect(textOf("broken.txt")).toBe(broken);
  });

  it("shows the example with its missing file and has that file at hand", () => {
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    const { textOf } = open(config(BATTLE));
    press("Open .txt");
    press(/^community-night\.txt/);
    expect(screen.getByRole("dialog", { name: "community-night.txt" })).toBe(dialog());
    inDialog().getByText("4 rounds found");
    inDialog().getByText("regiment_halftime_marker second-half");
    press("Add the file");
    inDialog().getByText("Rounds 1, 2 and 3 read 14 rules from it.");
    expect(click).not.toHaveBeenCalled();
    press("Open in the editor");
    expect(textOf("shared/event-rules.txt")).toContain("damage_split 50");
  });
});

describe("adding shared files that are missing", () => {
  const add = async (at: number, ...files: readonly File[]) => {
    willPick(...files);
    const buttons = screen.getAllByRole("button", { name: "Add the file" });
    await act(async () => fireEvent.click(buttons[at]!));
  };
  const TWO = config(
    "map_name SpanishFarm\ngame_mode ArmyBattlefield\nimport shared/rules.txt\nimport shared/late.txt",
  );
  const LATE = "friendly_fire true\n";

  it("takes all of them at once, by their names", async () => {
    const { root, textOf } = open(TWO);
    await add(0, file("late.txt", LATE), file("rules.txt", SHARED_RULES));
    expect(textOf("shared/rules.txt")).toBe(SHARED_RULES);
    expect(textOf("shared/late.txt")).toBe(LATE);
    expect(screen.queryByRole("button", { name: "Add the file" })).toBeNull();
    undo(root);
    undo(root);
    expect(textOf("shared/rules.txt")).toBeUndefined();
  });

  it("takes a single file for the one that was asked for, unless its name says another one", async () => {
    const { textOf } = open(TWO);
    await add(0, file("late.txt", LATE));
    expect(textOf("shared/late.txt")).toBe(LATE);
    expect(textOf("shared/rules.txt")).toBeUndefined();
    await add(0, file("a copy.txt", SHARED_RULES));
    expect(textOf("shared/rules.txt")).toBe(SHARED_RULES);
  });

  it("says when none of several files is wanted", async () => {
    const { textOf } = open(TWO);
    await add(0, file("one.txt", LATE), file("two.txt", LATE));
    expect(screen.getAllByText("None of these files is a missing one.")).not.toHaveLength(0);
    expect(textOf("shared/rules.txt")).toBeUndefined();
  });

  it("asks through a box that is on the page, and takes it away again", async () => {
    open(TWO);
    const seen: boolean[] = [];
    vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(function (
      this: HTMLInputElement,
    ) {
      seen.push(this.isConnected, this.multiple);
      this.dispatchEvent(new Event("cancel"));
    });
    press("Open .txt");
    fireEvent.click(screen.getByRole("button", { name: /^Choose files/ }));
    expect(seen).toEqual([true, true]);
    expect(document.querySelector("input[type=file]")).toBeNull();
  });
});

describe("dropping files", () => {
  it("opens a dropped folder and finds the shared file where the config says", async () => {
    const { root, textOf } = open(config(BATTLE));
    drop(root, {
      "configs/event.txt": WITH_SHARED,
      "configs/shared/rules.txt": SHARED_RULES,
      "configs/old/rules.txt": "reinforcements_per_faction 1\n",
      "configs/map.png": "not a config",
    });
    await screen.findByRole("dialog", { name: "event.txt" });
    inDialog().getByText("configs/old/rules.txt stays out, because this config doesn't read it.");
    press("Open in the editor");
    expect(textOf("shared/rules.txt")).toBe(SHARED_RULES);
  });

  it("adds a shared file that the open config misses", async () => {
    const { root, textOf } = open(WITH_SHARED);
    drop(root, { "rules.txt": SHARED_RULES });
    await waitFor(() => expect(textOf("shared/rules.txt")).toBe(SHARED_RULES));
    expect(textOf("friday.txt")).toBe(WITH_SHARED);
  });

  it.each([
    ["is typed", false, /^Change it in all 2 rounds/, "600"],
    ["is asked about", true, /^Change it in all 2 rounds/, "600"],
    ["is thrown away", true, "Close", "500"],
  ])("waits as long as a change to a shared file %s", async (_, isAsked, answer, rule) => {
    const rules = { name: "shared/rules.txt", text: SHARED_RULES };
    const { field, root, textOf } = open(filesOf(WITH_SHARED, rules));
    type(field("reinforcements_per_faction"), "600");
    if (isAsked) fireEvent.blur(field("reinforcements_per_faction"));
    drop(root, { "other.txt": config(OTHER) });
    // Long enough for reading the file.
    await act(() => new Promise((done) => setTimeout(done, 20)));
    expect(dialog().textContent).toContain("600 per side");
    expect(textOf("friday.txt")).toBe(WITH_SHARED);

    press(answer);
    await screen.findAllByText("Opened other.txt");
    expect(textOf("other.txt")).toBe(config(OTHER));
    press("Undo: open other.txt");
    expect(textOf("shared/rules.txt")).toBe(SHARED_RULES.replace("500", rule));
  });

  it("shows where to drop while files are over the editor, and only then", () => {
    const { root } = open(config(BATTLE));
    const hint = screen.getByText("Drop a config here, with its shared files").parentElement!;
    expect(hint.hidden).toBe(true);
    // A round that is dragged in the list isn't a file.
    fireEvent.dragOver(root, { dataTransfer: { types: ["text/plain"] } });
    expect(hint.hidden).toBe(true);
    fireEvent.dragOver(root, { dataTransfer: { types: ["Files"] } });
    expect(hint.hidden).toBe(false);
    fireEvent.dragLeave(root, { relatedTarget: document.body });
    expect(hint.hidden).toBe(true);
  });

  it("leaves the files of a page alone that has its own", () => {
    const { root } = open(config(BATTLE), {});
    expect(screen.queryByText("Drop a config here, with its shared files")).toBeNull();
    expect(fireEvent.drop(root, { dataTransfer: { types: ["Files"], items: [], files: [] } })).toBe(
      true,
    );
  });
});

describe("starting points", () => {
  it("warns about edits that would be replaced, and undo brings them back", () => {
    const { root, field, textOf } = open(config(BATTLE));
    type(field("round_time_minutes"), "25");
    fireEvent.blur(field("round_time_minutes"));
    press("New");
    inDialog().getByText("friday has 1 change you haven't exported.");
    press(/^Blank setup/);
    expect(screen.getAllByText("New rotation is ready to edit")).not.toHaveLength(0);
    expect(textOf("friday.txt")).toBeUndefined();
    undo(root);
    expect(textOf("friday.txt")).toContain("round_time_minutes 25");
  });

  it("says nothing about edits when there are none", () => {
    open(config(BATTLE));
    press("New");
    expect(inDialog().queryByText(/haven't exported/)).toBeNull();
  });

  it("closes with Escape and gives the focus back", () => {
    open(config(BATTLE));
    const button = screen.getByRole("button", { name: "New" });
    button.focus();
    fireEvent.click(button);
    expect(dialog().contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});

describe("adding maps", () => {
  const openMaps = () => press("Add map");

  it("adds several maps at once as one step", () => {
    const { root, textOf } = open(config(BATTLE));
    openMaps();
    expect(footerButton("Add map")).toHaveProperty("disabled", true);
    press(/^Army Assault/);
    press(/^Autumn Watch/);
    press(/^Black Forest/);
    press("Add 2 maps");
    expect(textOf()).toContain("map_name AutumnWatch\ngame_mode ArmyAssault");
    expect(textOf()).toContain("map_name BlackForest\ngame_mode ArmyAssault");
    undo(root);
    expect(textOf()).toBe(config(BATTLE));
  });

  it("shows maps that aren't listed for a mode apart, and offers them in their own", () => {
    const { textOf } = open(config(BATTLE));
    openMaps();
    press(/^Naval Battlefield/);
    expect(inDialog().queryByRole("button", { name: /^Autumn Watch/ })).toBeNull();
    type(inDialog().getByRole("searchbox", { name: "Search maps" }) as HTMLInputElement, "autumn");
    inDialog().getByRole("heading", { name: "Not listed for Naval Battlefield" });
    expect(inDialog().getByRole("button", { name: /^Autumn Watch/ })).toHaveProperty(
      "disabled",
      true,
    );
    press("Add as Army Battlefield");
    press("Add map", dialog());
    expect(textOf()).toContain("map_name AutumnWatch\ngame_mode ArmyBattlefield");
  });

  it("takes a map that nobody knows as it is written, once somebody has chosen its mode", () => {
    const { textOf } = open(config(BATTLE));
    openMaps();
    type(inDialog().getByRole("searchbox") as HTMLInputElement, "My_Town-2");
    inDialog().getByText(/No map matches “My_Town-2”/);
    press("Add “My_Town-2” as written");
    // Nobody can tell its modes, so none is filled in.
    inDialog().getByText("Choose a mode for My_Town-2 first.");
    expect(footerButton("Add map")).toHaveProperty("disabled", true);
    press("Mode for My_Town-2: not set");
    fireEvent.click(screen.getByRole("option", { name: /^Army Siege/ }));
    press("Add map", dialog());
    expect(textOf()).toContain("map_name My_Town-2\ngame_mode ArmySiege");
  });

  it("offers the typed name under maps that it finds, without asking whether they are the right ones", () => {
    open(config(BATTLE));
    openMaps();
    type(inDialog().getByRole("searchbox") as HTMLInputElement, "fort");
    expect(inDialog().getAllByRole("button", { name: /^Fort / }).length).toBeGreaterThan(1);
    inDialog().getByRole("button", { name: "Add “fort” as written" });
    expect(inDialog().queryByText(/Is it another map/)).toBeNull();
    type(inDialog().getByRole("searchbox") as HTMLInputElement, "fortress9");
    inDialog().getByText(/Is it another map/);
  });

  it("says in a narrow editor which modes this server can't have", () => {
    open(config(BATTLE), PROPS, 390);
    fireEvent.click(screen.getAllByRole("button", { name: "Add map" })[0]!);
    press("Mode: Any mode");
    const option = screen.getByRole("option", { name: /^Invasion/ });
    expect(option.getAttribute("aria-disabled")).toBe("true");
    expect(option.textContent).toContain("Needs the whole server set to Frontlines");
    fireEvent.click(screen.getByRole("option", { name: /^Coastal Siege/ }));
    expect(inDialog().queryByRole("button", { name: /^Autumn Watch/ })).toBeNull();
  });

  it.each(["my town", "town#2", "!map_rotation", "Sharpton"])(
    "doesn't offer %s as the name of another map",
    (text) => {
      open(config(BATTLE));
      openMaps();
      type(inDialog().getByRole("searchbox") as HTMLInputElement, text);
      expect(inDialog().queryByRole("button", { name: /as written$/ })).toBeNull();
    },
  );

  it("offers only maps of the era that the server is set to", () => {
    open(`frontlines_mode true\n${config(BATTLE)}`);
    openMaps();
    const ww1 = MAPS.filter(({ era }) => era === "ww1");
    inDialog().getByRole("button", { name: `Any mode${ww1.length}` });
    type(inDialog().getByRole("searchbox") as HTMLInputElement, "sharpton");
    inDialog().getByText("Sharpton needs the whole server set to Nations at War.");
  });

  it("offers every mode when nobody can tell the era", () => {
    open(`frontlines_mode true\nfrontlines_mode false\n${config(BATTLE)}`);
    openMaps();
    inDialog().getByRole("button", { name: `Any mode${MAPS.length}` });
    inDialog().getByText(/Nobody can tell which era this server is set to/);
  });
});

describe("changing a map", () => {
  const change = () => press(/^Change map/);

  it("says first what changes and what stays", () => {
    const { root, textOf } = open(config(BATTLE));
    change();
    expect(inDialog().getByRole("button", { name: /^Spanish Farm/ }).textContent).toContain(
      "This round now",
    );
    press(/^Any mode/);
    press(/^Autumn Watch/);
    const plan = inDialog().getByText("Changes").parentElement!;
    expect(plan.textContent).toMatch(/^Changes Map: Spanish Farm\s+Autumn Watch$/);
    inDialog().getByText(/20 minutes\. France attacks, Britain defends/);
    press("Change map", dialog());
    expect(textOf()).not.toContain("SpanishFarm");
    undo(root);
    expect(textOf()).toBe(config(BATTLE));
  });

  it("says that rules are set aside and when they come back", () => {
    open(
      config(
        BATTLE.replace("ArmyBattlefield", "ArmyConquest").concat("\nconquest_max_tickets 900"),
      ),
    );
    change();
    press(/^Army Siege/);
    press(/^Arendan River/);
    const aside = inDialog().getByText("Set aside").parentElement!;
    expect(aside.textContent).toMatch(/while this config is open\.$/);
    expect(dialog().textContent).toMatch(/Mode: Army Conquest\s+Army Siege/);
  });

  it("keeps a mode that nobody knows, and doesn't put another in its place", () => {
    const { textOf } = open(config(BATTLE.replace("ArmyBattlefield", "MyMode")));
    change();
    press(/^Autumn Watch/);
    inDialog().getByRole("button", { name: "Mode: MyMode" });
    press("Change map", dialog());
    expect(textOf()).toContain("map_name AutumnWatch\ngame_mode MyMode");
  });

  it("doesn't set a mode for a round without one", () => {
    const { textOf } = open(config(BATTLE.replace("game_mode ArmyBattlefield\n", "")));
    change();
    press(/^Autumn Watch/);
    inDialog().getByRole("button", { name: "Mode: not set" });
    press("Change map", dialog());
    expect(textOf()).toContain("map_name AutumnWatch");
    expect(textOf()).not.toContain("game_mode");
  });

  it("asks when the map is in a shared file", () => {
    const shared = { name: "shared/map.txt", text: "map_name SpanishFarm\n" };
    const text = config(
      `${BATTLE.replace("map_name SpanishFarm", "import shared/map.txt")}`,
      OTHER,
    );
    const { textOf } = open(filesOf(text, shared));
    change();
    press(/^Autumn Watch/);
    press("Change map", dialog());
    inDialog().getByText("Map: Spanish Farm", { exact: false });
    press(/^Change it in round 1 only/);
    expect(textOf("shared/map.txt")).toBe(shared.text);
    expect(textOf()).toContain("map_name AutumnWatch");
  });
});

describe("copying rules", () => {
  const openCopy = () => press("Copy rules to other rounds");

  it("shows what would change before it does, and undoes it in one step", () => {
    const { root, textOf } = open(config(BATTLE, OTHER));
    openCopy();
    const rules = within(inDialog().getByRole("group", { name: "Rules" }));
    const rounds = within(inDialog().getByRole("group", { name: "Rounds" }));
    expect(footerButton("Copy rules")).toHaveProperty("disabled", true);
    fireEvent.click(rules.getByRole("checkbox", { name: /^Reinforcements/ }));
    fireEvent.click(rounds.getByRole("button", { name: "Choose all" }));
    expect(inDialog().getByText("400 per side", { exact: false }).textContent).toContain("500");
    press("Copy to 1 round");
    expect(textOf()).not.toContain("reinforcements_per_faction 400");
    undo(root);
    expect(textOf()).toBe(config(BATTLE, OTHER));
  });

  it("asks the page for the picture of a map only when it knows the map", () => {
    const mapImage = vi.fn((map: string) => `/maps/${map}.webp`);
    open(config(BATTLE, OTHER.replace(/^map_name.*\n/, "")), { ...PROPS, mapImage });
    openCopy();
    expect(new Set(mapImage.mock.calls.map(([map]) => map))).toEqual(new Set(["SpanishFarm"]));
  });

  it("doesn't copy a rule that nobody can read", () => {
    open(config(BATTLE.replace("round_time_minutes 20", "round_time_minutes soon"), OTHER));
    openCopy();
    const rule = inDialog().getByRole("checkbox", { name: /^Round time/ });
    expect(rule).toHaveProperty("disabled", true);
    expect(rule.closest("label")!.textContent).toContain("Unknown");
  });

  it("lets the keys scroll the rules when none of them can be chosen", () => {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(400);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(300);
    const unknown = "map_name SpanishFarm\ngame_mode ArmyBattlefield\nimport shared/rules.txt";
    open(config(unknown, OTHER));
    openCopy();
    act(() => resize(1200));
    const rules = inDialog().getByRole("region", { name: "Rules" });
    expect(rules.tabIndex).toBe(0);
    expect(within(rules).getAllByText("Unknown").length).toBeGreaterThan(8);
  });

  it("says why a round is left alone", () => {
    const conquest = OTHER.replace("ArmyBattlefield", "ArmyConquest");
    open(config(BATTLE, conquest));
    openCopy();
    fireEvent.click(inDialog().getByRole("checkbox", { name: /^Reinforcements/ }));
    press("Choose all");
    inDialog().getByText("Reinforcements not used in Army Conquest.");
    inDialog().getByText("Nothing would change.");
  });
});

describe("changing a shared rule", () => {
  const shared = {
    name: "shared/rules.txt",
    text: "reinforcements_per_faction 500\nround_time_minutes 20\n",
  };
  const props = { ...PROPS, sharedWith: { "shared/rules.txt": ["Training", "Sunday"] } };
  const changeTime = (field: (id: string) => HTMLInputElement) => {
    type(field("round_time_minutes"), "25");
    fireEvent.blur(field("round_time_minutes"));
  };

  it("names every round and every other config that gets the change", () => {
    const { field, textOf } = open(filesOf(WITH_SHARED, shared), props);
    changeTime(field);
    expect(screen.getByRole("dialog", { name: "Round time is shared by 2 rounds" })).toBe(dialog());
    expect(dialog().textContent).toMatch(/Round time: 20 minutes\s+25 minutes/);
    inDialog().getByText("The round you are editing");
    press(/Training and Sunday read it too, so it changes there as well\.$/);
    expect(textOf("shared/rules.txt")).toContain("round_time_minutes 25");
    expect(textOf()).toBe(WITH_SHARED);
  });

  it("gives one round its own copy", () => {
    const { field, textOf } = open(filesOf(WITH_SHARED, shared), props);
    changeTime(field);
    press(/^Change it in round 1 only.*own copy of the 2 rules\.$/);
    expect(textOf("shared/rules.txt")).toBe(shared.text);
    expect(textOf()).toContain("round_time_minutes 25");
  });

  it("changes nothing when it is closed", () => {
    const { field, textOf } = open(filesOf(WITH_SHARED, shared), props);
    changeTime(field);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(textOf("shared/rules.txt")).toBe(shared.text);
    expect(textOf()).toBe(WITH_SHARED);
  });

  it("asks about a setting of the whole server without naming rounds", () => {
    const own = { name: "shared/server.txt", text: "server_name Friday\n" };
    const text = `import shared/server.txt\n${config(BATTLE).replace("server_name Friday\n", "")}`;
    const { field, textOf } = open(filesOf(text, own));
    press(/^Server settings/);
    type(field("server_name"), "Saturday");
    fireEvent.blur(field("server_name"));
    expect(screen.getByRole("dialog", { name: "Server name comes from a shared file" })).toBe(
      dialog(),
    );
    press(/^Change it in the shared file/);
    expect(textOf("shared/server.txt")).toBe("server_name Saturday\n");
  });

  it.each(["Invented-Join-88", "KEPT-VALUE-abcdefgh12345678"])(
    "doesn't show a password that a text or the name of a round repeats: %s",
    (password) => {
      const own = [
        { name: "server.txt", text: `server_welcome_message Say ${password} at the door\n` },
        { name: "rules.txt", text: "round_time_minutes 20\n" },
      ];
      const rules = `import rules.txt\nmap_name ${password}\ngame_mode ${password}`;
      const sides = `faction_attacking ${password}\nfaction_defending British`;
      const rounds = [rules, rules, `${rules}\n${sides}`].map(round).join("\n");
      const text = `import server.txt\nserver_password ${password}\n${rounds}`;
      const { field } = open(filesOf(text, ...own));
      changeTime(field);
      expect(
        inDialog()
          .getAllByRole("listitem")
          .map((item) => item.textContent),
      ).toEqual([
        "1. ••••••••The round you are editing",
        "2. ••••••••••••••••",
        "3. •••••••••••••••• attacks, Britain defends",
      ]);
      press("Close");

      press(/^Server settings/);
      type(field("server_welcome_message"), `Say ${password} at the gate`);
      fireEvent.blur(field("server_welcome_message"));
      expect(dialog().textContent).toMatch(
        /Welcome message: “Say •{8} at the door”\s+“Say •{8} at the gate”/,
      );
      expect(dialog().textContent).not.toContain(password);
    },
  );
});

describe("finding a setting", () => {
  const openFind = (text: string) => {
    press("Find a setting");
    const search = screen.getByRole("combobox", { name: "Search by name or config key" });
    type(search as HTMLInputElement, text);
    return search;
  };
  const options = () => screen.queryAllByRole("option").map(({ textContent }) => textContent);

  it("leads to the control with the keyboard alone", async () => {
    const { field } = open(config(BATTLE));
    const search = openFind("respawn");
    expect(options()[0]).toMatch(/^Respawn/);
    fireEvent.keyDown(search, { key: "ArrowDown" });
    const active = document.getElementById(search.getAttribute("aria-activedescendant")!);
    expect(active).toBe(screen.getAllByRole("option")[1]);
    fireEvent.keyDown(search, { key: "ArrowUp" });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(field("wave_spawn_time_seconds")));
  });

  it("finds settings by their name in the file and by the words that people use", () => {
    open(config(BATTLE));
    const search = openFind("spawn_immunity_timer") as HTMLInputElement;
    expect(options()[0]).toMatch(/^Spawn protection/);
    type(search, "swap side");
    expect(options()[0]).toMatch(/^(?:Attackers|Defenders)/);
    type(search, "population_high_playable");
    expect(options()[0]).toMatch(/^Runs withpopulation_high_playable/);
  });

  it("lists every setting in the order of the editor, with what it means to leave one out", () => {
    open(config(BATTLE));
    openFind("");
    const [first, second] = options();
    expect(first).toMatch(/^Map/);
    expect(second).toMatch(/^Mode/);
    const all = options().join("\n");
    expect(all).toContain("Runs withpopulation_*_playable");
    expect(all).toContain("Shipsships_spawnOnly used in sea battles");
    expect(all).toContain("Join passwordserver_passwordNone");
    expect(all).toContain("Erafrontlines_modeNations at War");
    expect(all.indexOf("Join password")).toBeLessThan(all.indexOf("Admin password"));
  });

  it("calls the placeholder of a new file by its name", () => {
    open({
      entry: "a.txt",
      files: [{ name: "a.txt", text: `#server_admin_password <ADMIN_PASSWORD>\n${round(BATTLE)}` }],
    });
    openFind("admin password");
    expect(options()[0]).toContain("A placeholder");
  });

  it("says why a setting can't be changed now, and stays when it is chosen", () => {
    open(config(BATTLE));
    openFind("voting time");
    const option = screen.getByRole("option", { name: /Only used while voting is on/ });
    expect(option.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(option);
    expect(screen.getByRole("dialog", { name: "Find a setting" })).toBe(dialog());
  });

  it("tells a value that isn't set from one that nobody can read", () => {
    open(config(BATTLE.replace("round_time_minutes 20", "round_time_minutes soon")));
    const search = openFind("round time") as HTMLInputElement;
    expect(options()[0]).toContain("Unknown");
    type(search, "spectators");
    expect(options()[0]).toContain("Not set");
  });

  it("never shows a password", () => {
    open(config(BATTLE));
    openFind("server_admin_password");
    expect(options()).toEqual(["Admin passwordserver_admin_passwordYour ownWhole server"]);
    type(screen.getByRole("combobox"), "not-a-real");
    expect(options()).toEqual([]);
  });

  it.each(["Invented-Join-88", "KEPT-VALUE-abcdefgh12345678"])(
    "doesn't show a password that a text or the name of a round repeats: %s",
    (password) => {
      const server = `server_password ${password}\nserver_welcome_message Say ${password}\n`;
      open(filesOf(`${server}${round(`map_name ${password}\ngame_mode ${password}`)}`));
      const search = openFind("") as HTMLInputElement;
      expect(options()).toContain(
        "Welcome messageserver_welcome_message“Say ••••••••”Whole server",
      );
      type(search, "round 1");
      expect(options()).toEqual(["••••••••••••••••••••••••Round 1"]);
      type(search, password);
      expect(options()).toEqual([]);
    },
  );

  it("finds rounds and maps by name", () => {
    open(config(BATTLE, OTHER));
    const search = openFind("fort chr") as HTMLInputElement;
    fireEvent.click(screen.getByRole("option", { name: /^Fort Christina.*Round 2$/ }));
    screen.getByRole("article", { name: "Round 2, Fort Christina" });
    press("Find a setting");
    type(screen.getByRole("combobox"), "autumn");
    expect(search.isConnected).toBe(false);
    fireEvent.click(screen.getByRole("option", { name: /^Autumn Watch/ }));
    expect(screen.getByRole("dialog", { name: "Add maps" })).toBe(dialog());
    expect(inDialog().getByRole("searchbox")).toHaveProperty("value", "Autumn Watch");
  });

  it("finds lines that have no control", () => {
    open(config(`${BATTLE}\nmade_up_rule yes`));
    openFind("made_up");
    expect(options()).toEqual(["1 line not recognisedmade_up_rule yesKept as writtenRound 1 only"]);
  });

  it("says so when nothing fits", () => {
    open(config(BATTLE));
    openFind("zzz");
    inDialog().getByText("No setting matches “zzz”.");
  });
});
