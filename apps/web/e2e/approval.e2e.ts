import { looksOf } from "./looks";
import { expect, test } from "./test";

const SPANISH_FARM =
  /^Round 1, Spanish Farm\. Army Battlefield, 20 minutes\. France attacks, Britain /;

test("an officer prepares tonight's event", { tag: "@every-browser" }, async ({ editor, page }) => {
  const causeways = page.getByRole("button", { name: /^Round \d+, Causeways\. Army Conquest, / });

  await test.step("the sample is open and can be changed", async () => {
    await expect(editor.round(1)).toHaveAccessibleName(SPANISH_FARM);
    await expect(editor.selected).toHaveAccessibleName(/^Round 1, /);
    await expect(causeways).toHaveAccessibleName(/^Round 4, /);
  });

  await test.step("a copy has its own rules", async () => {
    await editor.button("Duplicate").click();
    await editor.expectMaps(
      "Spanish Farm",
      "Spanish Farm",
      "Highlands",
      "Fort Christina",
      "Causeways",
    );
    await expect(editor.selected).toHaveAccessibleName(/^Round 2, /);
    await editor.button("Swap sides").click();
    await editor.type("round_time_minutes", 15);
    await expect(editor.round(2)).toHaveAccessibleName(
      /15 minutes\. Britain attacks, France defends/,
    );
    await expect(editor.round(1)).toHaveAccessibleName(SPANISH_FARM);
  });

  await test.step("a round moves and stays selected", async () => {
    await editor.button(/^Move down/).click();
    await expect(editor.selected).toHaveAccessibleName(/^Round 3, /);
    await editor.button(/^Move down/).click();
    await expect(editor.selected).toHaveAccessibleName(/^Round 4, Spanish Farm\. .*15 minutes/);
    await expect(editor.selected).toBeInViewport({ ratio: 1 });
    await expect(editor.round(1)).toHaveAccessibleName(SPANISH_FARM);
  });

  await test.step("a map is added in a mode that it is listed for", async () => {
    await editor.button("Add map").click();
    const mode = editor.dialog.getByRole("button", { name: /^Army Assault/ });
    await mode.click();
    await expect(mode).toContainText("51");
    await editor.dialog.getByRole("button", { name: /^Autumn Watch/ }).click();
    await editor.dialog.getByRole("button", { name: "Add map", exact: true }).click();
    await expect(editor.rounds).toHaveCount(6);
    await expect(editor.round(6)).toHaveAccessibleName(/^Round 6, Autumn Watch\. Army Assault, /);
  });

  await test.step("trying a number of players shows what would be skipped", async () => {
    const players = page.getByRole("textbox", { name: "Number of players to try" });
    const before = await editor.config();
    await editor.button("Try 25 players").click();
    await expect(causeways).toHaveAccessibleName(/^Round 5, .*Skipped with 25 players/);
    const why = editor.row(5).getByRole("button", { name: /^Skipped, needs 50/ });
    await why.click();
    await editor.expectFocusIn("population");
    await editor.button("Try 80 players").click();
    await expect(causeways).not.toHaveAccessibleName(/Skipped/);
    await players.fill("49");
    await expect(causeways).toHaveAccessibleName(/Skipped with 49 players/);
    await players.fill("50");
    await expect(causeways).not.toHaveAccessibleName(/Skipped/);
    expect(await editor.config()).toBe(before);
    await expect(editor.undo).toBeEnabled();
  });

  await test.step("a problem blocks the download until it is fixed", async () => {
    await editor.review();
    const problem = page.getByRole("listitem").filter({ hasText: "protection is 8 seconds" });
    await expect(editor.button("Download .txt")).toBeDisabled();
    await problem.getByRole("button", { name: "Show me" }).click();
    await editor.expectFocusIn("spawn_immunity_timer");
    await expect(editor.selected).toHaveAccessibleName(/^Round 5, Causeways/);
    await editor.type("round_time_minutes", 22);
    await editor.button("Back to review").click();
    await expect(editor.button(/^5\. Causeways, 22 minutes/)).toBeVisible();
    await editor.button("Set to 5 seconds").click();
    await expect(page.getByText("Ready to export", { exact: true })).toBeVisible();
  });

  await test.step("the config view follows every step", async () => {
    await editor.button("Back to editing").click();
    await editor.openRound(4);
    await editor.command("View config");
    const looks = (index: number) => looksOf(editor.line("map_name", index));
    await expect.poll(async () => (await looks(3)) !== (await looks(0))).toBe(true);
    expect(await looks(1)).toBe(await looks(0));

    const time = editor.line("round_time_minutes", 3);
    await expect(time).toHaveText(/round_time_minutes 15$/);
    const usual = await looksOf(time);
    await editor.button("More round time").click();
    await expect(time).toHaveText(/round_time_minutes 20$/);
    await expect.poll(() => looksOf(time), { intervals: [20] }).not.toBe(usual);
    await editor.undo.click();
    await expect(time).toHaveText(/round_time_minutes 15$/);

    await editor.line("friendly_fire", 3).click();
    await editor.expectFocusIn("friendly_fire");
    await editor.line("population_medium_min_players").click();
    await editor.expectFocusIn("population_medium_min_players");
    await expect(page.getByRole("region", { name: "Server settings" })).toBeVisible();
  });

  await test.step("the file has everything that was arranged", async () => {
    await editor.review();
    const file = await editor.download("Download .txt");
    expect(file.name).toBe("friday-lineup.txt");
    expect(file.text.match(/^!map_rotation start$/gm)).toHaveLength(6);
    expect(file.text.match(/^!map_rotation end$/gm)).toHaveLength(6);
    expect(file.text).toContain("server_admin_password <ADMIN_PASSWORD>");
    expect(file.text).not.toContain("••");
    await expect(page.getByRole("status").filter({ hasText: /^Exported/ })).toBeVisible();
  });
});
