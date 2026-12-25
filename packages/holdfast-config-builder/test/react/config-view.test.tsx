// @vitest-environment jsdom
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ConfigFiles } from "../../src/core/files";
import type { ConfigBuilderProps } from "../../src/react/props";
import { prepareBuilderTests, show, type } from "./show-builder";

const PASSWORD = "not-a-real-password-1";
const RULES = "shared/event-rules.txt";
const TEXT = `# Friday
server_name Friday event
server_admin_password ${PASSWORD}
some_new_setting 1

!map_rotation start
map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
import ${RULES}
!map_rotation end

!map_rotation start
map_name Highlands
game_mode ArmyBattlefield
round_time_minutes 25
import ${RULES}
!map_rotation end
`;
const SHARED = "wave_spawn_time_seconds 15\n";

const config = (text = TEXT, shared: string | null = SHARED): ConfigFiles => ({
  entry: "friday.txt",
  files: [
    { name: "friday.txt", text },
    ...(shared === null ? [] : [{ name: RULES, text: shared }]),
  ],
});

/** Opens a config with its text, from the toolbar or from the menu that a narrow page has. */
function view(files: ConfigFiles = config(), props: ConfigBuilderProps = {}, width?: number) {
  const shown = show({ files, ...props }, width);
  if (width !== undefined) fireEvent.click(button("More"));
  const open =
    width === undefined
      ? button("View config")
      : screen.getByRole("menuitem", { name: "View config" });
  open.focus();
  fireEvent.click(open);
  const textOf = (name = "friday.txt") =>
    shown
      .editor()
      .getFiles()
      .files.find((file) => file.name === name)!.text;
  return { ...shown, textOf };
}

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const lines = () => screen.getByRole("region", { name: "Config text" });
const line = (text: string) =>
  within(lines()).getByRole("button", { name: new RegExp(`^\\d+ ?${text}`) });
const tab = (name: string) => screen.getByRole("tab", { name });
const round = (map: string) => screen.queryByRole("heading", { name: map });
const box = (name = "friday.txt") =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: `Text of ${name}` });

prepareBuilderTests();

