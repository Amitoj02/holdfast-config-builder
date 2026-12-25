// @vitest-environment jsdom
import { act, fireEvent, render, waitFor, within } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";

import type { ConfigFiles } from "../../src/core/files";
import type { EditorState } from "../../src/react/props";
import { useJump } from "../../src/react/state/focus";
import { prepareBuilderTests, resize, show, type } from "./show-builder";

const round = (map: string, more = "") =>
  `!map_rotation start\nmap_name ${map}\ngame_mode ArmyBattlefield\nround_time_minutes 20\n${more}!map_rotation end\n`;
const files = (text: string, entry = "friday.txt"): ConfigFiles => ({
  entry,
  files: [{ name: entry, text }],
});
const PASSWORD = "not-a-real-password-1";
const FRIDAY = files(
  `server_name Friday\nserver_admin_password ${PASSWORD}\n\n${round("SpanishFarm")}\n${round("Highlands")}`,
);
const textOf = ({ files }: ConfigFiles) => files[0]!.text;
const isInert = (element: HTMLElement) => element.closest("[inert]") !== null;

prepareBuilderTests();

describe("an edit", () => {
  it("is one step and one call of onChange, also in StrictMode", () => {
    const onChange = vi.fn<(state: EditorState) => void>();
    const { button, editor, field } = show({ files: FRIDAY, onChange });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange.mock.lastCall![0]).toMatchObject({
      isDirty: false,
      changes: 0,
      changedFiles: [],
    });

    type(field("round_time_minutes"), "25");
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange.mock.lastCall![0]).toMatchObject({
      isDirty: true,
      changes: 1,
      changedFiles: ["friday.txt"],
    });
    expect(textOf(editor().getFiles())).toBe(
      textOf(FRIDAY).replace("round_time_minutes 20", "round_time_minutes 25"),
    );

    act(() => editor().undo());
    expect(editor().getFiles()).toBe(FRIDAY);
    expect(button("Nothing to undo").disabled).toBe(true);
  });

  it("isn't reported when only the view changes", () => {
    const onChange = vi.fn();
    const { button, editor } = show({ files: FRIDAY, onChange });
    fireEvent.click(button(/^Server settings/));
    act(() => editor().openReview());
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("never brings a password into what the page is told", () => {
    const onChange = vi.fn();
    const { field, find } = show({ files: FRIDAY, onChange, showName: true });
    type(field("round_time_minutes"), "25");
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ changes: 1 }));
    type(find(".hcb-name input") as HTMLInputElement, `Say ${PASSWORD}`);
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ name: "Say ••••••••" }));
    expect(JSON.stringify(onChange.mock.calls)).not.toContain(PASSWORD);
  });
});

