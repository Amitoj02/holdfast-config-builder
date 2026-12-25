// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readConfigFile, type ConfigFiles } from "../../src/core/files";
import type { ConfigBuilderProps, SavedDraft } from "../../src/react/props";
import { catchDownloads } from "./downloads";
import { prepareBuilderTests, show, type } from "./show-builder";

const PASSWORD = "not-a-real-password-1";
const RANGES = `population_low_min_players 30
population_medium_min_players 50
population_high_min_players 100
`;
const EVERYBODY = `population_verylow_playable true
population_low_playable true
population_medium_playable true
population_high_playable true
`;
const round = (rules: string, map = "SpanishFarm") =>
  `!map_rotation start\nmap_name ${map}\n${rules}!map_rotation end\n`;
const USUAL = `game_mode ArmyBattlefield
round_time_minutes 20
faction_attacking French
faction_defending British
friendly_fire false
${EVERYBODY}`;
const TOO_LONG = `${USUAL}spawn_immunity_timer 8\n`;

const files = (text: string, ...shared: [name: string, text: string][]): ConfigFiles => ({
  entry: "friday.txt",
  files: [{ name: "friday.txt", text }, ...shared.map(([name, text]) => ({ name, text }))],
});

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const heading = () => screen.getByRole("heading", { level: 2 });
/** A part of the review, by the heading above it. */
const part = (name: string) => screen.getByRole("heading", { name }).parentElement!;
const itemsOf = (name: string) =>
  within(part(name))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

/** Opens a config at its review. */
function review(text: string | ConfigFiles, props: ConfigBuilderProps = {}) {
  const shown = show({ files: typeof text === "string" ? files(text) : text, ...props });
  act(() => shown.editor().openReview());
  return {
    ...shown,
    textOf: (name = "friday.txt") =>
      shown
        .editor()
        .getFiles()
        .files.find((file) => file.name === name)!.text,
  };
}

prepareBuilderTests();
afterEach(() => vi.unstubAllGlobals());

describe("the way into the review", () => {
  it("starts at its heading, so that the first problem is what comes next", () => {
    review(round(TOO_LONG));
    expect(heading().textContent).toBe("Review and export");
    expect(document.activeElement).toBe(heading());
  });

  it("leads back to where somebody was editing", () => {
    review(round(USUAL));
    fireEvent.click(button("Back to editing"));
    expect(screen.getByRole("region", { name: "Selected round" })).toBeTruthy();
  });
});

