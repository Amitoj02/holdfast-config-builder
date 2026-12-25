import type { Page } from "@playwright/test";

import type { Editor } from "./editor";
import { expect, test, WINDOWS } from "./test";

test.use({ start: "host" });

const dashboard = (page: Page) => page.getByRole("radio", { name: "Dashboard" });
const state = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });

/** All of the work that a person could miss after the page around the editor has changed. */
async function workIn({ page, ...editor }: Editor, config: string): Promise<unknown> {
  return {
    config,
    rounds: await editor.rounds.evaluateAll((rounds) => rounds.map((round) => round.ariaLabel)),
    selected: await editor.selected.getAttribute("aria-label"),
    undo: await editor.undo.getAttribute("aria-label"),
    redo: await page.getByRole("button", { name: /^Redo: / }).getAttribute("aria-label"),
    players: await page.getByRole("textbox", { name: "Number of players to try" }).inputValue(),
  };
}

test("the work survives a change of the page around it", async ({ editor, page }) => {
  await editor.button("Duplicate").click();
  await editor.button("Swap sides").click();
  await editor.button("More round time").click();
  await editor.undo.click();
  await editor.button("Try 25 players").click();
  await editor.command("View config");
  const before = await workIn(editor, await editor.config());
  await expect(page.getByText("Holdfast Config Builder", { exact: true })).toBeVisible();

  await dashboard(page).click();
  await expect(editor.button("Review & save")).toBeVisible();
  await expect(page.getByText("Holdfast Config Builder", { exact: true })).toHaveCount(0);
  await expect(editor.button("Open .txt")).toHaveCount(0);
  await expect(editor.configText).toBeVisible();
  expect(await workIn(editor, await editor.config())).toEqual(before);
});

test("saving a draft never sounds as if the server had changed", async ({ editor, page }) => {
  await dashboard(page).click();
  await editor.button("More round time").click();
  await expect(state(page, "Unsaved changes")).toBeVisible();
  const before = await editor.config();
  await editor.button("Save draft").first().click();
  await expect(editor.message).toContainText("Draft saved. The running server has not changed.");
  await expect(state(page, "Draft saved").first()).toBeVisible();

  await editor.selected.focus();
  await page.keyboard.press("Control+z");
  await expect(editor.round(1)).toHaveAccessibleName(/20 minutes/);
  await page.keyboard.press("Control+Shift+z");
  await expect(editor.round(1)).toHaveAccessibleName(/25 minutes/);
  expect(await editor.config()).toBe(before);
});

test("a problem doesn't stop anybody from saving a draft", async ({ editor, page }) => {
  await dashboard(page).click();
  await editor.button("More round time").click();
  await editor.review();
  await expect(page.getByText("1 problem to fix before this can go live")).toBeVisible();
  const save = page.getByRole("region", { name: "Review" }).getByRole("button", {
    name: "Save draft",
  });
  await save.click();
  await expect(page.getByRole("region", { name: "Save" })).toContainText(
    "Draft saved. The running server has not changed.",
  );
  await expect(editor.message).toHaveCount(0);
});

test("undoing a saved change leaves something to save", async ({ editor, page }) => {
  await dashboard(page).click();
  await editor.button("More round time").click();
  await editor.button("Save draft").first().click();
  await expect(state(page, "Draft saved").first()).toBeVisible();
  await editor.undo.click();
  await expect(state(page, "Unsaved changes")).toBeVisible();
});

test("a save that fails says why and loses nothing", async ({ editor, page }) => {
  await dashboard(page).click();
  await editor.button("More round time").click();
  await page.getByRole("checkbox", { name: "Refuse to save" }).check();
  await editor.review();
  const review = page.getByRole("region", { name: "Review" });
  await review.getByRole("button", { name: "Save draft" }).click();
  await expect(review).toContainText("Somebody else saved a newer version.");
  await expect(state(page, "Draft saved")).toHaveCount(0);
  await editor.button("Back to editing").click();
  await expect(editor.round(1)).toHaveAccessibleName(/25 minutes/);
  await expect(state(page, "Unsaved changes")).toBeVisible();
});

test.describe("on a phone", { tag: ["@every-browser", "@phone"] }, () => {
  test.use(WINDOWS[390]);

  test("what came of saving comes into sight", async ({ editor, page }) => {
    await dashboard(page).tap();
    await editor.openRound(1);
    await editor.button("More round time").tap();
    await editor.showList();
    await editor.review();
    const review = page.getByRole("region", { name: "Review" });
    const save = review.getByRole("button", { name: "Save draft" });
    const refuse = page.getByRole("checkbox", { name: "Refuse to save" });
    // Nobody scrolls further than to the button.
    const saveAtTheEdge = async () => {
      await save.evaluate((button) => button.scrollIntoView({ block: "end" }));
      await save.tap();
    };

    await refuse.check();
    await saveAtTheEdge();
    const why = review.getByText("Somebody else saved a newer version.");
    await expect(why).toBeInViewport({ ratio: 1 });

    await refuse.uncheck();
    await saveAtTheEdge();
    const saved = review.getByText("Draft saved. The running server has not changed.");
    await expect(saved).toBeInViewport({ ratio: 1 });
    await expect(editor.message).toHaveCount(0);
  });
});

test("what a page says about its elements doesn't reach the editor", async ({ editor, page }) => {
  const looks = () =>
    page.getByRole("region", { name: "Config builder" }).evaluate((root) => {
      document.getAnimations().forEach((motion) => motion.finish());
      return [...root.querySelectorAll("*")].map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        const { font, color, background, letterSpacing, textTransform } = getComputedStyle(element);
        const box = [x, y, width, height].map(Math.round).join(" ");
        const name = `${element.tagName} ${element.getAttribute("class")}`;
        return [name, box, font, color, background, letterSpacing, textTransform].join(" | ");
      });
    });
  const expectSameWithout = async () => {
    // What the pointer happens to lie over is lit, and that can change between the two looks.
    await page.mouse.move(0, 0);
    const withRules = await looks();
    const turnRules = (isOff: boolean) =>
      page.evaluate((off) => {
        const sheets = [...document.styleSheets];
        sheets.find((sheet) => sheet.href?.endsWith("elements.css"))!.disabled = off;
      }, isOff);
    await turnRules(true);
    expect(withRules).toEqual(await looks());
    await turnRules(false);
  };

  await expectSameWithout();
  await editor.command("View config");
  await editor.openServerSettings();
  await expectSameWithout();
  await editor.button("Add map").click();
  await expect(editor.dialog).toBeVisible();
  await expectSameWithout();
  await page.keyboard.press("Escape");
  await editor.review();
  await expectSameWithout();
});
