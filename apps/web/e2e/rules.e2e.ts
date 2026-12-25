import { expect, test } from "./test";

test("copying rules says what would change before it does", async ({ editor, page }) => {
  const before = await editor.config();
  await editor.act(1, "Copy rules to other rounds");
  await editor.dialog.getByRole("group", { name: "Rules" }).getByText("Friendly fire").click();
  await editor.dialog.getByRole("group", { name: "Rules" }).getByText("Reinforcements").click();
  await editor.button("Choose all").click();
  const siege = editor.dialog.getByRole("listitem").filter({ hasText: "Fort Christina" });
  await expect(siege).toContainText("390 per side");
  await expect(siege).toContainText("500 per side");
  const conquest = editor.dialog.getByRole("listitem").filter({ hasText: "Causeways" });
  await expect(conquest).toContainText("Reinforcements not used in Army Conquest");

  await editor.button(/^Copy to /).click();
  await editor.openRound(3);
  const reinforcements = editor.field("reinforcements_per_faction").getByRole("textbox");
  await expect(reinforcements).toHaveValue("500");
  await expect(page.getByRole("switch", { name: "Friendly fire" })).not.toBeChecked();
  await page.keyboard.press("Control+z");
  await expect(reinforcements).toHaveValue("390");
  await expect(editor.undo).toBeDisabled();
  expect(await editor.config()).toBe(before);
});

test("copying leaves alone what a round reads from a shared file", async ({ editor }) => {
  await editor.openCommunityNight();
  await editor.act(4, "Copy rules to other rounds");
  await editor.dialog.getByRole("group", { name: "Rules" }).getByText("Round time").click();
  const { dialog } = editor;
  await dialog
    .getByRole("group", { name: "Rules" })
    .getByText("Reinforcements", { exact: true })
    .click();
  await dialog.getByRole("group", { name: "Rounds" }).getByText("1. Sharpton").click();
  const round = dialog.getByRole("listitem").filter({ hasText: "1. Sharpton" });
  await expect(round).toContainText("15 minutes");
  await expect(round).toContainText(
    "Reinforcements left alone, because it comes from a shared file.",
  );
  await editor.button("Copy to 1 round").click();
  await editor.openRound(1);
  await expect(editor.field("round_time_minutes").getByRole("textbox")).toHaveValue("20");
  await expect(editor.field("reinforcements_per_faction")).toContainText("Shared by rounds");
});

