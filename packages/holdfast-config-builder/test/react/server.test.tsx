// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConfigFiles } from "../../src/core/files";
import type { ConfigBuilderProps, EditorState } from "../../src/react/props";
import { prepareBuilderTests, show, type } from "./show-builder";

const PASSWORD = "not-a-real-password-1";
const TOKEN = "not-a-real-token-1";
const MARK = "KEPT-VALUE-abcdefgh12345678";

const ROUND = `!map_rotation start
map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
population_verylow_playable false
population_low_playable true
population_medium_playable true
population_high_playable true
!map_rotation end
`;
const RANGES = `population_low_min_players 30
population_medium_min_players 50
population_high_min_players 100
`;

const config = (server: string, ...shared: [name: string, text: string][]): ConfigFiles => ({
  entry: "friday.txt",
  files: [
    { name: "friday.txt", text: `${server}\n${ROUND}` },
    ...shared.map(([name, text]) => ({ name, text })),
  ],
});

/** Opens the server settings of a config that has these lines above its round. */
function open(server: string | ConfigFiles, props: ConfigBuilderProps = {}) {
  const files = typeof server === "string" ? config(server) : server;
  const shown = show({ files, ...props });
  fireEvent.click(shown.button(/^Server settings/));
  const { editor } = shown;
  const textOf = (name = files.entry) =>
    editor()
      .getFiles()
      .files.find((file) => file.name === name)!.text;
  return {
    ...shown,
    textOf,
    /** The lines above the round, without the blank ones. */
    lines: () =>
      textOf()
        .split("!map_rotation")[0]!
        .split("\n")
        .filter((line) => line !== ""),
    row: (field: string) => shown.find(`[data-field="${field}"]`),
    has: (field: string) => shown.element.querySelector(`[data-field="${field}"]`) !== null,
    undoName: () => shown.button(/^(Undo: |Nothing to undo)/).getAttribute("aria-label"),
  };
}

