import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";

import { ODD_FILE } from "./files";
import { buttonsOf, findWeakText, sidewaysScrollers } from "./looks";
import { expect, test, WINDOWS } from "./test";
import { VIEWS } from "./views";

/** These list the rounds, so 30 of them make a scrollbar where 4 don't. */
const LONG = ["list", "skipped rounds", "config", "copy rules", "review"];

/** Waits until nothing slides or fades any more, so that every color is the one that stays. */
const settle = (page: Page) =>
  page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== "running"),
  );

async function expectToBeReadable(page: Page): Promise<void> {
  await settle(page);
  expect.soft(await sidewaysScrollers(page)).toEqual([]);
  expect.soft(await findWeakText(page)).toEqual([]);
  const { violations } = await new AxeBuilder({ page }).analyze();
  const found = violations.map(({ id, help, nodes }) => [id, help, nodes[0]?.html]);
  expect.soft(found).toEqual([]);
}

for (const [width, window] of Object.entries(WINDOWS)) {
  test.describe(`at ${width} px`, () => {
    test.use(window);

    const states = [
      ...VIEWS.map((view) => ({ ...view, rounds: 4 })),
      ...VIEWS.filter((view) => LONG.includes(view.name)).map((view) => ({ ...view, rounds: 30 })),
    ];
    for (const { name, open, rounds } of states) {
      test(`${name}, ${rounds} rounds`, async ({ editor, page }) => {
        if (rounds === 30) await editor.openLongRotation();
        await open(editor);
        await expectToBeReadable(page);
      });
    }

    test("only the way out looks usable while the text is edited", async ({ editor, page }) => {
      await editor.command("View config");
      await editor.button("Edit as text").click();
      await settle(page);
      const buttons = await buttonsOf(page);
      const usable = buttons.filter(({ isCovered }) => !isCovered);
      expect(usable.map(({ name, opacity }) => [name, opacity])).toEqual([
        ["Close the config", 1],
        ["Cancel", 1],
        ["Done", 1],
      ]);
      const covered = buttons.filter(({ isCovered }) => isCovered);
      expect(covered.map(({ name }) => name)).toContain("Review & export");
      expect(covered.filter(({ opacity }) => opacity > 0.5)).toEqual([]);
    });

    // Letters, boxes to type in and scrollbars have other sizes in every browser.
    const tag = width === "390" ? ["@every-browser", "@phone"] : "@every-browser";
    test("nothing needs more width than there is", { tag }, async ({ editor, page }) => {
      await editor.openLongRotation();
      const expectToFit = async (view: string) => {
        await settle(page);
        expect.soft(await sidewaysScrollers(page), view).toEqual([]);
      };
      await expectToFit("list");
      await editor.openRound(1);
      await expectToFit("round");
      await editor.openServerSettings();
      await expectToFit("server settings");
      await editor.showList();
      await editor.button("Add map").click();
      await expectToFit("add maps");
      await page.keyboard.press("Escape");
      await editor.review();
      await expectToFit("review");
    });
  });
}

// Browsers don't agree on whether the keys can scroll a box without a button in it.
test("a long report can be read", { tag: "@every-browser" }, async ({ editor, page }) => {
  await editor.pickFile(ODD_FILE);
  for (const { viewport } of Object.values(WINDOWS)) {
    await page.setViewportSize(viewport);
    await expectToBeReadable(page);
  }
});

// It takes no editor, which would fail because of what the browser says about the crash.
test("the page after a crash can be read", async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(window, "ResizeObserver"));
  await page.goto("/website/");
  await expect(page.getByRole("alert")).toContainText("The builder stopped working");
  for (const { viewport } of Object.values(WINDOWS)) {
    await page.setViewportSize(viewport);
    await expectToBeReadable(page);
  }
});

test.describe("in a page that saves drafts", () => {
  test.use({ start: "host" });

  test("a draft can be read before and after it is saved", async ({ editor, page }) => {
    await page.getByRole("radio", { name: "Dashboard" }).click();
    await editor.button("More round time").click();
    await expectToBeReadable(page);
    await editor.review();
    await expectToBeReadable(page);
    await editor.button("Save draft").last().click();
    await expect(page.getByRole("region", { name: "Save" })).toContainText("Draft saved.");
    await expectToBeReadable(page);
  });
});

test.describe("in a page with a long title", () => {
  test.use({ start: "host" });

  /** Without its padding, which may lie under the next one. */
  const placeOf = (part: Locator) =>
    part.evaluate((element) => {
      const { left, right } = element.getBoundingClientRect();
      const { paddingLeft, paddingRight } = getComputedStyle(element);
      return { left: left + parseFloat(paddingLeft), right: right - parseFloat(paddingRight) };
    });

  test(
    "the title doesn't cover the name of the config or the state",
    { tag: "@every-browser" },
    async ({ editor, page }) => {
      const title = page.getByText("Holdfast Config Builder", { exact: true });
      const name = page.getByRole("textbox", { name: "Config name" });
      const state = page.getByText("No changes yet", { exact: true });
      for (const width of [320, 344, 360, 390, 430, 520, 659, 660, 768, 1024]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(editor.button("More")).toBeVisible({ visible: width < 660 });
        const parts = [name, state, editor.undo];
        if (await title.isVisible()) parts.unshift(title);
        const places = await Promise.all(parts.map(placeOf));
        for (const [index, { right }] of places.slice(0, -1).entries()) {
          expect.soft(right, `part ${index} at ${width} px`).toBeLessThan(places[index + 1]!.left);
        }
        const { left, right } = places.at(-3)!;
        expect.soft(right - left, `the name at ${width} px`).toBeGreaterThan(48);
      }
      await expect(title).toBeVisible();
    },
  );

  test(
    "a picture in its place is seen whole",
    { tag: "@every-browser" },
    async ({ editor, page }) => {
      const title = page.getByText("Holdfast Config Builder", { exact: true });
      await title.evaluate((place) => {
        const logo = new Image();
        const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="32"/>';
        logo.src = `data:image/svg+xml,${encodeURIComponent(drawing)}`;
        logo.alt = "Our logo";
        place.replaceChildren(logo);
      });
      const logo = page.getByRole("img", { name: "Our logo" });
      const sizes: number[] = [];
      for (const width of [360, 390, 660, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(editor.button("More")).toBeVisible({ visible: width < 660 });
        const { x, ...size } = (await logo.boundingBox())!;
        const { right } = await placeOf(logo.locator(".."));
        expect.soft(x + size.width, `its end at ${width} px`).toBeLessThan(right + 1);
        expect.soft(size.width / size.height, `its shape at ${width} px`).toBeCloseTo(120 / 32, 0);
        sizes.push(size.width);
      }
      expect(sizes.at(-1)).toBe(120);
      expect(sizes[0]).toBeGreaterThan(30);
      // For a picture that has its height from the page.
      await expect(logo).toHaveCSS("object-fit", "contain");
    },
  );
});

test.describe("for somebody who asked for less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("nothing slides or fades", async ({ editor, page }) => {
    const moving = () =>
      page.evaluate(() =>
        document
          .getAnimations()
          .map((animation) => Number(animation.effect!.getComputedTiming().endTime))
          .filter((duration) => duration > 50),
      );
    await editor.button("Duplicate").click();
    expect(await moving()).toEqual([]);
    await editor.command("View config");
    expect(await moving()).toEqual([]);
    await editor.button("Add map").click();
    expect(await moving()).toEqual([]);
  });
});