describe("the files of the page", () => {
  it("are only read again when the key changes", () => {
    const { editor, field, update } = show({ files: FRIDAY, documentKey: 1 });
    type(field("round_time_minutes"), "25");
    update({ files: files(textOf(FRIDAY)), documentKey: 1 });
    expect(editor().isDirty()).toBe(true);

    const other = files(round("Causeways"), "other.txt");
    update({ files: other, documentKey: 2 });
    expect(editor().isDirty()).toBe(false);
    act(() => editor().undo());
    expect(editor().getFiles()).toBe(other);
  });

  it("are compared with the baseline, which can change while people edit", () => {
    const onChange = vi.fn<(state: EditorState) => void>();
    const live = files(textOf(FRIDAY).replace("Friday", "Thursday"));
    const { field, editor, update } = show({ files: FRIDAY, baseline: live, onChange });
    expect(onChange.mock.lastCall![0]).toMatchObject({ isDirty: false, changes: 1 });

    type(field("round_time_minutes"), "25");
    update({ files: FRIDAY, baseline: editor().getFiles(), onChange });
    expect(onChange.mock.lastCall![0]).toMatchObject({ isDirty: true, changes: 0 });
  });

  it("can be handed out without passwords", () => {
    const { editor } = show({ files: FRIDAY });
    expect(textOf(editor().getFiles())).toContain(PASSWORD);
    expect(textOf(editor().getFiles({ withoutSecrets: true }))).not.toContain(PASSWORD);
  });

  it("can be handed out with the version before, and a new password is in neither of them", () => {
    const before = files(`# Say ${PASSWORD} to join\n${round("SpanishFarm")}`);
    const { button, editor, field } = show({ files: before });
    fireEvent.click(button(/^Server settings/));
    type(field("server_admin_password"), PASSWORD);
    expect(editor().getBaseline()).toBe(before);
    const hidden = `# Say (hidden) to join\n${round("SpanishFarm")}`;
    expect(textOf(editor().getBaseline({ withoutSecrets: true }))).toBe(hidden);
    expect(textOf(editor().getFiles({ withoutSecrets: true }))).toBe(
      `#server_admin_password <ADMIN_PASSWORD>\n${hidden}`,
    );
  });

  it("can be replaced as one step that has a name", () => {
    const { button, editor } = show({ files: FRIDAY, finish: "save" });
    act(() => editor().replaceFiles(files(round("Causeways")), { undoName: "go back to 14:02" }));
    expect(editor().isDirty()).toBe(true);
    fireEvent.click(button("Undo: go back to 14:02"));
    expect(editor().getFiles()).toBe(FRIDAY);
    expect(editor().isDirty()).toBe(false);
  });

  it("follow the name of a config that was made here, also when the page brings it back", () => {
    const { editor, find } = show({
      files: files(`# Friday night\n${textOf(FRIDAY)}`, "friday-night.txt"),
      name: "Friday night",
      showName: true,
    });
    type(find(".hcb-name input") as HTMLInputElement, "Saturday");
    expect(editor().getFiles()).toEqual(files(`# Saturday\n${textOf(FRIDAY)}`, "saturday.txt"));
  });

  it("tell what a config from here was called before, so that a new name is one change", () => {
    const named = (name: string, entry: string) => files(`# ${name}\n${textOf(FRIDAY)}`, entry);
    const { editor, element } = show({
      files: named("Saturday", "saturday.txt"),
      baseline: named("Friday night", "friday-night.txt"),
      name: "Saturday",
    });
    act(() => editor().openReview());
    const [changes] = element.querySelectorAll(".hcb-chg");
    expect(changes!.textContent).toBe("NameRenamed from “Friday night” to “Saturday”.");
  });

  it("tell what an opened config was called before, when the page knows it", () => {
    const page = { files: FRIDAY, name: "Sunday siege" };
    const { editor, element, update } = show({ ...page, baseline: { ...FRIDAY, name: "friday" } });
    act(() => editor().openReview());
    const changes = () => element.querySelector(".hcb-chg")?.textContent ?? "";
    expect(changes()).toBe("NameRenamed from “friday” to “Sunday siege”.");

    // Somebody gave it the new name on the server as well, and no file is another one.
    update({ ...page, baseline: { ...FRIDAY, name: "Sunday siege" } });
    expect(changes()).toBe("");
  });

  it("have the name from before in what the page keeps, only after a new one and never a password", () => {
    const opened = `say-${PASSWORD}`;
    const { editor, find } = show({ files: FRIDAY, name: opened, showName: true });
    const kept = () => editor().getBaseline({ withoutSecrets: true });
    expect(kept().name).toBeUndefined();
    type(find(".hcb-name input") as HTMLInputElement, "Sunday siege");
    expect(kept().name).toBe("say-••••••••");
    expect(editor().getBaseline()).toBe(FRIDAY);
  });

  it.each([
    ["Friday night", "serverconfig.txt", "# Friday night\n"],
    // On the website, an opened file is called like this as long as nobody gives it a name.
    ["friday-night", "friday-night.txt", "# The config for Friday night\n"],
  ])("keep their names when they came from somewhere else: %s, %s", (name, entry, title) => {
    const { editor, find } = show({
      files: files(title + textOf(FRIDAY), entry),
      name,
      showName: true,
    });
    type(find(".hcb-name input") as HTMLInputElement, "Saturday");
    expect(editor().getFiles()).toEqual(files(title + textOf(FRIDAY), entry));
  });

  it.each(["# Friday Night", "# friday night", "# Friday night"])(
    "aren't renamed only because the page spells the name in another way: %s",
    (title) => {
      const live = files(`${title}\n${textOf(FRIDAY)}`, "friday-night.txt");
      const onChange = vi.fn<(state: EditorState) => void>();
      const page = { files: live, name: "Friday night", finish: "save", onChange } as const;
      const { editor, update } = show({ ...page, baseline: live });
      expect(onChange.mock.lastCall![0].changes).toBe(0);

      // The same after somebody has typed the first line and the server has it.
      const typed = files(`# FRIDAY NIGHT\n${textOf(FRIDAY)}`, "friday-night.txt");
      act(() => editor().replaceFiles(typed, { undoName: "edit as text" }));
      expect(onChange.mock.lastCall![0].changes).toBe(1);
      update({ ...page, baseline: typed });
      expect(onChange.mock.lastCall![0].changes).toBe(0);
    },
  );

  it("are a sample when the page has none", () => {
    const { editor } = show();
    expect(editor().getFiles().files).not.toHaveLength(0);
    expect(editor().isDirty()).toBe(false);
  });
});