describe("the lines of a file", () => {
  it("are all there, with their numbers and without the password", () => {
    const { root } = view();
    const shown = lines().textContent;
    const texts = TEXT.trimEnd().split("\n");
    texts
      .filter((text) => text !== "" && !text.includes(PASSWORD))
      .forEach((text) => expect(shown).toContain(`${texts.indexOf(text) + 1}${text}`));
    expect(shown).toContain("3server_admin_password ••••");
    expect(root.innerHTML).not.toContain(PASSWORD);
  });

  it("follow every edit", () => {
    const { field } = view();
    type(field("round_time_minutes"), "30");
    expect(line("round_time_minutes 30")).toBeTruthy();
  });

  it("that nobody knows say that they stay", () => {
    view();
    expect(lines().textContent).toContain("some_new_setting 1 kept as written");
  });

  it("lead to the control of their round", () => {
    const { field } = view();
    fireEvent.click(line("round_time_minutes 25"));
    expect(round("Highlands")).toBeTruthy();
    expect(document.activeElement).toBe(field("round_time_minutes"));
    expect(field("round_time_minutes").value).toBe("25");
  });

  it("lead to the server settings, also from a password", () => {
    const { find } = view();
    fireEvent.click(line("server_admin_password"));
    expect(find('[data-field="server_admin_password"]').contains(document.activeElement)).toBe(
      true,
    );
  });

  it("about a vote lead to the switch that starts it while there is none", () => {
    const { find } = view(config("map_voting_enabled false\nmap_voting_duration 20\n", null));
    fireEvent.click(line("map_voting_duration 20"));
    expect(find('[data-field="map_voting_enabled"]').contains(document.activeElement)).toBe(true);
  });

  it("lead nowhere until the rounds can be told apart, because there are no controls yet", () => {
    view(config("server_name Friday\n!map_rotation start\nmap_name SpanishFarm\n", null));
    expect(lines().textContent).toContain("map_name SpanishFarm");
    expect(within(lines()).queryByRole("button")).toBeNull();
    expect(screen.getByText("Read-only. Choose Edit as text to change it.")).toBeTruthy();
  });

  it("can be walked with the arrow keys, from one stop for the Tab key", () => {
    view();
    expect(lines().tabIndex).toBe(0);
    for (const each of within(lines()).getAllByRole("button")) expect(each.tabIndex).toBe(-1);
    line("server_name").focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(line("server_admin_password"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(line("server_name"));
  });

  it("are shown when somebody asks where a rule comes from", () => {
    const twice = TEXT.replace("minutes 20\n", "minutes 20\nround_time_minutes 22\n");
    const { find } = view(config(twice));
    fireEvent.click(button("Close the config"));
    const row = within(find('[data-field="round_time_minutes"]'));
    fireEvent.click(row.getByRole("button", { name: /^Show/ }));
    expect(document.activeElement).toBe(line("round_time_minutes 20"));
  });
});

describe("shared files", () => {
  it("have a tab each, which says who else reads them", () => {
    view(config(), { sharedWith: { [RULES]: ["Saturday", "Sunday"] } });
    expect(tab("friday.txt").getAttribute("aria-selected")).toBe("true");
    fireEvent.click(tab(RULES));
    expect(line("wave_spawn_time_seconds 15")).toBeTruthy();
    expect(
      screen.getByText("Shared by rounds 1 and 2. Also read by Saturday and Sunday."),
    ).toBeTruthy();
  });

  it("lead to the round that is open, because it is one of those that read them", () => {
    const { field } = view();
    fireEvent.click(line("round_time_minutes 25"));
    fireEvent.click(tab(RULES));
    fireEvent.click(line("wave_spawn_time_seconds 15"));
    expect(round("Highlands")).toBeTruthy();
    expect(document.activeElement).toBe(field("wave_spawn_time_seconds"));
  });

  it("are marked when they changed", () => {
    const { field } = view();
    type(field("round_time_minutes"), "30");
    expect(tab("friday.txt, changed")).toBeTruthy();
    expect(tab(RULES)).toBeTruthy();
    type(field("wave_spawn_time_seconds"), "20");
    fireEvent.blur(field("wave_spawn_time_seconds"));
    fireEvent.click(button(/^Change it in all 2 rounds/));
    expect(tab(`${RULES}, changed`)).toBeTruthy();
  });

  it("that are missing have a tab without lines, and nothing to edit", () => {
    view(config(TEXT, null));
    fireEvent.click(tab(`${RULES} (missing)`));
    expect(lines().textContent).toBe("This file isn't here, so its rules are unknown.");
    expect(screen.queryByRole("button", { name: "Edit as text" })).toBeNull();
  });

  it("have no tabs while there are none", () => {
    view(config("server_name Friday\n", null));
    expect(screen.queryByRole("tab")).toBeNull();
  });
});

describe("the panel", () => {
  it("gives the focus back to the button that opened it", () => {
    view();
    lines().focus();
    fireEvent.click(button("Close the config"));
    expect(screen.queryByRole("region", { name: "Config text" })).toBeNull();
    expect(document.activeElement).toBe(button("View config"));
  });

  it("goes away on a narrow page when a line was chosen, so that its control is in sight", () => {
    const { field } = view(config(), {}, 600);
    fireEvent.click(line("round_time_minutes 25"));
    expect(document.activeElement).toBe(field("round_time_minutes"));
    expect(screen.queryByRole("region", { name: "Config text" })).toBeNull();
  });
});

describe("“Edit as text”", () => {
  function edit(files?: ConfigFiles) {
    const shown = view(files);
    fireEvent.click(button("Edit as text"));
    return shown;
  }

  it("takes what was typed as one step that can be undone", () => {
    const { textOf } = edit();
    expect(document.activeElement).toBe(box());
    type(
      box(),
      box().value.replace("minutes 20", "minutes 45").replace("Friday event", "Saturday"),
    );
    fireEvent.click(button("Done"));
    expect(textOf()).toBe(
      TEXT.replace("minutes 20", "minutes 45").replace("Friday event", "Saturday"),
    );
    expect(lines()).toBeTruthy();
    fireEvent.click(button(/^Undo/));
    expect(textOf()).toBe(TEXT);
  });

  it("never shows a password, and keeps it", () => {
    const { textOf, root } = edit();
    expect(box().value).toContain("server_admin_password (hidden-1)");
    expect(root.innerHTML + box().value).not.toContain(PASSWORD);
    expect(screen.getByText(/^Passwords and webhook values show as \(hidden-1\)/)).toBeTruthy();
    type(box(), box().value.replace("Friday event", "Saturday"));
    fireEvent.click(button("Done"));
    expect(textOf()).toContain(`server_admin_password ${PASSWORD}\n`);
  });

  it("changes nothing when nothing was typed", () => {
    const { textOf } = edit();
    fireEvent.click(button("Done"));
    expect(textOf()).toBe(TEXT);
    expect(button("Nothing to undo").disabled).toBe(true);
  });

  it("names the line that it can't take, goes there, and keeps the text", () => {
    const { textOf } = edit();
    const typed = box().value.replace("server_name Friday event", "server_name (hidden-7)");
    type(box(), typed);
    fireEvent.click(button("Done"));
    const alert = screen.getAllByRole("alert").find((each) => each.textContent !== "")!;
    expect(alert.textContent).toMatch(/^Line 2: /);
    expect(document.activeElement).toBe(box());
    expect(box().value.slice(box().selectionStart, box().selectionEnd)).toBe(
      "server_name (hidden-7)",
    );
    expect(box().value).toBe(typed);
    expect(textOf()).toBe(TEXT);
  });

  it("asks before it throws away what was typed", () => {
    const { textOf } = edit();
    type(box(), "server_name Something else");
    fireEvent.click(button("Cancel"));
    expect(screen.getByText("Throw away what you typed?")).toBeTruthy();
    fireEvent.click(button("Keep typing"));
    expect(box().value).toBe("server_name Something else");
    expect(document.activeElement).toBe(box());

    fireEvent.keyDown(box(), { key: "Escape" });
    fireEvent.click(button("Throw it away"));
    expect(lines()).toBeTruthy();
    expect(textOf()).toBe(TEXT);
  });

  it("asks when the whole panel is closed too, and then closes it", () => {
    edit();
    type(box(), "server_name Something else");
    fireEvent.click(button("Close the config"));
    expect(box().value).toBe("server_name Something else");
    fireEvent.click(button("Throw it away"));
    expect(screen.queryByRole("region", { name: "Config file" })).toBeNull();
  });

  it("doesn't ask when there is nothing to lose", () => {
    edit();
    fireEvent.click(button("Cancel"));
    expect(lines()).toBeTruthy();
    fireEvent.click(button("Edit as text"));
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(lines()).toBeTruthy();
  });

  it("starts at the line that the panel showed", () => {
    view();
    lines().scrollTop = 200;
    fireEvent.scroll(lines());
    fireEvent.click(button("Edit as text"));
    expect(box().scrollTop).toBe(200);
  });

  it("is for one file at a time", () => {
    const { textOf } = view();
    fireEvent.click(tab(RULES));
    fireEvent.click(button("Edit as text"));
    expect(screen.queryByRole("tab")).toBeNull();
    type(box(RULES), "wave_spawn_time_seconds 12\n");
    fireEvent.click(button("Done"));
    expect(textOf(RULES)).toBe("wave_spawn_time_seconds 12\n");
    expect(textOf()).toBe(TEXT);
    expect(line("wave_spawn_time_seconds 12")).toBeTruthy();
  });
});