test("a class limit says what it does to the other classes", async ({ editor, page }) => {
  const limits = async () =>
    (await editor.config()).split("\n").filter((line) => /spawn_override|# Spawn/.test(line));
  await editor.button("Add a rule").click();
  await page.getByRole("menuitem", { name: /^Class limits/ }).click();
  await editor.button("Add a class limit").click();
  expect(await limits()).toEqual(["# Spawn A: attackers", "spawn_override A Rifleman 4"]);
  const warning = page.getByText("Only Riflemen can spawn at A now.");
  await expect(warning).toBeVisible();
  await editor.button("Line Infantry").click();
  await expect(warning).toHaveCount(0);

  await editor
    .button(/^Class: /)
    .first()
    .click();
  await page.keyboard.type("surg");
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(editor.button(/^Class: /).first()).toHaveAccessibleName("Class: Surgeons");
  expect(await limits()).toContain("spawn_override A Surgeon 4");
});

test("a list shows all that is in it", { tag: "@every-browser" }, async ({ editor, page }) => {
  await editor.button("Add a rule").click();
  await expect(page.getByRole("menuitem").last()).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await editor.button("Add map").click();
  await editor.dialog.getByRole("button", { name: /^Highlands/ }).click();
  await editor.button(/^Mode for Highlands: /).click();
  await expect(page.getByRole("option").last()).toBeInViewport({ ratio: 1 });
});

test(
  "a key opens a list where it can be seen",
  { tag: "@every-browser" },
  async ({ editor, page }) => {
    await page.setViewportSize({ width: 1024, height: 500 });
    const opener = editor.button("Add a rule");
    await opener.focus();
    await page.getByRole("heading", { name: "Spanish Farm" }).scrollIntoViewIfNeeded();
    await expect(opener).not.toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitem").first()).toBeInViewport({ ratio: 1 });
  },
);

test("another mode keeps the rules that it doesn't use", async ({ editor, page }) => {
  const before = await editor.config();
  const mode = editor.button(/^Mode: /);
  await editor.openRound(4);
  await mode.click();
  await expect(page.getByRole("listbox")).toContainText("Holdfast's map list doesn't pair them");
  await page.getByRole("option", { name: "Army Battlefield" }).click();
  await expect(editor.message).toContainText(/set aside/i);
  await expect(editor.message.getByRole("button", { name: "Undo" })).toBeVisible();
  expect(await editor.config()).not.toContain("conquest_");
  await editor.pick(mode, "Army Conquest");
  await expect(editor.field("conquest_max_tickets").getByRole("textbox")).toHaveValue("2500");
  expect(await editor.config()).toBe(before);
});

test("another map says what changes, what stays and what is set aside", async ({ editor }) => {
  await editor.openRound(4);
  await editor.button("Change map").click();
  const change = editor.dialog.getByRole("button", { name: "Change map" });
  await expect(change).toBeDisabled();
  await editor.dialog.getByRole("button", { name: /^Any mode/ }).click();
  await editor.dialog.getByRole("button", { name: /^Fort Darial/ }).click();
  await expect(editor.dialog).toContainText(/Changes.*Causeways.*Fort Darial/);
  await expect(editor.dialog).toContainText(/Stays.*20 minutes.*Britain attacks, France defends/);
  await expect(editor.dialog).toContainText(/Set aside.*Ticket rules.*back if you change back/);
  await change.click();
  await editor.expectMaps("Spanish Farm", "Highlands", "Fort Christina", "Fort Darial");
  await editor.message.getByRole("button", { name: "Undo" }).click();
  await expect(editor.round(4)).toHaveAccessibleName(/^Round 4, Causeways\. Army Conquest/);
});

test("picking the other side's nation swaps the two", async ({ editor }) => {
  const attackers = editor.field("faction_attacking").getByRole("button");
  await editor.pick(attackers, "Britain");
  await expect(editor.round(1)).toHaveAccessibleName(/Britain attacks, France defends/);
  await expect(editor.undo).toHaveAccessibleName("Undo: swap sides in round 1");
});

test("a number over the limit stays and is explained", async ({ editor, page }) => {
  await page.getByRole("heading", { name: /^Spawning/ }).click();
  const protection = editor.field("spawn_immunity_timer");
  await editor.type("spawn_immunity_timer", 9);
  await expect(protection).toContainText("Holdfast allows 5 seconds at most");
  await expect(protection.getByRole("textbox")).toHaveValue("9");
  expect(await editor.config()).toMatch(/^spawn_immunity_timer 9$/m);
  // The buttons only go where the game allows.
  await expect(protection.getByRole("button", { name: /^More/ })).toBeDisabled();
  await protection.getByRole("button", { name: /^Less/ }).click();
  await expect(protection.getByRole("textbox")).toHaveValue("5");
  await expect(protection).not.toContainText("Holdfast allows 5 seconds at most");
  await expect(protection.getByRole("button", { name: /^More/ })).toBeDisabled();
});

test("no time limit remembers the time", async ({ editor }) => {
  const time = editor.field("round_time_minutes");
  await editor.type("round_time_minutes", 35);
  await editor.button("No time limit").click();
  await expect(time.getByRole("textbox")).toHaveCount(0);
  await expect(time).toContainText("The round goes on until one side wins.");
  expect(await editor.config()).toMatch(/^round_time_minutes -1$/m);
  await editor.button("No time limit").click();
  await expect(time.getByRole("textbox")).toHaveValue("35");
});