describe("what is typed in a box and only written when the box is left", () => {
  const RANGE = "population_medium_min_players";
  const SHARED = "reinforcements_per_faction";
  const rounds = ["SpanishFarm", "Highlands"].map((map) => round(map, "import shared/rules.txt\n"));
  const NIGHT: ConfigFiles = {
    entry: "friday.txt",
    files: [
      {
        name: "friday.txt",
        text: `population_low_min_players 30
${RANGE} 50
population_high_min_players 100
import shared/server.txt

${rounds.join("\n")}`,
      },
      { name: "shared/rules.txt", text: `${SHARED} 500\n` },
      { name: "shared/server.txt", text: "server_name Friday\n" },
    ],
  };
  const lineOf = (setting: string, { files }: ConfigFiles) =>
    files.flatMap(({ text }) => text.split("\n")).find((line) => line.startsWith(`${setting} `));

  /** An editor in a page that saves, with the cursor behind what was typed last. */
  function typing(setting: string, text: string) {
    const onChange = vi.fn<(state: EditorState) => void>();
    const onSave = vi.fn<(files: ConfigFiles) => Promise<void>>(async () => {});
    const shown = show({ files: NIGHT, finish: "save", onChange, onSave });
    if (setting !== SHARED) fireEvent.click(shown.button(/^Server settings/));
    const box = shown.field(setting);
    act(() => box.focus());
    type(box, text);
    const { editor, element } = shown;
    const saves: Promise<boolean>[] = [];
    return {
      ...shown,
      box,
      onChange,
      onSave,
      /** The line that the page gets for it. */
      now: () => {
        let files = NIGHT;
        act(() => {
          files = editor().getFiles();
        });
        return lineOf(setting, files);
      },
      question: () => element.querySelector<HTMLElement>("[role=dialog]"),
      isInReview: () => element.querySelector("[aria-label=Review]") !== null,
      saves,
      save: () => act(async () => void saves.push(editor().save())),
    };
  }

  it("is unsaved, and the page gets it without another place for the cursor", () => {
    const { box, button, editor, now, onChange } = typing(RANGE, "42");
    expect(editor().isDirty()).toBe(true);
    // Half of a number is nothing to tell the page about.
    expect(onChange).toHaveBeenCalledOnce();

    expect(now()).toBe(`${RANGE} 42`);
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe("42");
    fireEvent.click(button("Undo: change the player ranges"));
    expect(now()).toBe(`${RANGE} 50`);
  });

  it("is saved, also when the save before is still on its way", async () => {
    const { box, editor, onSave, save, saves } = typing(RANGE, "42");
    let finish = () => {};
    onSave.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await save();
    type(box, "43");
    await save();
    await act(async () => finish());
    expect(await Promise.all(saves)).toEqual([true, true]);
    expect(onSave.mock.calls.map(([files]) => lineOf(RANGE, files))).toEqual([
      `${RANGE} 42`,
      `${RANGE} 43`,
    ]);
    expect(editor().isDirty()).toBe(false);
  });

  it("is in the review that the page opens", () => {
    const { editor, element } = typing(RANGE, "42");
    act(() => editor().openReview());
    expect(element.querySelector(".hcb-chg")!.textContent).toContain("42");
  });

  it("can come back after the page has put other files in its place", () => {
    const { button, editor, now } = typing(RANGE, "42");
    act(() => editor().replaceFiles(FRIDAY, { undoName: "go back to 14:02" }));
    fireEvent.click(button("Undo: go back to 14:02"));
    expect(now()).toBe(`${RANGE} 42`);
  });

  it.each([
    [SHARED, "600"],
    ["server_name", "Saturday"],
  ])("asks about a shared file first, and is unsaved until then: %s", async (setting, text) => {
    const { box, editor, now, onSave, question, save, saves } = typing(setting, text);
    const before = lineOf(setting, NIGHT);
    expect(editor().isDirty()).toBe(true);
    // As with a button of the page, which takes the focus: the files are saved as they are.
    await save();
    expect(await saves[0]).toBe(true);
    expect(lineOf(setting, onSave.mock.lastCall![0])).toBe(before);
    expect(question()!.textContent).toContain(text);
    expect(now()).toBe(before);
    expect(editor().isDirty()).toBe(true);

    fireEvent.click(within(question()!).getAllByRole("button", { name: /^Change/ })[0]!);
    expect(now()).toBe(`${setting} ${text}`);
    expect(document.activeElement).toBe(box);
  });

  it.each(["openReview", "undo", "redo"] as const)(
    "asks before the page can go on with %s(), as it does for the button",
    (method) => {
      const { editor, isInReview, now, question } = typing(SHARED, "600");
      act(() => editor()[method]());
      act(() => editor()[method]());
      expect(question()!.textContent).toContain("600");
      expect(isInReview()).toBe(false);
      fireEvent.click(within(question()!).getAllByRole("button", { name: /^Change/ })[0]!);
      expect(now()).toBe(`${SHARED} 600`);
    },
  );

  it("isn't taken in the middle when the page only hears of something else", async () => {
    const { box, editor, now, onChange, onSave, save } = typing(RANGE, "42");
    let finish = () => {};
    onSave.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await save();
    // The first key of 70. By itself it would become 31, because the range before it starts at 30.
    type(box, "7");
    const got: (string | undefined)[] = [];
    onChange.mockImplementation(() => void got.push(lineOf(RANGE, editor().getFiles())));
    await act(async () => finish());
    expect(got).toEqual([`${RANGE} 42`]);
    expect(box.value).toBe("7");
    type(box, "70");
    expect(now()).toBe(`${RANGE} 70`);
  });

  describe("while another window is in front", () => {
    /** The box loses the focus together with the whole page. */
    const lookElsewhere = (box: HTMLElement) => {
      vi.spyOn(document, "hasFocus").mockReturnValueOnce(false);
      fireEvent.blur(box);
    };

    it.each([
      [RANGE, "7", "70"],
      [SHARED, "6", "600"],
      ["server_name", "Satur", "Saturday"],
    ])("waits, and the next key goes on with it: %s", (setting, start, text) => {
      const { box, editor, now, onChange, question } = typing(setting, start);
      lookElsewhere(box);
      expect(question()).toBeNull();
      expect(onChange).toHaveBeenCalledOnce();
      expect(editor().isDirty()).toBe(true);

      box.setSelectionRange(start.length, start.length);
      fireEvent.focus(box);
      expect([box.value, box.selectionStart]).toEqual([start, start.length]);
      type(box, text);
      fireEvent.blur(box);
      if (question()) {
        fireEvent.click(within(question()!).getAllByRole("button", { name: /^Change/ })[0]!);
      }
      expect(now()).toBe(`${setting} ${text}`);
    });

    it("is taken over when the page asks for the files", () => {
      const { box, now } = typing(RANGE, "42");
      lookElsewhere(box);
      expect(now()).toBe(`${RANGE} 42`);
    });
  });

  it.each(["", "50", "050", "0"])("is nothing when it changes nothing: “%s”", (text) => {
    const { editor, now } = typing(RANGE, text);
    expect(editor().isDirty()).toBe(false);
    expect(now()).toBe(`${RANGE} 50`);
  });
});

