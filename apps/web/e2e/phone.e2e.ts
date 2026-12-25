import type { Locator } from "@playwright/test";

import { expect, test, WINDOWS } from "./test";

test.use(WINDOWS[390]);

/** The part of the page that scrolls around an element. */
const scrollerOf = (element: Locator) =>
  element.evaluateHandle((node) => {
    let box = node.parentElement!;
    while (box.scrollHeight <= box.clientHeight || getComputedStyle(box).overflowY === "visible") {
      box = box.parentElement!;
    }
    return box;
  });

test.describe("on a phone", { tag: ["@every-browser", "@phone"] }, () => {
  test("the list comes back at the same place", async ({ editor, page }) => {
    await editor.openLongRotation();
    const list = await scrollerOf(editor.round(1));
    await list.evaluate((box) => box.scrollTo(0, 1100));
    const place = await list.evaluate((box) => box.scrollTop);
    expect(place).toBeGreaterThan(1000);
    // The player count stays at the top of the list.
    const slider = page.getByRole("slider", { name: "Number of players to try" });
    await expect(slider).toBeInViewport({ ratio: 0.9 });

    const inTheMiddle = await editor.rounds.evaluateAll((rounds) =>
      rounds.findIndex((round) => round.getBoundingClientRect().top > innerHeight / 2),
    );
    const number = inTheMiddle + 1;
    const name = (await editor.maps())[inTheMiddle]!;
    await editor.round(number).tap();
    const pane = page.getByRole("region", { name: "Selected round" });
    await expect(pane).toBeVisible();
    await expect.poll(async () => (await pane.boundingBox())!.x).toBe(0);
    expect((await pane.boundingBox())!.width).toBe(390);

    const heading = page.getByRole("heading", { name, exact: true });
    await editor.button("Add a rule").scrollIntoViewIfNeeded();
    await expect(heading).toBeInViewport({ ratio: 1 });
    await editor.button("More round time").tap();
    await editor.button("Back to list").tap();
    await expect(editor.round(number)).toBeVisible();
    await expect
      .poll(async () => Math.abs((await list.evaluate((box) => box.scrollTop)) - place))
      .toBeLessThan(2);

    await editor.button(new RegExp(`^Actions for round ${number}, `)).tap();
    await page.getByRole("menuitem", { name: "Move up" }).tap();
    await expect(editor.round(number - 1)).toHaveAccessibleName(new RegExp(`, ${name}\\. `));
  });

  test("a long player range takes no room from the name of a map", async ({ editor }) => {
    await editor.openLongRotation();
    await editor.openRound(1);
    // All but the third range, which has the longest words.
    await editor.button(/^50–99 players/).tap();
    await editor.button("Back to list").tap();
    const row = editor.row(1);
    await expect(row).toContainText("Needs under 50, 100+");
    const name = row.getByText((await editor.maps())[0]!, { exact: true });
    expect(await name.evaluate((text) => text.scrollWidth <= text.clientWidth)).toBe(true);
  });

  test("the message about new rounds doesn't cover them", async ({ editor, page }) => {
    const slider = page.getByRole("slider", { name: "Number of players to try" });
    const expectInSight = async (...numbers: number[]) => {
      await expect(editor.message).toBeVisible();
      await expect
        .poll(async () => {
          const top = (await slider.boundingBox())!;
          const bottom = (await editor.message.boundingBox())!;
          const rows = await Promise.all(
            numbers.map(async (number) => (await editor.row(number).boundingBox())!),
          );
          return rows.map(({ y, height }) => y > top.y + top.height && y + height < bottom.y);
        })
        .toEqual(numbers.map(() => true));
    };
    await editor.button("Add map").tap();
    for (const map of [/^Autumn Watch/, /^Arendan River/, /^Black Forest/]) {
      await editor.dialog.getByRole("button", { name: map }).tap();
    }
    await editor.dialog.getByRole("button", { name: "Add 3 maps" }).tap();
    await expect(editor.message).toContainText("Added 3 maps as rounds 5 to 7");
    await expectInSight(5, 6, 7);

    // This message is longer, and the copy is the last round.
    await editor.act(7, "Duplicate");
    await expect(editor.message).toContainText("Copied ");
    await expectInSight(8);
  });

  test("a file with more rounds opens at the top of the list", async ({ editor, page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await editor.openLongRotation();
    const list = await scrollerOf(editor.round(1));
    // The list moves once it is drawn. A tap would make the browser scroll as well.
    await page.evaluate(() => new Promise(requestAnimationFrame));
    expect(await list.evaluate((box) => box.scrollTop)).toBe(0);
  });

  test("everything in the list is big enough for a finger", async ({ editor, page }) => {
    await editor.openLongRotation();
    const controls = page
      .getByRole("region", { name: "Config builder" })
      .locator("button, nav input:not([type=range])");
    const small = await controls.evaluateAll((elements) =>
      elements
        .filter((element) => element.checkVisibility() && !element.closest("[inert]"))
        // These are only shortcuts: the round has the same rules, and its menu moves it.
        .filter((element) => !/^(Go to the|Drag to) /.test(element.getAttribute("title") ?? ""))
        .map((element) => ({ element, height: element.getBoundingClientRect().height }))
        .filter(({ height }) => height < 40)
        .map(({ element, height }) => `${element.ariaLabel ?? element.textContent}: ${height}`),
    );
    expect(small).toEqual([]);
  });

  test("an officer prepares tonight's event", async ({ editor, page }) => {
    await editor.round(1).tap();
    await editor.button("Duplicate").tap();
    await editor.button("Swap sides").tap();
    await editor.type("round_time_minutes", 15);
    await editor.button("Back to list").tap();
    await expect(editor.round(2)).toHaveAccessibleName(/15 minutes\. Britain attacks, France/);
    await expect(editor.round(1)).toHaveAccessibleName(/20 minutes\. France attacks, Britain/);
    await editor.act(2, "Move down");
    await editor.expectMaps(
      "Spanish Farm",
      "Highlands",
      "Spanish Farm",
      "Fort Christina",
      "Causeways",
    );

    await editor.button("Add map").tap();
    await editor.pick(editor.dialog.getByRole("button", { name: /^Mode: / }), /^Army Assault/);
    await editor.dialog.getByRole("button", { name: /^Autumn Watch/ }).tap();
    await editor.dialog.getByRole("button", { name: "Add map", exact: true }).tap();
    await expect(page.getByRole("heading", { name: "Autumn Watch" })).toBeVisible();
    await editor.button("Back to list").tap();
    await expect(editor.round(6)).toHaveAccessibleName(/^Round 6, Autumn Watch\. Army Assault/);

    await editor.button("Try 25 players").tap();
    await editor
      .row(5)
      .getByRole("button", { name: /^Skipped, needs 50/ })
      .tap();
    await expect(editor.field("population")).toBeInViewport();
    await expect(page.getByRole("heading", { name: "Causeways" })).toBeVisible();

    await editor.review();
    await expect(editor.button("Download .txt")).toBeDisabled();
    const problem = page.getByRole("listitem").filter({ hasText: "protection is 8 seconds" });
    await problem.getByRole("button", { name: "Show me" }).tap();
    await expect(editor.field("spawn_immunity_timer")).toBeInViewport();
    await editor.type("spawn_immunity_timer", 5);
    await editor.button("Back to review").tap();
    await expect(page.getByText("Ready to export", { exact: true })).toBeVisible();
    const file = await editor.download("Download .txt");
    expect(file.name).toBe("friday-lineup.txt");
    expect(file.text.match(/^map_name .+$/gm)).toEqual([
      "map_name SpanishFarm",
      "map_name Highlands",
      "map_name SpanishFarm",
      "map_name FortChristiana",
      "map_name Causeways",
      "map_name AutumnWatch",
    ]);
  });
});
