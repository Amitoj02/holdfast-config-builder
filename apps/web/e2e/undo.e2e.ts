import { expect, test } from "./test";

test("quick clicks on one control are one step", async ({ editor, page }) => {
  await page.clock.install();
  const seconds = editor.field("wave_spawn_time_seconds").getByRole("textbox");
  const more = editor.button("More respawn");
  for (let click = 0; click < 4; click++) await more.click();
  await expect(seconds).toHaveValue("30");
  await expect(editor.undo).toHaveAccessibleName(
    "Undo: set respawn to every 30 seconds in round 1",
  );
  await page.clock.fastForward(2000);
  await more.click();
  await expect(seconds).toHaveValue("35");

  await editor.undo.click();
  await expect(seconds).toHaveValue("30");
  await editor.undo.click();
  await expect(seconds).toHaveValue("10");
  await expect(editor.undo).toBeDisabled();
});

test("typing a name is one step", async ({ editor, page }) => {
  await page.getByRole("textbox", { name: "Config name" }).fill("");
  await page.getByRole("textbox", { name: "Config name" }).pressSequentially("Sunday");
  await expect(editor.undo).toHaveAccessibleName("Undo: rename to “Sunday”");
  await editor.undo.click();
  await expect(page.getByRole("textbox", { name: "Config name" })).toHaveValue("Friday Lineup");
  await expect(editor.undo).toBeDisabled();
});

test(
  "Ctrl+Z in a text box is the browser's own",
  { tag: "@every-browser" },
  async ({ editor, page }) => {
    const seconds = editor.field("wave_spawn_time_seconds").getByRole("textbox");
    const name = page.getByRole("textbox", { name: "Config name" });
    await editor.button("More respawn").click();
    await expect(seconds).toHaveValue("15");
    await name.click();
    await page.keyboard.press("End");
    await page.keyboard.type("X");
    await expect(name).toHaveValue("Friday LineupX");
    // One time more than there is to undo in the box: the editor must not go on by itself.
    await page.keyboard.press("Control+z");
    await expect(name).toHaveValue("Friday Lineup");
    await page.keyboard.press("Control+z");
    await expect(seconds).toHaveValue("15");
  },
);

test(
  "Ctrl+Z after a typed number takes the number back",
  { tag: "@every-browser" },
  async ({ editor, page }) => {
    const minutes = editor.field("round_time_minutes").getByRole("textbox");
    await minutes.click();
    await page.keyboard.type("44");
    await page.keyboard.press("Enter");
    await expect(minutes).toHaveValue("44");
    await page.keyboard.press("Control+z");
    await expect(minutes).toHaveValue("20");
    await expect(editor.round(1)).toHaveAccessibleName(/20 minutes/);
    await expect(editor.undo).toBeDisabled();
  },
);

test(
  "Ctrl+Z takes back what is typed and not written yet, and nothing else",
  { tag: "@every-browser" },
  async ({ editor, page }) => {
    await editor.openCommunityNight();
    await editor.openRound(2);
    await editor.button("Swap sides").click();
    const swap = /^Undo: swap sides/;
    await expect(editor.undo).toHaveAccessibleName(swap);

    // It waits until the box is left, because three rounds share it.
    const seconds = editor.field("wave_spawn_time_seconds").getByRole("textbox");
    await seconds.click();
    await page.keyboard.type("45");
    await page.keyboard.press("Control+z");
    await expect(seconds).toHaveValue("15");
    await expect(editor.undo).toHaveAccessibleName(swap);

    const minutes = editor.field("round_time_minutes").getByRole("textbox");
    await minutes.click();
    await page.keyboard.press("Backspace");
    await expect(minutes).toHaveValue("");
    await page.keyboard.press("Control+z");
    await expect(minutes).toHaveValue("25");
    await expect(editor.undo).toHaveAccessibleName(swap);

    // What is typed next takes the place of the number that came back.
    await page.keyboard.type("30");
    await expect(minutes).toHaveValue("30");
    await page.keyboard.press("Control+z");
    await expect(minutes).toHaveValue("25");
    await page.keyboard.press("Control+z");
    await expect(editor.undo).toHaveAccessibleName(/^Undo: open/);
  },
);

test("undo brings back what the changes are compared with", async ({ editor, page }) => {
  await editor.button("More round time").click();
  await editor.command("New");
  await editor.button(/^Blank setup/).click();
  await editor.review();
  await expect(page.getByText("Nothing yet. This is the starting point.")).toBeVisible();
  await editor.undo.click();
  const change = page.getByRole("listitem").filter({ hasText: "Round 1, Spanish Farm" }).last();
  await expect(change).toContainText("Round time changed from 20 minutes to 25 minutes.");
  await editor.undo.click();
  await expect(page.getByText("Nothing yet. This is the starting point.")).toBeVisible();
});

test("a round that comes back is selected", async ({ editor }) => {
  await editor.act(3, "Remove round");
  await expect(editor.rounds).toHaveCount(3);
  await editor.openRound(1);
  await editor.undo.click();
  await expect(editor.selected).toHaveAccessibleName(/^Round 3, Fort Christina/);
});

test("keys outside the editor belong to the page", async ({ editor, page }) => {
  await editor.button("More respawn").click();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press("/");
  await page.keyboard.press("Control+z");
  await expect(editor.field("wave_spawn_time_seconds").getByRole("textbox")).toHaveValue("15");
  await expect(editor.dialog).toHaveCount(0);

  await editor.selected.focus();
  await page.keyboard.press("/");
  await expect(editor.dialog).toHaveAccessibleName("Find a setting");
});