describe("the room that it has", () => {
  it("shows one thing at a time when it is narrow, whatever the window is", () => {
    const { button, find } = show({ files: FRIDAY }, 390);
    const [list, page] = [find(".hcb-rot"), find(".hcb-detail")];
    expect(isInert(list)).toBe(false);
    expect(isInert(page)).toBe(true);

    fireEvent.click(find("[data-flip] button"));
    expect(isInert(list)).toBe(true);
    expect(isInert(page)).toBe(false);

    fireEvent.click(button("Back to list"));
    expect(isInert(list)).toBe(false);
  });

  it("follows its own width", () => {
    const { element, find } = show({ files: FRIDAY }, 1200);
    expect(element.querySelector(".hcb-foot")).toBeNull();
    act(() => resize(500));
    expect(element.querySelector(".hcb-foot")).not.toBeNull();
    // An editor in a tab that isn't shown has no width, and nobody sees it anyway.
    act(() => resize(0));
    expect(element.querySelector(".hcb-foot")).not.toBeNull();
    act(() => resize(700));
    expect(isInert(find(".hcb-rot")) || isInert(find(".hcb-detail"))).toBe(false);
  });

  it("puts the files next to a round only when there is room for three", () => {
    const { button, root } = show({ files: FRIDAY }, 1000);
    fireEvent.click(button("View config"));
    expect(root.classList).toContain("hcb-push");
    act(() => resize(979));
    expect(root.classList).not.toContain("hcb-push");
  });
});

