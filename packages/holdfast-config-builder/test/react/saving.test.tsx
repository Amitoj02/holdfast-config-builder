// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ConfigFiles } from "../../src/core/files";
import type { ConfigBuilderHandle, ConfigBuilderProps, SavedDraft } from "../../src/react/props";
import { prepareBuilderTests, show, type } from "./show-builder";

const LIVE: ConfigFiles = {
  entry: "friday.txt",
  files: [
    {
      name: "friday.txt",
      text: `server_name Friday
!map_rotation start
map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
faction_attacking French
faction_defending British
friendly_fire false
population_verylow_playable true
population_low_playable true
population_medium_playable true
population_high_playable true
!map_rotation end
`,
    },
  ],
};
const DRAFT: ConfigFiles = {
  ...LIVE,
  files: [{ name: "friday.txt", text: LIVE.files[0]!.text.replace("minutes 20", "minutes 15") }],
};

const SAVED = "Draft saved. The running server has not changed.";
const NO_CONNECTION = "The website can't be reached.";
const UNDONE = "Undone: set round time to 25 minutes in round 1";
const REDONE = UNDONE.replace("Undone", "Redone");
const UNDONE_MORE = "Undone: swap sides in round 1";

/** An editor in a page that saves, and everything that can happen to the two. */
function open(files: ConfigFiles) {
  const answers: { resolve(draft: SavedDraft): void; reject(error: Error): void }[] = [];
  const sent: ConfigFiles[] = [];
  const props: ConfigBuilderProps = {
    files,
    baseline: LIVE,
    finish: "save",
    onSave: (files) => {
      sent.push(files);
      return new Promise((resolve, reject) => answers.push({ resolve, reject }));
    },
  };
  const { button, editor, field, update } = show(props);
  const answer = (give: (answer: (typeof answers)[number]) => void) =>
    act(async () => give(answers.at(-1)!));
  const happens = {
    edit: () => type(field("round_time_minutes"), "25"),
    "edit more": () => fireEvent.click(button("Swap sides")),
    "type as text": () => {
      fireEvent.click(button("View config"));
      fireEvent.click(button("Edit as text"));
      const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: /^Text of / });
      type(box, box.value.replace("Friday", "Saturday"));
    },
    "open the review": () => act(() => editor().openReview()),
    undo: () => act(() => editor().undo()),
    redo: () => act(() => editor().redo()),
    save: () => act(async () => void editor().save()),
    "it works": () => answer(({ resolve }) => resolve({ savedAt: new Date(2026, 11, 23, 0, 5) })),
    "it fails": () => answer(({ reject }) => reject(new Error(NO_CONNECTION))),
    "the page refuses": () =>
      answer(({ reject }) => reject(new DOMException("There is a newer draft.", "AbortError"))),
    "it goes live": () => update({ ...props, baseline: sent.at(-1)! }),
  };
  return { editor, happens };
}

/** Every sentence about whether the work is kept, and what the button in the review offers. */
function said(editor: ConfigBuilderHandle) {
  const message = screen.queryByRole("button", { name: "Dismiss" })?.previousSibling?.textContent;
  act(() => editor.openReview());
  const [toolbar] = screen.getAllByRole("status");
  const panel = within(screen.getByRole("region", { name: "Save" }));
  const button = panel.getByRole("button");
  return {
    toolbar: toolbar!.textContent,
    verdict: screen.getByText(/to save$/).textContent,
    button: `${button.textContent}${button.ariaDisabled === "true" ? ", off" : ""}`,
    panel: `${panel.getByRole("status").textContent}${panel.getByRole("alert").textContent}`,
    message: message ?? "",
  };
}

prepareBuilderTests();