const box = (name: string) => screen.getByLabelText<HTMLInputElement>(name, { selector: "input" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const switchFor = (name: string) => screen.getByRole("switch", { name });
/** Everything that people can read or hear. What is in a box isn't part of it. */
const saidOn = (element: HTMLElement) =>
  [
    element.textContent,
    ...[...element.querySelectorAll("*")].flatMap((part) =>
      ["aria-label", "title", "data-tip", "placeholder"].map((name) => part.getAttribute(name)),
    ),
  ].join("\n");

prepareBuilderTests();

describe("a file that says little about the server", () => {
  it("shows every setting as not set, and writes nothing by itself", () => {
    const { editor, row, textOf } = open("server_name Friday");
    const before = textOf();
    for (const field of [
      "server_welcome_message",
      "server_region",
      "network_broadcast_mode",
      "population_low_min_players",
      "artillery_fieldgun_respawn_timer",
      "map_voting_enabled",
      "map_rotation_start_randomise",
    ]) {
      expect(row(field).textContent).toContain("This file does not set it.");
    }
    expect(row("server_password").textContent).toContain("Anyone can join.");
    expect(row("server_admin_password").textContent).toContain("Not set.");
    expect(textOf()).toBe(before);
    expect(editor().isDirty()).toBe(false);
  });

  it("gets the usual number after a click, which then has the focus", () => {
    const { lines, row } = open("server_name Friday");
    fireEvent.click(
      within(row("artillery_fieldgun_respawn_timer")).getByRole("button", { name: /^Set it here/ }),
    );
    expect(lines()).toContain("artillery_fieldgun_respawn_timer 120");
    expect(document.activeElement).toBe(box("Field guns return after, seconds"));
  });

  it("asks people for a region and a welcome message, because nobody else can know them", () => {
    const { lines } = open("server_name Friday");
    fireEvent.click(button("Region: not set"));
    fireEvent.click(screen.getByRole("option", { name: "Japan" }));
    expect(lines()).toContain("server_region japan");

    const welcome = box("Welcome message");
    welcome.focus();
    type(welcome, "H");
    // The same box goes on, or the next letter would be lost.
    expect(document.activeElement).toBe(welcome);
    type(box("Welcome message"), "Hello");
    expect(lines()).toContain("server_welcome_message Hello");

    // Without a message there is no line for it, and the box waits for the next one.
    type(welcome, "");
    expect(lines()).toEqual(["server_name Friday", "server_region japan"]);
    expect(document.activeElement).toBe(welcome);
    type(welcome, "Hi");
    expect(lines()).toContain("server_welcome_message Hi");
    expect(document.activeElement).toBe(welcome);
  });
});

describe("a text", () => {
  it("can have blanks between its words", () => {
    const { lines } = open("server_name Friday");
    for (const text of ["Friday ", "Friday L", "Friday Li"]) {
      type(box("Server name"), text);
      expect(box("Server name").value).toBe(text);
    }
    expect(lines()).toEqual(["server_name Friday Li"]);
  });

  it("stays in the file when the server needs it and the box is empty", () => {
    const { lines, row, undoName } = open("server_name Friday");
    // Emptied at once, and letter by letter.
    for (const texts of [[""], ["Fri", "F", ""]]) {
      for (const text of texts) type(box("Server name"), text);
      expect(row("server_name").textContent).toContain("The server needs a name.");
      expect(lines()).toEqual(["server_name Friday"]);
      expect(undoName()).toBe("Nothing to undo");
      fireEvent.blur(box("Server name"));
      expect(box("Server name").value).toBe("Friday");
    }
  });

  describe("that is emptied", () => {
    const LINES = [
      "// The greeting that everybody sees",
      "server_welcome_message Hello",
      "// For the officers",
      `server_password ${PASSWORD}`,
      "server_region europe",
    ];
    const welcome = () => box("Welcome message");
    const wait = (time: number) => vi.setSystemTime(Date.now() + time);
    beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }));
    afterEach(() => void vi.useRealTimers());

    it.each([
      ["all at once", [""]],
      ["letter by letter", ["Hell", "He", "H", ""]],
    ])("keeps its line behind its comment when another one is typed: %s", (_, texts) => {
      const { lines, undoName } = open(LINES.join("\n"));
      for (const text of texts) type(welcome(), text);
      wait(10_000);
      expect(welcome().value).toBe("");
      for (const text of ["D", "Do", "Doors open at 19:00"]) type(welcome(), text);
      fireEvent.blur(welcome());
      expect(lines()).toEqual(LINES.with(1, "server_welcome_message Doors open at 19:00"));

      fireEvent.click(button(/^Undo: set welcome message to/));
      expect(lines()).toEqual(LINES);
      expect(undoName()).toBe("Nothing to undo");
    });

    it("takes its line out when the box is left, as one step", () => {
      const { editor, lines, undoName } = open(LINES.join("\n"));
      for (const text of ["Hell", "He", "H", ""]) type(welcome(), text);
      expect(undoName()).toBe("Nothing to undo");
      expect(editor().isDirty()).toBe(true);
      wait(10_000);
      fireEvent.blur(welcome());
      expect(undoName()).toBe("Undo: set welcome message to not set");
      expect(lines()).toEqual(LINES.toSpliced(1, 1));

      fireEvent.click(button(/^Undo: /));
      expect(welcome().value).toBe("Hello");
      expect(lines()).toEqual(LINES);
      expect(undoName()).toBe("Nothing to undo");
    });

    it("comes back as it was before the pause", () => {
      const { lines } = open(LINES.join("\n"));
      type(welcome(), "Hello all");
      wait(10_000);
      type(welcome(), "");
      fireEvent.blur(welcome());
      fireEvent.click(button(/^Undo: /));
      expect(lines()).toEqual(LINES.with(1, "server_welcome_message Hello all"));
    });
  });

  it("from a shared file asks once, and not for every letter", () => {
    const { textOf } = open(
      config("import server.txt", ["server.txt", "server_name Friday\nserver_region europe\n"]),
    );
    for (const text of ["S", "Su", "Sunday"]) type(box("Server name"), text);
    expect(screen.queryByRole("dialog")).toBeNull();
    // The question would otherwise take the same key press as its answer.
    expect(fireEvent.keyDown(box("Server name"), { key: "Enter" })).toBe(false);
    fireEvent.click(
      within(screen.getByRole("dialog")).getAllByRole("button", { name: /^Change/ })[0]!,
    );
    expect(textOf("server.txt")).toBe("server_name Sunday\nserver_region europe\n");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(box("Server name").value).toBe("Sunday");
  });
});