describe("another round", () => {
  it("begins at the top", () => {
    const { button, find } = show({ files: FRIDAY });
    find(".hcb-detail").scrollTop = 500;
    fireEvent.click(button(/^Round 2, /));
    expect(find(".hcb-detail").textContent).toContain("Round 2 of 2");
    expect(find(".hcb-detail").scrollTop).toBe(0);
  });
});

describe("keys", () => {
  const dialogIn = (element: HTMLElement) => element.querySelector("[role=dialog]");

  it("only work while the focus is inside", () => {
    const { element, root } = show({ files: FRIDAY });
    fireEvent.keyDown(document.body, { key: "/" });
    expect(dialogIn(element)).toBeNull();
    root.focus();
    fireEvent.keyDown(root, { key: "/" });
    expect(dialogIn(element)).not.toBeNull();
  });

  it("undo and redo, but leave a text box to the browser", () => {
    const { button, editor, field, root } = show({ files: FRIDAY });
    const minutes = field("round_time_minutes");
    type(minutes, "25");
    fireEvent.keyDown(minutes, { key: "z", ctrlKey: true });
    expect(editor().isDirty()).toBe(false);
    fireEvent.keyDown(root, { key: "Z", ctrlKey: true, shiftKey: true });
    expect(editor().isDirty()).toBe(true);
    fireEvent.keyDown(root, { key: "z", metaKey: true });
    fireEvent.keyDown(root, { key: "y", ctrlKey: true });
    expect(editor().isDirty()).toBe(true);

    fireEvent.click(button(/^Server settings/));
    // `fireEvent` gives false when the browser is told to do nothing itself.
    expect(fireEvent.keyDown(field("server_name"), { key: "z", ctrlKey: true })).toBe(true);
    expect(editor().isDirty()).toBe(true);
    expect(fireEvent.keyDown(field("server_name"), { key: "/" })).toBe(true);
  });

  it("don't lead away from the text of a file while somebody types it", () => {
    const { button, element, find, root } = show({ files: FRIDAY });
    fireEvent.click(button("View config"));
    fireEvent.click(button("Edit as text"));
    type(find("textarea") as HTMLTextAreaElement, "server_name Saturday\n");
    fireEvent.keyDown(find("textarea"), { key: "k", ctrlKey: true });
    fireEvent.keyDown(button("Done"), { key: "/" });
    expect(dialogIn(element)).toBeNull();

    fireEvent.click(button("Done"));
    fireEvent.keyDown(root, { key: "k", ctrlKey: true });
    expect(dialogIn(element)).not.toBeNull();
  });

  it("belong to the page when the editor has no use for them", () => {
    const { root } = show({ files: FRIDAY });
    for (const key of ["a", "F5", "Escape", "Tab"]) {
      expect(fireEvent.keyDown(root, { key })).toBe(true);
    }
    expect(fireEvent.keyDown(root, { key: "p", ctrlKey: true })).toBe(true);
  });

  it("keep working when the list goes away with the row that had the focus", () => {
    const { find, root } = show({ files: FRIDAY }, 390);
    const row = find("[data-flip] button");
    row.focus();
    fireEvent.click(row);
    expect(document.activeElement).toBe(root);
  });

  it("keep working after the button that had the focus can't be used any more", () => {
    const { button, editor, field, root } = show({ files: FRIDAY });
    type(field("round_time_minutes"), "25");
    button(/^Undo: /).focus();
    fireEvent.click(button(/^Undo: /));
    expect(document.activeElement).toBe(root);
    fireEvent.keyDown(document.activeElement!, { key: "y", ctrlKey: true });
    expect(editor().isDirty()).toBe(true);
  });
});

