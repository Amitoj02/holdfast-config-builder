import type { Page } from "@playwright/test";

import type { Editor } from "./editor";
import { expect, test } from "./test";

const SAMPLE = ["Spanish Farm", "Highlands", "Fort Christina", "Causeways"];

/** Where a round is held to drag it, and the middle of the round it is dragged to. */
async function dragFrom(editor: Editor, page: Page, from: number, to: number): Promise<void> {
  const grip = (await editor.row(from).getByTitle("Drag to reorder").boundingBox())!;
  const goal = (await editor.row(to).boundingBox())!;
  const x = grip.x + grip.width / 2;
  await page.mouse.move(x, grip.y + 20);
  await page.mouse.down();
  await page.mouse.move(x, grip.y + 60, { steps: 4 });
  await page.mouse.move(x, goal.y + goal.height - 10, { steps: 8 });
}

test.describe("the list of rounds", { tag: "@every-browser" }, () => {
  test("a dragged round lands where it is let go", async ({ editor, page }) => {
    await dragFrom(editor, page, 1, 3);
    await page.mouse.up();
    await editor.expectMaps("Highlands", "Fort Christina", "Spanish Farm", "Causeways");

    // Nothing stays pushed aside: every row starts where the one above it ends.
    await expect
      .poll(async () => {
        const boxes = await Promise.all(
          [1, 2, 3, 4].map(async (number) => (await editor.row(number).boundingBox())!),
        );
        return boxes.every((box, index) => {
          const above = boxes[index - 1];
          return !above || Math.abs(box.y - above.y - above.height) < 8;
        });
      })
      .toBe(true);

    await page.keyboard.press("Control+z");
    await editor.expectMaps(...SAMPLE);
  });

  test("Escape takes back a drag that has not ended", async ({ editor, page }) => {
    await dragFrom(editor, page, 1, 3);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await editor.expectMaps(...SAMPLE);
    await expect(editor.undo).toBeDisabled();
  });

  test("the keyboard does all that the mouse does", async ({ editor, page }) => {
    await editor.round(2).focus();
    await page.keyboard.press("Alt+ArrowUp");
    await editor.expectMaps("Highlands", "Spanish Farm", "Fort Christina", "Causeways");
    await expect(editor.round(1)).toBeFocused();
    const said = page.getByRole("status").filter({ hasText: "Highlands moved to position 1 of 4" });
    await expect(said).toBeAttached();

    await page.keyboard.press("ArrowDown");
    await expect(editor.selected).toHaveAccessibleName(/^Round 2, /);
    await page.keyboard.press("Delete");
    await editor.expectMaps("Highlands", "Fort Christina", "Causeways");
    await editor.message.getByRole("button", { name: "Undo" }).click();
    await editor.expectMaps("Highlands", "Spanish Farm", "Fort Christina", "Causeways");
  });

  test("a round can be dragged past the end of what is on screen", async ({ editor, page }) => {
    await editor.openLongRotation();
    await dragFrom(editor, page, 1, 3);
    const bottom = (await editor.button("Add map").boundingBox())!;
    await page.mouse.move(bottom.x + 20, bottom.y, { steps: 4 });
    await expect(editor.round(16)).toBeInViewport();
    await page.mouse.up();
    await expect.poll(async () => (await editor.maps()).indexOf("Spanish Farm")).toBeGreaterThan(9);
    await expect(editor.selected).toHaveAccessibleName(/, Spanish Farm\. /);
  });
});
