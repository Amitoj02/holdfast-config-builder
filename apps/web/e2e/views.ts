import { expect } from "@playwright/test";

import type { Editor } from "./editor";
import { ODD_FILE } from "./files";

export interface View {
  readonly name: string;
  /** Goes there from the sample or from the long rotation. */
  readonly open: (editor: Editor) => Promise<void>;
}

const rules = async (editor: Editor, name: RegExp) => {
  await editor.openRound(1);
  // With a key, because the button moves while the page of a round slides in.
  await editor.button("Add a rule").press("Enter");
  await editor.page.getByRole("menuitem", { name }).click();
};
const start = async (editor: Editor, name: RegExp) => {
  await editor.command("New");
  await editor.button(name).click();
  await expect(editor.dialog).toHaveCount(0);
};

/** Every view and every dialog of the editor. */
export const VIEWS: readonly View[] = [
  { name: "list", open: async () => {} },
  { name: "skipped rounds", open: (editor) => editor.button("Try 25 players").click() },
  { name: "round", open: (editor) => editor.openRound(2) },
  {
    name: "round with a problem",
    open: async (editor) => {
      await editor.openRound(4);
      await editor.page.getByRole("heading", { name: /^Spawning/ }).click();
      await editor.page.getByRole("heading", { name: /^Players and balance/ }).click();
    },
  },
  {
    name: "class limits",
    open: async (editor) => {
      await rules(editor, /^Class limits/);
      await editor.button("Add a class limit").click();
    },
  },
  {
    name: "other rules",
    open: async (editor) => {
      await rules(editor, /^Sapper supplies/);
      await rules(editor, /^Melee weapons only/);
      await rules(editor, /^Name shown to players/);
    },
  },
  {
    name: "ships",
    open: async (editor) => {
      await start(editor, /^Naval event/);
      await editor.openRound(1);
    },
  },
  {
    name: "arena",
    open: async (editor) => {
      await editor.openRound(1);
      await editor.button("Change map").click();
      await editor.dialog.getByRole("searchbox").fill("castle arena");
      await editor.dialog.getByRole("button", { name: /^Castle Arena/ }).click();
      // On a phone, the first button like this picks the mode of the list.
      const mode = editor.dialog.getByRole("button", { name: /^Mode: Army/ }).last();
      await editor.pick(mode, "Melee Arena");
      await editor.dialog.getByRole("button", { name: "Change map" }).click();
      await expect(editor.dialog).toHaveCount(0);
    },
  },
  {
    name: "empty rotation",
    open: (editor) => start(editor, /^Blank setup/),
  },
  { name: "server settings", open: (editor) => editor.openServerSettings() },
  {
    name: "voting",
    open: async (editor) => {
      await editor.openServerSettings();
      await editor.page.getByRole("switch", { name: "Players vote for the next round" }).click();
      await editor.page.getByLabel("Admin password", { exact: true }).fill("not-a-real-password-1");
    },
  },
  {
    name: "message",
    open: async (editor) => {
      await editor.openRound(1);
      await editor
        .button(/^Duplicate( round)?$/)
        .last()
        .click();
      await expect(editor.message).toBeVisible();
    },
  },
  { name: "config", open: (editor) => editor.command("View config") },

  {
    name: "modes",
    open: async (editor) => {
      await editor.openRound(1);
      await editor.button(/^Mode: /).click();
    },
  },
  {
    name: "sides",
    open: async (editor) => {
      await editor.openRound(1);
      await editor.field("faction_attacking").getByRole("button").click();
    },
  },
  {
    name: "rules to add",
    open: async (editor) => {
      await editor.openRound(1);
      await editor.button("Add a rule").click();
    },
  },
  { name: "add maps", open: (editor) => editor.button("Add map").click() },
  {
    name: "maps of a mode",
    open: async (editor) => {
      const { dialog } = editor;
      await editor.button("Add map").click();
      if (editor.isNarrow)
        await editor.pick(dialog.getByRole("button", { name: /^Mode: / }), /^Army Siege/);
      else await dialog.getByRole("button", { name: /^Army Siege/ }).click();
      await dialog.getByRole("button", { name: /^Fort Darial/ }).click();
      await dialog.getByRole("button", { name: /^Show \d+ maps not listed/ }).click();
    },
  },
  {
    name: "another map",
    open: async (editor) => {
      await editor.openRound(4);
      await editor.button("Change map").click();
      await editor.dialog.getByRole("searchbox").fill("fort");
      await editor.dialog.getByRole("button", { name: /^Fort Pierre/ }).click();
    },
  },
  {
    name: "copy rules",
    open: async (editor) => {
      await editor.act(1, "Copy rules to other rounds");
      await editor.dialog.getByText("Friendly fire", { exact: true }).click();
      await editor.button("Choose all").click();
    },
  },
  { name: "find a setting", open: (editor) => editor.command("Find a setting") },
  {
    name: "new rotation",
    open: async (editor) => {
      await editor.openRound(1);
      await editor.button("More round time").click();
      if (editor.isNarrow) await editor.showList();
      await editor.command("New");
    },
  },
  { name: "open a file", open: (editor) => editor.command("Open .txt") },
  { name: "opened file", open: (editor) => editor.pickCommunityNight() },
  { name: "long report", open: (editor) => editor.pickFile(ODD_FILE) },
  {
    name: "missing shared file",
    open: async (editor) => {
      await editor.pickCommunityNight();
      await editor.button("Open without it").click();
      await editor.openRound(2);
    },
  },
  {
    name: "review of a missing shared file",
    open: async (editor) => {
      await editor.pickCommunityNight();
      await editor.button("Open without it").click();
      await editor.review();
    },
  },
  {
    name: "shared rules",
    open: async (editor) => {
      await editor.openCommunityNight();
      await editor.openRound(3);
      await editor.page.getByRole("heading", { name: /^Shared rules/ }).click();
      await editor.page.getByRole("heading", { name: /^Kept from your file/ }).click();
    },
  },
  {
    name: "shared change",
    open: async (editor) => {
      await editor.openCommunityNight();
      await editor.openRound(2);
      await editor.button("More respawn").click();
      await expect(editor.dialog).toBeVisible();
    },
  },
  { name: "review", open: (editor) => editor.review() },
  {
    name: "review of a change",
    open: async (editor) => {
      await editor.openRound(1);
      await editor.button("More round time").click();
      if (editor.isNarrow) await editor.showList();
      await editor.review();
      await editor.button("Set to 5 seconds").click();
    },
  },
  {
    name: "config as text",
    open: async (editor) => {
      await editor.command("View config");
      await editor.button("Edit as text").click();
    },
  },
];
