import { SHORT_FILE } from "./files";
import { expect, test } from "./test";

test("an opened file keeps what the editor doesn't know", async ({ editor, page }) => {
  await editor.pickCommunityNight();
  await editor.button("Open without it").click();
  const config = await editor.config();
  expect(config).toContain("import shared/event-rules.txt");
  expect(config).toMatch(/^regiment_halftime_marker second-half/m);
  expect(config).toContain("# Main event, first half");

  // The missing file may set these rules, so the round can't tell what they are.
  await expect(editor.field("wave_spawn_time_seconds")).toContainText("Unknown");
  await expect(editor.field("wave_spawn_time_seconds").getByRole("textbox")).toHaveCount(0);

  await editor.review();
  await expect(editor.button("Download .txt")).toBeDisabled();
  await editor.addSharedFile();
  await expect(editor.button("Download .txt")).toBeEnabled();

  await editor.button("Use Standard").click();
  await expect(editor.button("Use Standard")).toHaveCount(0);
  await editor.button("Back to editing").click();
  await editor.command("View config");
  await expect(editor.line("network_broadcast_mode")).toHaveText(/ Standard$/);
  const unknown = editor.configText.getByText("regiment_halftime_marker second-half");
  await expect(unknown.locator("..")).toContainText("kept as written");
  await expect(page.getByText(/not-a-real/)).toHaveCount(0);
});

test("webhooks stay hidden on screen and whole in the file", async ({ editor }) => {
  await editor.openCommunityNight();
  await editor.type("round_time_minutes", 20);
  expect(await editor.config()).toMatch(/^discord_webhook_warning_token ••••/m);
  await editor.review();
  const { text } = await editor.download("Download .txt");
  expect(text).not.toContain("••");
  expect(text).toMatch(/^discord_webhook_warning_token not-a-real-token-1$/m);
});

test("a rule from a shared file asks which rounds it is for", async ({ editor, page }) => {
  await editor.openCommunityNight();
  const respawn = editor.field("wave_spawn_time_seconds");
  const seconds = respawn.getByRole("textbox");
  await editor.openRound(2);
  await expect(editor.field("friendly_fire")).toContainText("Shared by rounds 1, 2 and 3");

  await editor.button("More respawn").click();
  await expect(editor.dialog).toHaveAccessibleName(/shared by 3 rounds/);
  await expect(seconds).toHaveValue("15");
  await editor.button(/^Change it in all 3 rounds/).click();
  for (const round of [1, 2, 3]) {
    await editor.openRound(round);
    await expect(seconds).toHaveValue("20");
    await expect(respawn).toContainText("Shared by rounds 1, 2 and 3");
  }

  await editor.openRound(2);
  await editor.button("Less respawn").click();
  await editor.button(/^Change it in round 2 only/).click();
  await expect(seconds).toHaveValue("15");
  await expect(respawn).not.toContainText("Shared by");
  for (const round of [1, 3]) {
    await editor.openRound(round);
    await expect(seconds).toHaveValue("20");
    await expect(respawn).toContainText("Shared by rounds 1 and 3");
  }

  // Round 2 has the other rules of the shared file in its own block now.
  const config = await editor.config();
  const second = config.split("!map_rotation start")[2]!.split("!map_rotation end")[0]!;
  expect(second).not.toContain("import");
  expect(second).toMatch(/^damage_split 50$/m);
  expect(config).toMatch(/^regiment_halftime_marker second-half/m);

  await page.keyboard.press("Control+z");
  await editor.openRound(2);
  await expect(seconds).toHaveValue("20");
  await expect(respawn).toContainText("Shared by rounds 1, 2 and 3");
});

test(
  "Enter asks for whom a typed number is, and doesn't answer that",
  { tag: "@every-browser" },
  async ({ editor, page }) => {
    await editor.openCommunityNight();
    await editor.openRound(2);
    const seconds = editor.field("wave_spawn_time_seconds").getByRole("textbox");
    await seconds.click();
    await page.keyboard.type("45");
    await expect(seconds).toHaveValue("45");
    await expect(editor.dialog).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(editor.dialog).toHaveAccessibleName(/shared by 3 rounds/);
    await page.keyboard.press("Escape");
    await expect(seconds).toHaveValue("15");
    await expect(editor.undo).toHaveAccessibleName(/^Undo: open/);
  },
);

test("a rule that the file doesn't set stays out until somebody asks for it", async ({
  editor,
  page,
}) => {
  await editor.openFile(SHORT_FILE);
  const tickets = editor.field("conquest_max_tickets");
  await expect(tickets).toContainText("This file does not set it.");
  await expect(tickets.getByRole("textbox")).toHaveCount(0);
  const before = (await editor.config()).split("\n");
  expect(before.join("\n")).not.toContain("conquest_max_tickets");

  await tickets.getByRole("button", { name: "Set it here" }).click();
  const value = await tickets.getByRole("textbox").inputValue();
  const after = (await editor.config()).split("\n");
  expect(after.filter((line) => !before.includes(line))).toEqual([`conquest_max_tickets ${value}`]);
  expect(after).toHaveLength(before.length + 1);

  await page.keyboard.press("Control+z");
  await expect(tickets).toContainText("This file does not set it.");
});
