import { expect, test } from "./test";

test("the preview says what happens when no round fits", async ({ editor, page }) => {
  for (const round of [1, 2, 3]) {
    await editor.openRound(round);
    await editor.field("population").getByRole("button", { name: "0–29 players" }).click();
  }
  const preview = page.getByRole("group", { name: "Try a player count" });
  await editor.button("Try 25 players").click();
  await expect(preview).toContainText("Nothing is set to run with 25 players");
  await preview.getByRole("button", { name: /^Let round 1 run/ }).click();
  await expect(preview).toContainText("1 of 4 rounds can run");
  await expect(editor.round(1)).not.toHaveAccessibleName(/Skipped/);
});

test("the preview doesn't promise an order that the server doesn't keep", async ({
  editor,
  page,
}) => {
  const preview = page.getByRole("group", { name: "Try a player count" });
  const vote = page.getByRole("switch", { name: "Players vote for the next round" });
  await editor.openServerSettings();
  await vote.click();
  await expect(preview).toContainText("the order is open");
  await vote.click();
  await page.getByRole("switch", { name: "Shuffle when the server starts" }).click();
  await expect(preview).toContainText("The order is shuffled");
});
