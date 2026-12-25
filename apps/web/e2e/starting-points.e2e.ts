import type { Editor } from "./editor";
import { expect, test } from "./test";

async function startFrom(editor: Editor, name: RegExp): Promise<void> {
  await editor.command("New");
  await editor.dialog.getByRole("button", { name }).click();
  await expect(editor.dialog).toHaveCount(0);
}

test("a new rotation protects the work that is open", async ({ editor, page }) => {
  await editor.button("More round time").click();
  await editor.command("New");
  await expect(editor.dialog).toContainText("1 change you haven't exported");
  await editor.button(/^Naval event/).click();
  await expect(editor.round(1)).toHaveAccessibleName(/Naval Battlefield/);
  await page.keyboard.press("Control+z");
  await editor.expectMaps("Spanish Farm", "Highlands", "Fort Christina", "Causeways");
  await expect(editor.round(1)).toHaveAccessibleName(/25 minutes/);
});

test("a naval event only shows rules for the sea", async ({ editor, page }) => {
  await startFrom(editor, /^Naval event/);
  const labels = await editor.rounds.evaluateAll((rounds) =>
    rounds.map((round) => round.ariaLabel),
  );
  expect(labels.every((label) => label?.includes(". Naval "))).toBe(true);
  await expect(page.getByRole("heading", { name: /^Ships/ })).toBeVisible();
  await page.getByRole("heading", { name: /^Spawning/ }).click();
  await expect(editor.field("spawn_immunity_timer")).toBeVisible();
  await expect(page.getByText("Cavalry respawn")).toHaveCount(0);

  await editor.field("faction_attacking").getByRole("button").click();
  await expect(page.getByRole("listbox")).toContainText("These nations fight on land only.");
  await expect(page.getByRole("option", { name: "Prussia" })).toBeDisabled();
});

test("Frontlines has its own sides", async ({ editor, page }) => {
  await startFrom(editor, /^Frontlines/);
  const attackers = editor.field("faction_attacking").getByRole("button");
  await expect(attackers).toContainText(/Allied|Central/);
  await attackers.click();
  await expect(page.getByRole("option")).toHaveCount(2);
  await expect(page.getByRole("option", { name: "Prussia" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(await editor.config()).toMatch(/^frontlines_mode true$/m);
});

test("a blank setup leads to the first round", async ({ editor, page }) => {
  await startFrom(editor, /^Blank setup/);
  await expect(page.getByText("Your rotation is empty")).toBeVisible();
  await editor.review();
  const problem = page.getByRole("listitem").filter({ hasText: "The rotation is empty" });
  await expect(editor.button("Download .txt")).toBeDisabled();
  await problem.getByRole("button", { name: "Add map" }).click();
  await editor.dialog.getByRole("button", { name: /^Melee Arena/ }).click();
  await editor.dialog.getByRole("button", { name: /^Castle Arena/ }).click();
  await editor.dialog.getByRole("button", { name: "Add map", exact: true }).click();
  await editor.expectMaps("Castle Arena");
  await expect(page.getByRole("heading", { name: /^Arena rounds/ })).toBeVisible();
});