describe("a value that nobody can be sure about", () => {
  it("is locked with the reason and leads to its lines", () => {
    const { has, row, textOf } = open(
      [
        "server_name Friday",
        "server_region europe",
        "server_region usa",
        "artillery_fieldgun_respawn_timer 120 # event",
        "map_voting_enabled maybe",
        "population_low_min_players many",
      ].join("\n"),
    );
    const before = textOf();
    expect(row("server_region").textContent).toContain(
      "This file sets it twice, to europe and to usa. Which one counts is not documented.",
    );
    expect(row("artillery_fieldgun_respawn_timer").textContent).toContain("120 # event");
    expect(row("map_voting_enabled").textContent).toContain("maybe");
    for (const field of [
      "server_region",
      "artillery_fieldgun_respawn_timer",
      "map_voting_enabled",
      "population_low_min_players",
    ]) {
      const controls = within(row(field));
      expect(row(field).textContent).toContain("Unknown");
      expect(controls.queryByRole("textbox")).toBeNull();
      expect(controls.queryByRole("switch")).toBeNull();
      expect(controls.getAllByRole("button").map((each) => each.textContent)).toEqual([
        field === "server_region" ? "Show both lines" : "Show the line",
      ]);
    }
    // Without a number that can be read, nobody knows where one range ends.
    expect(screen.queryByText("30–49")).toBeNull();
    expect(has("map_voting_duration")).toBe(false);
    fireEvent.click(within(row("server_region")).getByRole("button"));
    expect(screen.getByRole("region", { name: "Config text" })).toBeTruthy();
    expect(textOf()).toBe(before);
  });

  it("is still there for the review when nobody votes", () => {
    const { has } = open("map_voting_enabled false\nmap_voting_duration soon");
    expect(has("map_voting_duration")).toBe(true);
    expect(has("map_voting_max_choices")).toBe(false);
  });

  it("can be in a shared file that isn't here", () => {
    const { row } = open("server_name Friday\nimport server.txt");
    expect(row("imports").textContent).toContain(
      "Some of the server's settings are in server.txt, which isn't here.",
    );
    expect(button("Add the file")).toBeTruthy();
    for (const field of ["server_region", "server_password", "server_admin_password"]) {
      expect(row(field).textContent).toContain("Not in this file. It may be set in server.txt.");
      expect(row(field).textContent).toContain("Unknown");
    }
    expect(row("server_password").textContent).not.toContain("Anyone can join");
  });

  it("keeps a region and a network mode that the builder doesn't know", () => {
    const { row } = open("server_region moon\nnetwork_broadcast_mode Turbo");
    expect(button("Region: moon")).toBeTruthy();
    expect(row("server_region").textContent).toContain("doesn't know “moon”");
    expect(row("network_broadcast_mode").textContent).toContain("Holdfast doesn't list “Turbo”");
    expect(row("network_broadcast_mode").textContent).not.toContain("retired");
  });
});