describe("a problem", () => {
  const title = "Round 2, Highlands: spawn protection is 8 seconds";
  const TWO = `${round(USUAL)}\n${round(TOO_LONG, "Highlands")}`;

  it("says what is wrong, and its buttons say which problem they are for", () => {
    review(TWO);
    expect(screen.getByText("1 problem to fix before you export")).toBeTruthy();
    const [item] = within(part("Must fix")).getAllByRole("listitem");
    expect(item!.textContent).toContain(title);
    expect(item!.textContent).toContain("Holdfast allows 5 seconds at most.");
    for (const name of ["Set to 5 seconds", "Show me"]) {
      const described = within(item!).getByRole("button", { name, description: title });
      expect(described).toBeTruthy();
    }
  });

  it("leads to its control, and the way back counts what is left", () => {
    const { field } = review(`${TWO}\n${round(TOO_LONG, "Canyon")}`);
    fireEvent.click(screen.getAllByRole("button", { name: "Show me" })[0]!);
    expect(document.activeElement).toBe(field("spawn_immunity_timer"));
    expect(screen.getByRole("heading", { name: "Highlands" })).toBeTruthy();
    expect(screen.getByText("2 problems left to fix.")).toBeTruthy();

    type(field("spawn_immunity_timer"), "5");
    expect(screen.getByText("1 problem left to fix.")).toBeTruthy();
    fireEvent.click(button("Back to review"));
    expect(itemsOf("Must fix")).toHaveLength(1);
  });

  it("goes with one click, and the focus stays near the next one", () => {
    const { textOf } = review(TWO);
    button("Set to 5 seconds").focus();
    fireEvent.click(button("Set to 5 seconds"));
    expect(textOf()).toBe(TWO.replace("spawn_immunity_timer 8", "spawn_immunity_timer 5"));
    expect(screen.queryByRole("heading", { name: "Must fix" })).toBeNull();
    expect(document.activeElement).toBe(heading());
  });

  it("in a shared file asks before it is fixed for other rounds too", () => {
    const shared = `${USUAL}import shared/rules.txt\n`;
    const { textOf } = review(
      files(`${round(shared)}\n${round(shared, "Highlands")}`, [
        "shared/rules.txt",
        "spawn_immunity_timer 8\n",
      ]),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Set to 5 seconds" })[0]!);
    const dialog = screen.getByRole("dialog");
    expect(textOf("shared/rules.txt")).toBe("spawn_immunity_timer 8\n");
    fireEvent.click(within(dialog).getByRole("button", { name: /^Change it in all 2 rounds/ }));
    expect(textOf("shared/rules.txt")).toBe("spawn_immunity_timer 5\n");
    expect(screen.queryByRole("heading", { name: "Must fix" })).toBeNull();
  });

  it("without a map offers to add one, and has nothing to show", () => {
    review(RANGES);
    expect(itemsOf("Must fix")[0]).toContain("The rotation is empty");
    expect(within(part("Must fix")).queryByRole("button", { name: "Show me" })).toBeNull();
    fireEvent.click(within(part("Must fix")).getByRole("button", { name: "Add map" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("with a round that has no map leads to the button for one", () => {
    const { textOf } = review(`${round(USUAL)}\n${round(USUAL, "x").replace("map_name x\n", "")}`);
    expect(itemsOf("Worth a look")).toEqual([expect.stringContaining("Round 2 has no map")]);
    fireEvent.click(button("Show me"));
    expect(document.activeElement).toBe(button("Change map"));

    fireEvent.click(button("Change map"));
    const dialog = within(screen.getByRole("dialog"));
    for (const name of [/^Linburg/, "Change map"]) {
      fireEvent.click(dialog.getByRole("button", { name }));
    }
    expect(textOf()).toContain("map_name Linburg\n");
    fireEvent.click(button("Back to review"));
    expect(screen.queryByRole("heading", { name: "Worth a look" })).toBeNull();
  });

  it("shows a few of many lines that nobody knows", () => {
    const lines = Array.from({ length: 9 }, (_, index) => `new_setting_${index} 1\n`).join("");
    review(round(USUAL + lines));
    const [item] = itemsOf("Worth a look");
    expect(item).toContain("new_setting_0 1\nnew_setting_1 1");
    expect(item).toContain("new_setting_5 1");
    expect(item).not.toContain("new_setting_6");
    expect(item).toContain("And 3 more lines.");
  });

  it("about a line of a shared file leads to that line", () => {
    review({
      entry: "friday.txt",
      files: [
        { name: "friday.txt", text: round(`${USUAL}import shared/rules.txt\n`) },
        { name: "shared/rules.txt", text: "# Rules\nmade_up_rule 1\n" },
      ],
    });
    fireEvent.click(button("Show me"));
    const config = screen.getByRole("region", { name: "Config text" });
    expect(config.contains(document.activeElement)).toBe(true);
    expect(document.activeElement!.textContent).toContain("made_up_rule 1");
  });

  it.each([
    ["shared/server.txt", "is empty"],
    ["Shared/Server.txt", "is empty"],
    ["Shared/Server.txt", "is spelled with other capital letters where it is read"],
  ])("about an empty file of the server leads to the line that reads it: %s %s", (path, what) => {
    review(files(`import ${path}\n${round(USUAL)}`, ["shared/server.txt", ""]));
    const description = `shared/server.txt ${what}`;
    fireEvent.click(screen.getByRole("button", { name: "Show me", description }));
    const config = screen.getByRole("region", { name: "Config text" });
    expect(config.contains(document.activeElement)).toBe(true);
    expect(document.activeElement!.textContent).toContain(`import ${path}`);
  });

  it("with the structure of the file leads to the text, at the line that it names", () => {
    const text = `server_name Friday\n!map_rotation start\nmap_name SpanishFarm\n`;
    review(text);
    fireEvent.click(within(part("Must fix")).getByRole("button", { name: "Show me" }));
    const config = screen.getByRole("region", { name: "Config text" });
    expect(document.activeElement).toBe(config);

    fireEvent.click(within(part("Must fix")).getByRole("button", { name: "Edit as text" }));
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Text of friday.txt" });
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe("!map_rotation start");
    expect(screen.queryByRole("heading", { name: "What players will get" })).toBeNull();
  });
});

describe("“Show me”", () => {
  const folder = join(import.meta.dirname, "../files");
  const read = (name: string) => readConfigFile(name, readFileSync(join(folder, name)));
  const shared = readdirSync(join(folder, "shared")).map((name) => read(`shared/${name}`));
  const names = readdirSync(folder).filter((name) => name.endsWith(".txt") && name !== "long.txt");

  it.each(names)("lands on what each problem of %s is about", (name) => {
    const shown = show({ files: { entry: name, files: [read(name), ...shared] } });
    act(() => shown.editor().openReview());
    const count = screen.queryAllByRole("button", { name: "Show me" }).length;
    for (let at = 0; at < count; at++) {
      act(() => shown.editor().openReview());
      const link = screen.getAllByRole("button", { name: "Show me" })[at]!;
      const what = document.getElementById(link.getAttribute("aria-describedby")!)!.textContent;
      fireEvent.click(link);
      const { activeElement } = document;
      const isShown =
        activeElement?.closest("[data-field]") ??
        activeElement?.closest('[aria-label="Config text"]');
      expect(isShown, what).toBeTruthy();
    }
  });
});

describe("what players will get", () => {
  const planOf = (text: string | ConfigFiles) => {
    review(text);
    return itemsOf("What players will get");
  };

  it("is one sentence after another about what the files say", () => {
    const night = USUAL.replace("verylow_playable true", "verylow_playable false")
      .replace("low_playable true", "low_playable false")
      .replace("friendly_fire false", "friendly_fire true")
      .replace("minutes 20", "minutes -1");
    expect(planOf(`${RANGES}\n${round(USUAL)}\n${round(night, "FortPierre")}`)).toEqual([
      "1. Spanish Farm, 20 minutesArmy Battlefield. France attacks, Britain defends. Friendly fire off.",
      "2. Fort Pierre, no time limitArmy Battlefield. France attacks, Britain defends. Friendly fire on. Runs with 50 or more players.",
    ]);
  });

  it("doesn't fill in what the files don't say", () => {
    expect(planOf(round(""))).toEqual([
      "1. Spanish Farm, round time not setMode not set. Attackers not set, defenders not set. Friendly fire not set. Player ranges not set.",
    ]);
  });

  it("is unknown where a line is unclear or a shared file is missing", () => {
    const twice =
      "round_time_minutes 20\nround_time_minutes 25\nfaction_attacking French # maybe\n";
    expect(planOf(round(`${twice}import shared/rules.txt\n`))).toEqual([
      "1. Spanish Farm, round time unknownMode unknown. Attackers unknown, defenders unknown. Friendly fire unknown. Player ranges unknown.",
    ]);
  });

  it("keeps the names that the builder doesn't know, and says what else a round has", () => {
    const odd = USUAL.replace("ArmyBattlefield", "SnowballFight").replace("French", "Martians");
    const more = `objects_override Gabion 1 2 3 0 0 0\nobjects_override Gabion 4 5 6 0 0 0\nrc delayed 10 broadcast Hi\n# a comment\n#time_hour 8\nserver_region usa\nsome_new_setting 1\n`;
    expect(planOf(round(odd + more, "MadeUpValley"))).toEqual([
      "1. MadeUpValley, 20 minutesSnowballFight. Martians attacks, Britain defends. Friendly fire off. Also 2 placed objects and 1 timed command.",
    ]);
  });

  it("says when a round never runs", () => {
    const [plan] = planOf(RANGES + round(USUAL.replaceAll("playable true", "playable false")));
    expect(plan).toContain("Never runs.");
  });

  const VOTE = "map_voting_enabled";
  const SHUFFLE = "map_rotation_start_randomise";
  const howRoundsArePicked = (server: string) => {
    review(server + round(USUAL));
    return part("What players will get").querySelector("p")!.textContent;
  };

  it.each([
    [`${VOTE} false\n${SHUFFLE} false\n`, "Rounds run in this order, then start again."],
    [`${VOTE} false\n${SHUFFLE} true\n`, "The order is shuffled when the server starts."],
    [`${VOTE} true\n`, "Players vote for each next round, so the order is open."],
  ])("says how the next round is picked: %j", (server, words) => {
    expect(howRoundsArePicked(server)).toBe(words);
  });

  it.each([
    [
      "",
      "Nobody can tell whether players vote for the next round or whether the order is shuffled, because your files don't say. You can set both in Server settings under “What comes next”.",
    ],
    [
      `${SHUFFLE} false\n`,
      "Nobody can tell whether players vote for the next round, because your files don't say. You can set it in Server settings under “What comes next”.",
    ],
    [
      `${VOTE} false\n`,
      "Nobody can tell whether the order is shuffled, because your files don't say. You can set it in Server settings under “What comes next”.",
    ],
    [
      `${VOTE} false\nimport shared/server.txt\n`,
      "Nobody can tell whether the order is shuffled, because a shared file is missing. Look in Server settings under “What comes next”.",
    ],
    [
      "import shared/server.txt\n",
      "Nobody can tell whether players vote for the next round or whether the order is shuffled, because a shared file is missing. Look in Server settings under “What comes next”.",
    ],
    [
      `${VOTE} false\n${VOTE} true\n`,
      "Nobody can tell whether players vote for the next round, because your files aren't clear about it. Look in Server settings under “What comes next”.",
    ],
  ])("says why nobody can tell how the next round is picked: %j", (server, words) => {
    expect(howRoundsArePicked(server)).toBe(words);
  });

  it("names the place of those settings with the words that stand there", () => {
    review(round(USUAL));
    fireEvent.click(button("Back to editing"));
    fireEvent.click(button(/^Server settings/));
    const settings = within(part("What comes next"));
    for (const words of ["Players vote for the next round", "Shuffle when the server starts"]) {
      expect(settings.getByText(words)).toBeTruthy();
    }
  });

  it("leads to the round, with a way back", () => {
    review(`${round(USUAL)}\n${round(USUAL, "Highlands")}`);
    fireEvent.click(button(/^2\. Highlands, 20 minutes/));
    expect(screen.getByRole("heading", { name: "Highlands" })).toBeTruthy();
    expect(button("Back to review")).toBeTruthy();
  });
});

describe("what you changed", () => {
  it("lists every change since the files were opened, without passwords", () => {
    const {
      button: find,
      field,
      root,
    } = review(`server_admin_password ${PASSWORD}\n${round(USUAL)}`);
    expect(part("What you changed").textContent).toContain("This is the file as you opened it.");
    fireEvent.click(find("Back to editing"));
    type(field("round_time_minutes"), "25");
    fireEvent.click(find("Review & export"));
    const [change] = itemsOf("What you changed");
    expect(change).toContain("Round 1, Spanish Farm");
    expect(change).toContain("20 minutes");
    expect(change).toContain("25 minutes");
    expect(root.textContent).not.toContain(PASSWORD);
  });

  it("doesn't call a new config a file that somebody opened", () => {
    show();
    fireEvent.click(button("Review & export"));
    expect(part("What you changed").textContent).toContain("This is the starting point.");
  });

  it("starts from the version that the page compares with", () => {
    const now = files(round(USUAL.replace("minutes 20", "minutes 25")));
    review(now, { baseline: files(round(USUAL)), finish: "save" });
    expect(itemsOf("What you changed")).toHaveLength(1);
  });

  it("has the page's own title when other people can have made the changes", () => {
    const now = files(round(USUAL.replace("minutes 20", "minutes 25")));
    const changesTitle = "Different from the server";
    review(now, { baseline: files(round(USUAL)), changesTitle, finish: "save" });
    expect(itemsOf(changesTitle)).toHaveLength(1);
  });

  it("says that nothing changed against that version", () => {
    review(round(USUAL), { baseline: files(round(USUAL)), finish: "save" });
    expect(part("What you changed").textContent).toContain("Every line is as it was.");
  });
});

describe("the download", () => {
  const RULES = "shared/event-rules.txt";
  const SERVER = `server_admin_password ${PASSWORD}\r\n`;
  const shared = files(`${SERVER}${round(`${USUAL}import ${RULES}\n`)}`, [
    RULES,
    "wave_spawn_time_seconds 15\r\n",
  ]);

  it("waits until everything that must be fixed is fixed", () => {
    review(round(TOO_LONG));
    expect(button("Download .txt").disabled).toBe(true);
    expect(screen.getByText("Fix the problem first. Your edits are safe.")).toBeTruthy();
    fireEvent.click(button("Set to 5 seconds"));
    expect(button("Download .txt").disabled).toBe(false);
    expect(screen.getByText("Ready to export")).toBeTruthy();
  });

  it("hands over the main file when nothing was changed yet", async () => {
    const downloads = catchDownloads();
    review(shared);
    expect(screen.getByText("This is friday.txt. No file has changed yet.")).toBeTruthy();
    fireEvent.click(button("Download .txt"));
    expect(await screen.findByText("friday.txt was handed to your browser.")).toBeTruthy();
    expect(await downloads.texts()).toEqual([["friday.txt", shared.files[0]!.text]]);
  });

  it("hands over every changed file with what was typed, and then nothing is unsaved", async () => {
    const downloads = catchDownloads();
    const { editor, field } = review(shared);
    fireEvent.click(button("Back to editing"));
    type(field("wave_spawn_time_seconds"), "20");
    fireEvent.blur(field("wave_spawn_time_seconds"));
    fireEvent.click(button(/^Change it in the shared file/));
    fireEvent.click(button("Review & export"));
    expect(
      screen.getByText("This is event-rules.txt, the only file that has changed."),
    ).toBeTruthy();
    fireEvent.click(button("Download .txt"));
    await screen.findByText("event-rules.txt was handed to your browser.");
    expect(await downloads.texts()).toEqual([
      ["event-rules.txt", "wave_spawn_time_seconds 20\r\n"],
    ]);
    expect(editor().isDirty()).toBe(false);

    fireEvent.click(button("Back to editing"));
    type(field("round_time_minutes"), "25");
    expect(editor().isDirty()).toBe(true);
    fireEvent.click(button("Review & export"));
    fireEvent.click(button("Download 2 files"));
    await screen.findByText(/^2 files were handed to your browser\./);
    expect(downloads.names).toEqual(["event-rules.txt", "friday.txt", "event-rules.txt"]);
    expect((await downloads.texts())[1]![1]).toContain(PASSWORD);
  });

  it("can be copied as text when it is one file, which counts as a copy of the work", async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error("not allowed"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { editor, field, textOf } = review(round(USUAL));
    fireEvent.click(button("Back to editing"));
    type(field("round_time_minutes"), "25");
    fireEvent.click(button("Review & export"));
    fireEvent.click(button("Copy the text"));
    await screen.findByText(
      "Your browser blocked copying. Open View config and select the text there.",
    );
    expect(editor().isDirty()).toBe(true);
    fireEvent.click(button("Copy the text"));
    await screen.findByText("Copied. Paste it into a text file.");
    expect(writeText).toHaveBeenLastCalledWith(textOf());
    expect(editor().isDirty()).toBe(false);
  });

  it("never brings a password into the clipboard, where other programs can read it", async () => {
    const writeText = vi.fn();
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { editor, field } = review(`server_password ${PASSWORD}\n${round(USUAL)}`);
    fireEvent.click(button("Back to editing"));
    type(field("round_time_minutes"), "25");
    fireEvent.click(button("Review & export"));
    fireEvent.click(button("Copy the text"));
    await screen.findByText("Copied without the passwords. Paste it into a text file.");
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      editor().getFiles({ withoutSecrets: true }).files[0]!.text,
    );
    expect(writeText.mock.lastCall![0]).not.toContain(PASSWORD);
    expect(editor().isDirty()).toBe(true);
  });

  it("has no text to copy when it is more than one file", () => {
    const { field } = review(shared);
    expect(button("Copy the text")).toBeTruthy();
    fireEvent.click(button("Back to editing"));
    for (const [name, value] of [
      ["wave_spawn_time_seconds", "20"],
      ["round_time_minutes", "25"],
    ] as const) {
      type(field(name), value);
      fireEvent.blur(field(name));
    }
    fireEvent.click(button(/^Change it in the shared file/));
    fireEvent.click(button("Review & export"));
    expect(button("Download 2 files")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copy the text" })).toBeNull();
  });

  it("lists each file with its folder, so that one that got lost can be downloaded again", async () => {
    const downloads = catchDownloads();
    review(shared);
    const list = within(screen.getByRole("region", { name: "Export" })).getAllByRole("listitem");
    expect(list.map((item) => item.textContent)).toEqual([
      "friday.txt14 lines, 1 round",
      `${RULES}1 line. Belongs in the folder shared`,
    ]);
    fireEvent.click(button(`Download ${RULES}`));
    await screen.findByText("event-rules.txt was handed to your browser.");
    expect(downloads.names).toEqual(["event-rules.txt"]);
  });

  it("without passwords has none, and doesn't count as a copy of the work", async () => {
    const downloads = catchDownloads();
    const { editor, field } = review(shared);
    fireEvent.click(button("Back to editing"));
    type(field("round_time_minutes"), "25");
    fireEvent.click(button("Review & export"));
    expect(screen.getByText(/^This file contains your admin password, so take care/)).toBeTruthy();
    fireEvent.click(button("Copy without passwords"));
    await screen.findByText("A copy of friday.txt without passwords was handed to your browser.");
    const [[name, text] = []] = await downloads.texts();
    expect(name).toBe("friday.txt");
    expect(text).toContain("#server_admin_password <ADMIN_PASSWORD>\r\n");
    expect(text).toContain("round_time_minutes 25");
    expect(text).not.toContain(PASSWORD);
    expect(editor().isDirty()).toBe(true);
  });

  describe("of a config whose passwords the page keeps back", () => {
    const MARK = "KEPT-VALUE-abcdefghijkl_-34";
    const HOW =
      "To use one, type the real value over it and take away the # at the start of its line.";
    const panel = () => screen.getByRole("region", { name: "Export" }).textContent;
    const KEPT = files(`server_password ${MARK} # ours\n${round(`${USUAL}import ${RULES}\n`)}`, [
      RULES,
      `rc login ${MARK}\nwave_spawn_time_seconds 15\n`,
    ]);

    it("has placeholders, because a server would take the mark for the password", async () => {
      const downloads = catchDownloads();
      const { editor } = review(KEPT);
      fireEvent.click(button("Download .txt"));
      await screen.findByText("friday.txt was handed to your browser.");
      fireEvent.click(button(`Download ${RULES}`));
      await screen.findByText("event-rules.txt was handed to your browser.");
      const texts = (await downloads.texts()).map(([, text]) => text);
      expect(texts[0]).toBe(
        KEPT.files[0]!.text.replace(
          `server_password ${MARK} # ours`,
          "#server_password <SERVER_PASSWORD>",
        ),
      );
      expect(texts[1]).toBe("rc login (hidden)\nwave_spawn_time_seconds 15\n");
      expect(panel()).toContain(
        `No passwords or webhook values are in the file. Placeholders show where they go. ${HOW}`,
      );
      expect(editor().getFiles()).toBe(KEPT);
      // Nobody typed the password here, so nothing of the work is missing in the file.
      expect(screen.getByText(/^Exported \d\d:\d\d$/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Copy without passwords" })).toBeNull();
    });

    it("has none in the clipboard either", async () => {
      const writeText = vi.fn();
      vi.stubGlobal("navigator", { clipboard: { writeText } });
      review(KEPT);
      fireEvent.click(button("Copy the text"));
      await screen.findByText("Copied. Paste it into a text file.");
      expect(writeText.mock.lastCall![0]).toContain("#server_password <SERVER_PASSWORD>\n");
      expect(writeText.mock.lastCall![0]).not.toContain(MARK);
    });

    it("keeps what somebody typed, and says that the rest is missing", async () => {
      const downloads = catchDownloads();
      review(`server_admin_password ${PASSWORD}\nserver_password ${MARK}\n${round(USUAL)}`);
      expect(panel()).toContain("This file contains your admin password, so take care");
      expect(panel()).toContain(`This file has some too. ${HOW}`);
      fireEvent.click(button("Download .txt"));
      await screen.findByText("friday.txt was handed to your browser.");
      const [[, text] = []] = await downloads.texts();
      expect(text).toContain(
        `server_admin_password ${PASSWORD}\n#server_password <SERVER_PASSWORD>\n`,
      );
    });
  });

  it("says what a placeholder is for when there is no password", () => {
    review(`#server_admin_password <ADMIN_PASSWORD>\n${round(USUAL)}`);
    expect(screen.queryByRole("button", { name: "Copy without passwords" })).toBeNull();
    expect(
      screen.getByText(/^No passwords or webhook values are in the file\. Placeholders show where/),
    ).toBeTruthy();
  });

  it("doesn't talk about placeholders that aren't there", () => {
    review(round(USUAL));
    expect(screen.getByText("No passwords or webhook values are in the file.")).toBeTruthy();
  });

  it("names a file that is missing, and takes it from here", () => {
    review(files(round(`${USUAL}import ${RULES}\n`)));
    const list = within(screen.getByRole("region", { name: "Export" })).getAllByRole("listitem");
    expect(list.at(-1)!.textContent).toBe(`${RULES}Missing`);
    const add = within(part("Must fix")).getByRole("button", { name: "Add the file" });
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    fireEvent.click(add);
    expect(click).toHaveBeenCalledOnce();
  });
});

describe("the draft", () => {
  const save = () =>
    within(screen.getByRole("region", { name: "Save" })).getAllByRole("button")[0]!;
  /** Opens the review of a config that somebody has changed. */
  function change(text: string, props: ConfigBuilderProps) {
    const shown = review(text, { finish: "save", ...props });
    fireEvent.click(button("Back to editing"));
    type(shown.field("round_time_minutes"), "25");
    fireEvent.click(button("Review & save"));
    return shown;
  }
  /** A page that answers when the test says so. */
  function page() {
    let answer: (draft: SavedDraft) => void = () => {};
    let fail: (reason: Error) => void = () => {};
    const onSave = vi.fn(
      () => new Promise<SavedDraft>((resolve, reject) => ([answer, fail] = [resolve, reject])),
    );
    return {
      onSave,
      answer: (draft: SavedDraft) => act(async () => answer(draft)),
      fail: (reason: Error) => act(async () => fail(reason)),
    };
  }

  it("can be saved with a problem open, under the words of the page", async () => {
    const { answer, onSave } = page();
    change(round(TOO_LONG), {
      saveTarget: { title: "Save for Friday", text: "The club keeps it." },
      onSave,
    });
    const panel = screen.getByRole("region", { name: "Save" });
    expect(screen.getByText("1 problem to fix before this can go live")).toBeTruthy();
    expect(within(panel).getByRole("heading", { name: "Save for Friday" })).toBeTruthy();
    expect(panel.textContent).toContain("The club keeps it.");
    const HINT = "You can save with a problem open and fix it later.";
    expect(panel.textContent).toContain(HINT);
    fireEvent.click(save());
    expect(save().textContent).toBe("Saving");
    // Nobody can save it again until something changes.
    await answer({});
    expect(panel.textContent).not.toContain(HINT);
  });

  it("isn't saved again when nothing changed, and the button keeps the focus", async () => {
    const { answer, onSave } = page();
    const { editor } = change(round(USUAL), { onSave });
    save().focus();
    fireEvent.click(save());
    // Somebody may press again while it takes long.
    fireEvent.click(save());
    await answer({ savedAt: new Date() });
    fireEvent.click(save());
    expect(onSave).toHaveBeenCalledOnce();
    expect(save().ariaDisabled).toBe("true");
    expect(document.activeElement).toBe(save());

    // The page may have a reason to save it all the same.
    act(() => void editor().save());
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("keeps the reason when saving failed, until it works", async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error("Nolt saved a newer draft at 18:40."));
    const { editor } = change(round(USUAL), { onSave });
    fireEvent.click(save());
    const alert = await screen.findByText("Nolt saved a newer draft at 18:40.");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(editor().getFiles().files[0]!.text).toContain("round_time_minutes 25");
    onSave.mockResolvedValueOnce({ savedAt: new Date() });
    fireEvent.click(save());
    await waitFor(() => expect(alert.textContent).toBe(""));
  });

  it("was saved now when the page doesn't say when", async () => {
    const { editor } = change(round(USUAL), { onSave: async () => undefined });
    fireEvent.click(save());
    await screen.findByText(/^Draft saved \d\d:\d\d$/);
    expect(editor().isDirty()).toBe(false);
  });

  it("says that saving failed when somebody has left the review by then, without a password", async () => {
    const { fail, onSave } = page();
    change(`server_password ${PASSWORD}\n${round(USUAL)}`, { onSave });
    fireEvent.click(save());
    fireEvent.click(button("Back to editing"));
    await fail(new Error(`No room for ${PASSWORD}.`));
    const message = button("Dismiss").parentElement!;
    expect(message.textContent).toContain("No room for ");
    expect(document.body.textContent).not.toContain(PASSWORD);
  });

  describe("once it is saved", () => {
    const SAVED = "Draft saved. The running server has not changed.";
    const panel = () => screen.getByRole("region", { name: "Save" }).textContent;
    const message = () =>
      screen.queryByRole("button", { name: "Dismiss" })?.parentElement?.textContent;

    it("is said below the button, and not in a message over it as well", async () => {
      const { answer, onSave } = page();
      change(round(USUAL), { onSave });
      fireEvent.click(save());
      await answer({ savedAt: new Date() });
      expect(panel()).toContain(SAVED);
      expect(message()).toBeUndefined();
      fireEvent.click(button("Back to editing"));
      expect(message()).toBeUndefined();
    });

    it("is said in a message when something else has changed by then", async () => {
      const { answer, onSave } = page();
      change(round(TOO_LONG), { onSave });
      fireEvent.click(save());
      fireEvent.click(button("Set to 5 seconds"));
      await answer({ savedAt: new Date() });
      expect(panel()).not.toContain(SAVED);
      expect(message()).toContain(SAVED);
    });
  });

  it("has what the page adds below it", () => {
    review(round(USUAL), { finish: "save", reviewActions: <button>Put on the server</button> });
    const names = within(screen.getByRole("region", { name: "Save" }))
      .getAllByRole("button")
      .map(({ textContent }) => textContent);
    expect(names).toEqual(["Save draft", "Put on the server"]);
  });
});

describe("a config without a problem", () => {
  it.each(["export", "save"] as const)("is only called that when it ends with %s", (finish) => {
    const { root } = review(`server_admin_password ${PASSWORD}\n${RANGES}${round(USUAL)}`, {
      finish,
    });
    expect(screen.getByText("No problems found.")).toBeTruthy();
    expect(root.textContent).not.toMatch(/\b(?:works?|valid|correct|safe|good)\b/i);
  });
});