describe("the next Tab", () => {
  const selected = () => document.querySelector("[aria-current]");
  const press = (button: HTMLElement) => {
    button.focus();
    fireEvent.click(button);
  };

  it("goes on at the selected round after its buttons changed the list", () => {
    const { button } = show({ files: FRIDAY });
    press(button("Duplicate"));
    expect(document.activeElement).toBe(button(/^Round 2, Spanish Farm/));
    expect(document.activeElement).toBe(selected());
    press(button("Remove round"));
    expect(document.activeElement).toBe(selected());
    press(button("Undo"));
    expect(document.activeElement).toBe(selected());
  });

  it("goes on there when what was typed as text is taken or thrown away", () => {
    const { button } = show({ files: FRIDAY });
    press(button("View config"));
    press(button("Edit as text"));
    press(button("Done"));
    expect(document.activeElement).not.toBe(document.body);
    press(button("Close the config"));
    press(button("Review & export"));
    press(button("Back to editing"));
    expect(document.activeElement).toBe(selected());
  });
});

describe("what covers what", () => {
  it("skips what lies under the config when there is no room for both", () => {
    const { button, find } = show({ files: FRIDAY }, 800);
    const [list, page] = [find(".hcb-rot"), find(".hcb-detail")];
    fireEvent.click(button("View config"));
    expect([list, page].map(isInert)).toEqual([false, true]);
    act(() => resize(1200));
    expect([list, page].map(isInert)).toEqual([false, false]);
    act(() => resize(390));
    expect([list, page].map(isInert)).toEqual([true, true]);
    expect(isInert(find(".hcb-bar"))).toBe(false);
    fireEvent.click(button("Close the config"));
    expect(isInert(list)).toBe(false);
  });

  it("keeps everything behind a dialog out of reach", () => {
    const { button, element, root } = show({ files: FRIDAY });
    fireEvent.keyDown(root, { key: "k", ctrlKey: true });
    expect(isInert(button("View config"))).toBe(true);
    const dialog = element.querySelector<HTMLElement>("[role=dialog]")!;
    expect(isInert(dialog)).toBe(false);

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(element.querySelector("[role=dialog]")).toBeNull();
    expect(root.contains(document.activeElement)).toBe(true);
  });

  it("lets nothing else change the config while somebody types in its text", () => {
    const { button, editor, find } = show({ files: FRIDAY });
    fireEvent.click(button("View config"));
    fireEvent.click(button("Edit as text"));
    expect(isInert(find(".hcb-rot"))).toBe(true);
    expect(isInert(find(".hcb-detail"))).toBe(true);
    expect(isInert(find(".hcb-bar"))).toBe(true);

    const box = find("textarea") as HTMLTextAreaElement;
    expect(box.value).not.toContain(PASSWORD);
    type(box, box.value.replace("Friday", "Saturday"));
    expect(editor().isDirty()).toBe(true);
    fireEvent.click(button("Done"));
    expect(textOf(editor().getFiles())).toBe(textOf(FRIDAY).replace("Friday", "Saturday"));
    expect(isInert(find(".hcb-rot"))).toBe(false);
  });
});