describe("the admin password", () => {
  const NAME = "Admin password";

  it("is typed into the file and is nowhere else", () => {
    const onChange = vi.fn<(state: EditorState) => void>();
    const { lines, root, undoName } = open("#server_admin_password <ADMIN_PASSWORD>", { onChange });
    type(box(NAME), PASSWORD);
    expect(lines()).toEqual([`server_admin_password ${PASSWORD}`]);
    expect(undoName()).toBe("Undo: set the admin password");
    expect(saidOn(root)).not.toContain(PASSWORD);
    expect(JSON.stringify(onChange.mock.calls)).not.toContain(PASSWORD);
    fireEvent.click(button(/^Review &/));
    expect(saidOn(root)).not.toContain(PASSWORD);
  });

  it("is hidden until somebody wants to see it", () => {
    const { root } = open(`server_admin_password ${PASSWORD}`);
    expect(box(NAME).type).toBe("password");
    fireEvent.click(button("Show the admin password"));
    expect(box(NAME).type).toBe("text");
    expect(box(NAME).value).toBe(PASSWORD);
    expect(saidOn(root)).not.toContain(PASSWORD);
    fireEvent.click(button("Hide the admin password"));
    expect(box(NAME).type).toBe("password");
  });

  it("isn't filled in by the browser, whether it is hidden or shown", () => {
    open(`server_admin_password ${PASSWORD}`);
    expect(box(NAME).autocomplete).toBe("new-password");
    fireEvent.click(button("Show the admin password"));
    expect(box(NAME).autocomplete).toBe("new-password");
  });

  it("is taken away by emptying the box, and the file shows that it is missing", () => {
    const { lines, undoName } = open(`server_admin_password ${PASSWORD}`);
    fireEvent.click(button("Show the admin password"));
    type(box(NAME), "");
    // Whoever comes next types without being read over the shoulder.
    expect(box(NAME).type).toBe("password");
    expect(undoName()).toBe("Undo: clear the admin password");
    expect(lines()).toEqual(["#server_admin_password <ADMIN_PASSWORD>"]);
  });

  it.each([
    ["server_admin_password <ADMIN_PASSWORD>", "anyone could sign in as admin"],
    ["#server_admin_password <ADMIN_PASSWORD>", "The file has a placeholder until you type one"],
    ["#server_admin_password old-one-7", "Its line is switched off until you type one here."],
    ["server_admin_password", "The file has this setting without a value."],
    ["server_name Friday", "Not set. The file leaves it out until you type one here."],
  ])("says what “%s” means", (line, words) => {
    const { row, root } = open(line);
    expect(row("server_admin_password").textContent).toContain(words);
    expect(box(NAME).value).toBe("");
    expect(saidOn(row("server_admin_password"))).not.toContain("old-one-7");
    expect(root.querySelector('input[value="old-one-7"]')).toBeNull();
  });

  it("is locked without showing it when the file has two", () => {
    const { row } = open(`server_admin_password ${PASSWORD}\nserver_admin_password other-secret-2`);
    expect(row("server_admin_password").textContent).toContain("This file sets it twice.");
    expect(saidOn(row("server_admin_password"))).not.toMatch(/not-a-real|other-secret/);
  });
});

describe("the join password", () => {
  const NAME = "Join password";

  it("is only asked for once somebody has typed one", () => {
    const { lines, row, undoName } = open("server_name Friday");
    fireEvent.click(switchFor(NAME));
    expect(row("server_password").textContent).toContain(
      "Anyone can join until you type a password.",
    );
    expect(lines()).toEqual(["server_name Friday"]);
    expect(document.activeElement).toBe(box(NAME));

    type(box(NAME), PASSWORD);
    expect(lines()).toEqual(["server_name Friday", `server_password ${PASSWORD}`]);
    expect(row("server_password").textContent).toContain("Only people with the password can join.");
    expect(undoName()).toBe("Undo: ask for a join password");
  });

  it("leaves the file when it is turned off", () => {
    const { lines, row, undoName } = open(`server_name Friday\nserver_password ${PASSWORD}`);
    fireEvent.click(switchFor(NAME));
    expect(lines()).toEqual(["server_name Friday"]);
    expect(row("server_password").textContent).toContain("Anyone can join.");
    expect(undoName()).toBe("Undo: let anyone join");
    expect(screen.queryByLabelText(NAME, { selector: "input" })).toBeNull();
  });

  it("can be emptied and typed again without losing the box", () => {
    const { lines } = open(`server_password ${PASSWORD}`);
    type(box(NAME), "");
    expect(lines()).toEqual([]);
    type(box(NAME), "another-one-2");
    expect(lines()).toEqual(["server_password another-one-2"]);
  });

  it("keeps nobody out as a placeholder", () => {
    const { row } = open("server_password <SERVER_PASSWORD>");
    expect(row("server_password").textContent).toContain("it keeps nobody out");
  });
});