describe("what the editor says about a draft", () => {
  type Said = ReturnType<typeof said>;
  type Event = keyof ReturnType<typeof open>["happens"];

  const NOTHING: Said = {
    toolbar: "No changes yet",
    verdict: "Nothing to save",
    button: "Save draft, off",
    panel: "",
    message: "",
  };
  const UNSAVED: Said = {
    ...NOTHING,
    toolbar: "Unsaved changes",
    verdict: "Ready to save",
    button: "Save draft",
  };
  const FAILED: Said = { ...UNSAVED, panel: NO_CONNECTION, message: NO_CONNECTION };
  const SAVING: Said = { ...UNSAVED, toolbar: "Saving", button: "Saving, off" };
  const DONE: Said = { ...NOTHING, toolbar: "Draft saved 00:05", panel: SAVED, message: SAVED };

  it.each<[after: Event[], Said]>([
    [[], NOTHING],
    [["edit"], UNSAVED],
    [["open the review", "type as text"], UNSAVED],
    [["edit", "undo"], { ...NOTHING, message: UNDONE }],

    [["edit", "save"], SAVING],
    [["edit", "save", "it works"], DONE],
    [["edit", "save", "it works", "edit more"], { ...UNSAVED, message: SAVED }],
    [["edit", "save", "it works", "edit more", "undo"], { ...DONE, message: UNDONE_MORE }],
    // The server has this text, but the draft that was saved is another one.
    [["edit", "save", "it works", "undo"], { ...UNSAVED, message: UNDONE }],
    [["edit", "save", "it works", "undo", "redo"], { ...DONE, message: REDONE }],

    // What was typed in the meantime wasn't sent.
    [["edit", "save", "edit more"], SAVING],
    [["edit", "save", "edit more", "it works"], { ...UNSAVED, message: SAVED }],

    [["edit", "save", "it fails"], FAILED],
    [["edit", "save", "it fails", "edit more"], FAILED],
    [["edit", "save", "it fails", "save"], SAVING],
    [["edit", "save", "it fails", "save", "it works"], DONE],
    [["edit", "save", "it fails", "undo"], { ...NOTHING, message: UNDONE }],
    [["edit", "save", "the page refuses"], UNSAVED],
    [["edit", "save", "it fails", "save", "the page refuses"], UNSAVED],

    // Now it isn't a draft any more, and the running server has changed.
    [["edit", "save", "it works", "it goes live"], { ...NOTHING, message: "Draft saved." }],
    [
      ["edit", "save", "it works", "it goes live", "edit more"],
      { ...UNSAVED, message: "Draft saved." },
    ],
    [
      ["edit", "save", "it works", "it goes live", "edit more", "undo"],
      { ...NOTHING, message: UNDONE_MORE },
    ],
    [
      ["edit", "save", "it works", "edit more", "it goes live"],
      { ...UNSAVED, message: "Draft saved." },
    ],
    [
      ["edit", "save", "it works", "edit more", "it goes live", "undo"],
      { ...NOTHING, message: UNDONE_MORE },
    ],
    [["edit", "save", "it works", "it goes live", "edit more", "save", "it works"], DONE],

    // An open review says it itself, and a message only when the review can't.
    [["edit", "open the review", "save", "it works"], { ...DONE, message: "" }],
    [
      ["edit", "open the review", "save", "it works", "it goes live"],
      { ...NOTHING, message: "Draft saved." },
    ],
    [["edit", "open the review", "save", "it works", "type as text"], UNSAVED],
    [
      ["edit", "open the review", "save", "type as text", "it works"],
      { ...UNSAVED, message: SAVED },
    ],
    [["edit", "open the review", "save", "it fails"], { ...FAILED, message: "" }],

    // The page can save without an edit, for example over a newer draft of somebody else.
    [["save"], { ...SAVING, verdict: "Nothing to save" }],
    [["save", "it works"], DONE],
    [
      ["save", "it fails"],
      {
        ...FAILED,
        verdict: "Nothing to save",
        toolbar: "No changes yet",
        button: "Save draft, off",
      },
    ],
  ])("is true after %j", async (events, expected) => {
    const { editor, happens } = open(LIVE);
    for (const event of events) await happens[event]();
    expect(said(editor())).toEqual(expected);
  });

  it("counts the changes of a draft that was opened, until it goes live as it is", async () => {
    const { editor, happens } = open(DRAFT);
    expect(said(editor())).toEqual({ ...NOTHING, toolbar: "Draft, 1 change" });
    await happens.save();
    await happens["it works"]();
    // The review was open already, and it says so itself.
    expect(said(editor())).toEqual({ ...DONE, message: "" });
    happens["it goes live"]();
    expect(said(editor())).toEqual(NOTHING);
  });
});