describe("the review", () => {
  const TOO_LONG = files(round("SpanishFarm") + round("Highlands", "spawn_immunity_timer 9\n"));

  it("leads to the control and back again", () => {
    const { button, editor, element, find } = show({ files: TOO_LONG });
    act(() => editor().openReview());
    fireEvent.click(button("Show me"));
    const row = find('[data-field="round_time_minutes"], [data-field="spawn_immunity_timer"]');
    expect(isInert(row)).toBe(false);
    expect(element.textContent).toContain("1 problem left to fix.");
    fireEvent.click(button("Back to review"));
    expect(element.textContent).not.toContain("left to fix");
  });

  it.each([1200, 900, 390])(
    "stays closed while somebody types the text of a file, as its button is off: %s px",
    (width) => {
      const { button, editor, element, find } = show({ files: FRIDAY });
      const review = () => element.querySelector("[aria-label=Review]");
      fireEvent.click(button("View config"));
      act(() => resize(width));
      fireEvent.click(button("Edit as text"));
      type(find("textarea") as HTMLTextAreaElement, "server_name Saturday\n");
      act(() => editor().openReview());
      expect(review()).toBeNull();
      expect((find("textarea") as HTMLTextAreaElement).value).toBe("server_name Saturday\n");

      fireEvent.click(button("Done"));
      act(() => editor().openReview());
      expect(review()).not.toBeNull();
    },
  );

  it("keeps the reason of a failed save, and the edits", async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error("Nolt saved a newer draft at 18:40."));
    const { button, editor, element, field } = show({ files: FRIDAY, finish: "save", onSave });
    type(field("round_time_minutes"), "25");
    act(() => editor().openReview());
    fireEvent.click(button("Save draft"));
    await waitFor(() => expect(element.textContent).toContain("Nolt saved a newer draft"));
    expect(editor().isDirty()).toBe(true);

    onSave.mockResolvedValueOnce({ savedAt: new Date("2026-12-23T14:02:00") });
    let isSaved: boolean | undefined;
    await act(async () => {
      isSaved = await editor().save();
    });
    expect(isSaved).toBe(true);
    expect(element.textContent).not.toContain("Nolt saved a newer draft");
    expect(textOf(onSave.mock.lastCall![0] as ConfigFiles)).toContain("round_time_minutes 25");
  });
});

describe("a jump to a control", () => {
  type Jump = { id: number; target: "round_time_minutes" | "kept"; isQuiet: boolean } | null;
  function Pane({ jump }: { jump: Jump }) {
    const pane = useRef<HTMLDivElement>(null);
    useJump(pane, jump);
    return (
      <div ref={pane}>
        <div data-field="round_time_minutes">
          <button type="button">Less</button>
          <input />
        </div>
        <div data-field="kept">spawn_rate 5</div>
      </div>
    );
  }

  it("focuses it and lights it up for a moment, each time", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<Pane jump={null} />);
    const row = container.querySelector('[data-field="round_time_minutes"]')!;
    for (const id of [1, 2]) {
      rerender(<Pane jump={{ id, target: "round_time_minutes", isQuiet: false }} />);
      expect(document.activeElement).toBe(row.querySelector("input"));
      expect(row.classList).toContain("hcb-here");
      act(() => void vi.advanceTimersByTime(2_200));
      expect(row.classList).not.toContain("hcb-here");
      row.querySelector("input")!.blur();
    }
  });

  it("focuses the row itself when nothing in it can be edited", () => {
    const { container } = render(<Pane jump={{ id: 1, target: "kept", isQuiet: true }} />);
    const row = container.querySelector('[data-field="kept"]')!;
    expect(document.activeElement).toBe(row);
    expect(row.classList).not.toContain("hcb-here");
  });
});

describe("parts that the page fills", () => {
  it("takes React or a function, and lets the function clean up", () => {
    const cleanUp = vi.fn();
    const fill = vi.fn((element: HTMLElement) => {
      element.append("On the server");
      return cleanUp;
    });
    const { editor, element, button } = show({
      files: FRIDAY,
      brand: <b>My tools</b>,
      reviewActions: fill,
    });
    expect(element.textContent).toContain("My tools");
    act(() => editor().openReview());
    expect(element.textContent!.split("On the server")).toHaveLength(2);
    const calls = fill.mock.calls.length;
    fireEvent.click(button("Back to editing"));
    expect(cleanUp).toHaveBeenCalledTimes(calls);
  });
});

describe("messages", () => {
  it("leave by themselves", () => {
    vi.useFakeTimers();
    const { editor, element, field } = show({ files: FRIDAY });
    type(field("round_time_minutes"), "25");
    act(() => editor().undo());
    expect(element.querySelector(".hcb-toast")?.textContent).toContain("Undone: ");
    act(() => void vi.advanceTimersByTime(2_600));
    expect(element.querySelector(".hcb-toast")).toBeNull();
  });
});

describe("two editors on one page", () => {
  it("know nothing of each other", () => {
    const first = show({ files: FRIDAY });
    const second = show({ files: FRIDAY });
    type(first.field("round_time_minutes"), "25");
    first.root.focus();
    fireEvent.keyDown(first.root, { key: "/" });

    expect(second.editor().isDirty()).toBe(false);
    expect(second.element.querySelector("[role=dialog]")).toBeNull();
    act(() => second.editor().undo());
    expect(first.editor().isDirty()).toBe(true);
  });
});