describe("a password that the page keeps back", () => {
  const LINE = `server_admin_password ${MARK}`;
  const NAME = "Admin password";
  const field = () => screen.queryByLabelText<HTMLInputElement>(NAME, { selector: "input" });

  it("is shown for as long as somebody looks at it, and never kept", async () => {
    const onReveal = vi.fn(async () => PASSWORD);
    const { editor, root, row, lines } = open(LINE, { onReveal });
    expect(row("server_admin_password").textContent).toContain("Set");
    expect(saidOn(root)).not.toContain(MARK);

    fireEvent.click(button("Show the admin password"));
    await waitFor(() => expect(field()?.value).toBe(PASSWORD));
    expect(onReveal).toHaveBeenCalledExactlyOnceWith(MARK);
    expect(saidOn(root)).not.toContain(PASSWORD);
    expect(lines()).toEqual([LINE]);
    expect(editor().isDirty()).toBe(false);

    fireEvent.click(button("Hide the admin password"));
    expect(field()).toBeNull();
    fireEvent.click(button("Show the admin password"));
    await waitFor(() => expect(onReveal).toHaveBeenCalledTimes(2));
  });

  it("is forgotten when the config changes, also when the answer comes later", async () => {
    let answer: (value: string) => void = () => {};
    const onReveal = () => new Promise<string>((done) => (answer = done));
    open(`${LINE}\nserver_name Friday`, { onReveal });
    fireEvent.click(button("Show the admin password"));
    await act(async () => answer(PASSWORD));
    expect(field()?.value).toBe(PASSWORD);
    type(box("Server name"), "Saturday");
    expect(field()).toBeNull();

    fireEvent.click(button("Show the admin password"));
    type(box("Server name"), "Sunday");
    await act(async () => answer(PASSWORD));
    expect(field()).toBeNull();
  });

  it("doesn't come up by itself after a change that was undone", async () => {
    let answer: (value: string) => void = () => {};
    const onReveal = () => new Promise<string>((done) => (answer = done));
    open(`${LINE}\nserver_name Friday`, { onReveal });
    fireEvent.click(button("Show the admin password"));
    type(box("Server name"), "Saturday");
    fireEvent.click(button(/^Undo: /));
    await act(async () => answer(PASSWORD));
    expect(field()).toBeNull();
  });

  it("is forgotten when the settings are closed", async () => {
    const { button: find } = open(LINE, { onReveal: async () => PASSWORD });
    fireEvent.click(button("Show the admin password"));
    await waitFor(() => expect(field()?.value).toBe(PASSWORD));
    fireEvent.click(button(/^Review &/));
    fireEvent.click(button("Back to editing"));
    fireEvent.click(find(/^Server settings/));
    expect(field()).toBeNull();
  });

  it("says why it can't be shown", async () => {
    const onReveal = async () => {
      throw new Error(`Only leaders can see ${MARK}.`);
    };
    const { root } = open(LINE, { onReveal });
    fireEvent.click(button("Show the admin password"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Only leaders"));
    expect(saidOn(root)).not.toContain(MARK);
  });

  it("can't be shown when the page doesn't offer it", () => {
    open(LINE);
    expect(screen.queryByRole("button", { name: "Show the admin password" })).toBeNull();
    expect(button("Change the admin password")).toBeTruthy();
  });

  it("stays until another one is typed", () => {
    const { lines } = open(LINE);
    fireEvent.click(button("Change the admin password"));
    expect(field()?.value).toBe("");
    expect(document.activeElement).toBe(field());
    // A blank by itself is nothing that was typed.
    type(field()!, " ");
    expect(lines()).toEqual([LINE]);
    fireEvent.click(button("Keep the admin password"));
    expect(field()).toBeNull();

    fireEvent.click(button("Change the admin password"));
    type(field()!, PASSWORD);
    expect(lines()).toEqual([`server_admin_password ${PASSWORD}`]);
  });

  it("can be removed without knowing it", () => {
    const { lines } = open(LINE);
    fireEvent.click(button("Remove the admin password"));
    expect(lines()).toEqual(["#server_admin_password <ADMIN_PASSWORD>"]);
  });
});

describe("Discord webhooks", () => {
  it("are only there when somebody wants them", () => {
    const { lines } = open("server_name Friday");
    expect(screen.queryByRole("heading", { name: "Discord webhooks" })).toBeNull();
    fireEvent.click(button("Add Discord webhooks"));
    expect(screen.getByRole("heading", { name: "Discord webhooks" })).toBeTruthy();
    expect(document.activeElement).toBe(box("Warning webhook ID"));
    expect(screen.queryByRole("button", { name: "Add Discord webhooks" })).toBeNull();
    expect(lines()).toEqual(["server_name Friday"]);
  });

  it("say that the ID and the token belong together", () => {
    const { lines } = open("discord_webhook_warning_id 123456789");
    expect(screen.getByText("The token of this webhook is missing.")).toBeTruthy();
    type(box("Warning webhook token"), TOKEN);
    expect(screen.queryByText(/of this webhook is missing/)).toBeNull();
    expect(lines()).toEqual([
      "discord_webhook_warning_id 123456789",
      `discord_webhook_warning_token ${TOKEN}`,
    ]);
    expect(screen.getAllByText(/When you change one, change the other too/)).toHaveLength(2);
  });

  it("are hidden like passwords", () => {
    const { root, undoName } = open(`discord_webhook_banmute_id 123456789\n`);
    type(box("Ban and mute webhook token"), TOKEN);
    expect(box("Ban and mute webhook token").type).toBe("password");
    expect(undoName()).toBe("Undo: set the token of the ban and mute webhook");
    expect(saidOn(root)).not.toContain(TOKEN);
    expect(saidOn(root)).not.toContain("123456789");
  });
});

describe("the player ranges", () => {
  it("wait for the whole number when one of them is in a shared file", () => {
    const { textOf } = open(
      config("population_low_min_players 30\nimport server.txt", [
        "server.txt",
        "population_medium_min_players 50\npopulation_high_min_players 100\n",
      ]),
    );
    const start = box("Second range starts at, players");
    for (const text of ["1", "12", "120"]) type(start, text);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(start, { key: "Enter" });
    fireEvent.click(
      within(screen.getByRole("dialog")).getAllByRole("button", { name: /^Change/ })[0]!,
    );
    expect(textOf()).toContain("population_low_min_players 120\n");
    expect(textOf("server.txt")).toContain("population_medium_min_players 121\n");
  });

  it.each([
    ["Fourth", "101", [30, 50, 101]],
    ["Third", "70", [30, 70, 100]],
    ["Second", "45", [45, 50, 100]],
  ])("take the number that somebody types into the %s one: %s", (which, number, starts) => {
    const { lines, undoName } = open(RANGES);
    const start = box(`${which} range starts at, players`);
    // The first key replaces the number. The others come after what the box shows by then.
    [...number].forEach((digit, at) => type(start, at === 0 ? digit : start.value + digit));
    expect(start.value).toBe(number);
    expect(undoName()).toBe("Nothing to undo");
    fireEvent.blur(start);
    expect(lines().map((line) => Number(line.split(" ")[1]))).toEqual(starts);
  });

  it("always climb", () => {
    const { lines } = open(RANGES);
    const start = box("Second range starts at, players");
    type(start, "120");
    fireEvent.keyDown(start, { key: "Enter" });
    expect(lines()).toEqual([
      "population_low_min_players 120",
      "population_medium_min_players 121",
      "population_high_min_players 122",
    ]);
  });

  it("aren't drawn while their numbers don't climb, which a new number changes", () => {
    const { lines } = open(RANGES.replace("100", "40"));
    const start = box("Fourth range starts at, players");
    expect(start.value).toBe("40");
    expect(screen.queryByText(/^(?:0–29|First range)$/)).toBeNull();
    type(start, "45");
    fireEvent.blur(start);
    expect(lines().at(-1)).toBe("population_high_min_players 51");
    expect(screen.getByText("50–50").nextSibling?.textContent).toBe("1 round");
  });

  it("show how many rounds run in each, as far as the file says it", () => {
    open(RANGES);
    expect(screen.getByText("0–29").nextSibling?.textContent).toBe("No rounds");
    expect(screen.getByText("30–49").nextSibling?.textContent).toBe("1 round");
  });

  it("don't say that no round runs when a round doesn't tell", () => {
    const files = config(RANGES);
    const text = files.files[0]!.text.replace(/population_\w+_playable \w+\n/g, "");
    open({ ...files, files: [{ name: files.entry, text }] });
    expect(screen.queryByText("No rounds")).toBeNull();
    expect(screen.getByText("0–29").nextSibling?.textContent).toBe("Unknown");
  });
});

describe("voting", () => {
  it("shows its settings while it is on, and writes all of them", () => {
    const { has, lines } = open("map_voting_enabled false\nmap_rotation_start_randomise false");
    expect(has("map_voting_duration")).toBe(false);
    fireEvent.click(switchFor("Players vote for the next round"));
    for (const field of ["duration", "max_choices", "history_count", "allow_same_map"]) {
      expect(has(`map_voting_${field}`)).toBe(true);
      expect(lines().some((line) => line.startsWith(`map_voting_${field} `))).toBe(true);
    }
    type(box("Choices per vote"), "4");
    expect(lines()).toContain("map_voting_max_choices 4");
  });

  it("shows what the file sets when nobody knows whether players vote", () => {
    const { has } = open("map_voting_duration 20");
    expect(has("map_voting_duration")).toBe(true);
    expect(has("map_voting_max_choices")).toBe(false);
  });
});

describe("the network mode and the era", () => {
  it("names a retired mode and doesn't offer it again", () => {
    const { lines, row } = open("network_broadcast_mode LowBandwidth");
    expect(row("network_broadcast_mode").textContent).toContain(
      "“LowBandwidth” was retired. Pick one of the two current modes.",
    );
    fireEvent.click(button("Network mode: LowBandwidth"));
    const old = screen.getByRole("option", { name: /^LowBandwidth/ });
    expect(old.getAttribute("aria-disabled")).toBe("true");
    expect(old.textContent).toContain("Retired by Holdfast");
    fireEvent.click(screen.getByRole("option", { name: /^Standard/ }));
    expect(lines()).toEqual(["network_broadcast_mode Standard"]);
  });

  it("only offers a new setup where the page has new files", () => {
    const { update } = open("server_name Friday", { fileActions: true });
    fireEvent.click(button("Start a Frontlines setup"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    update({ files: config("server_name Friday") });
    expect(screen.queryByRole("button", { name: "Start a Frontlines setup" })).toBeNull();
  });

  it("knows a Frontlines server", () => {
    const { row } = open("frontlines_mode true", { fileActions: true });
    expect(row("frontlines_mode").textContent).toContain("First World War");
    expect(screen.queryByRole("button", { name: "Start a Frontlines setup" })).toBeNull();
  });
});

describe("settings from a shared file", () => {
  const files = config("server_name Friday\nimport shared/server.txt", [
    "shared/server.txt",
    "server_region europe\nmap_rotation_start_randomise false\nsteam_query_port 27000\n",
  ]);

  it("say where they come from and who else has them", () => {
    const { row } = open(files, { sharedWith: { "shared/server.txt": ["Saturday"] } });
    expect(row("server_region").textContent).toContain("server.txt");
    expect(row("server_name").textContent).not.toContain("server.txt");
    expect(row("imports").textContent).toContain(
      "2 settings here come from shared/server.txt, which Saturday uses too.",
    );
  });

  it("ask before the shared file changes", () => {
    const { textOf } = open(files);
    fireEvent.click(switchFor("Shuffle when the server starts"));
    expect(textOf("shared/server.txt")).toBe(files.files[1]!.text);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("lines without a control", () => {
  it("are summed up and lead to the config", () => {
    const { button: find, row } = open(
      "server_name Friday\nsteam_query_port 27000\nmy_own_setting 1",
    );
    const group = row("kept");
    expect(group.textContent).not.toContain("my_own_setting 1");
    fireEvent.click(find(/^Kept from your file/));
    expect(group.textContent).toContain("my_own_setting 1");
    expect(group.textContent).toContain("in the same place");
    fireEvent.click(within(group).getAllByRole("button", { name: /^Show in config/ })[0]!);
    expect(screen.getByRole("region", { name: "Config text" })).toBeTruthy();
  });
});

describe("a file whose rounds can't be told apart", () => {
  it("can only be changed as text", () => {
    const { has } = open("server_name Friday\n!map_rotation start\nmap_name Linburg");
    expect(has("server_name")).toBe(false);
    fireEvent.click(button("Edit as text"));
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  });
});

describe("a setting that the host replaces", () => {
  const MAYBE = /^Some hosting panels replace these settings every time the server starts\./;

  it("says so", () => {
    const { row } = open("server_name Friday", { replacedAtStart: ["server_name"] });
    expect(row("server_name").textContent).toContain("Your host replaces this at every start.");
    expect(screen.queryByText(MAYBE)).toBeNull();
  });

  it("may be one, as long as the page doesn't say what its host does", () => {
    const { row } = open("server_name Friday");
    const note = screen.getByText(MAYBE);
    // It stands with the settings that it is about.
    for (const field of ["server_name", "server_region", "server_password"]) {
      expect(row(field).closest("section")).toBe(note.closest("section"));
    }
  });

  it("is none when the page says that its host replaces nothing", () => {
    open("server_name Friday", { replacedAtStart: [] });
    expect(screen.queryByText(MAYBE)).toBeNull();
  });
});
