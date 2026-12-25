import type { Locator } from "@playwright/test";

import type { Editor } from "./editor";
import { ODD_FILE } from "./files";
import { expect, test } from "./test";

/** Goes there the way somebody without a mouse has to. */
async function tabTo({ page }: Editor, goal: Locator, key = "Tab"): Promise<void> {
  const isThere = () => goal.evaluate((element) => element === document.activeElement);
  for (let presses = 0; presses < 80; presses++) {
    if (await isThere()) return;
    await page.keyboard.press(key);
  }
  throw new Error(`The keyboard doesn't reach ${goal}.`);
}

test.describe("with nothing but a keyboard", { tag: "@every-browser" }, () => {
  test("an officer prepares tonight's event", async ({ editor, page }) => {
    const { keyboard } = page;
    await tabTo(editor, editor.round(1));
    await tabTo(editor, editor.button("Duplicate"));
    await keyboard.press("Enter");
    await expect(editor.selected).toHaveAccessibleName(/^Round 2, Spanish Farm/);

    await tabTo(editor, editor.button("Swap sides"));
    await keyboard.press("Enter");
    const time = editor.field("round_time_minutes").getByRole("textbox");
    await tabTo(editor, time, "Shift+Tab");
    await keyboard.type("15");
    await keyboard.press("ArrowUp");
    await expect(time).toHaveValue("20");
    await keyboard.press("ArrowDown");
    await expect(editor.round(2)).toHaveAccessibleName(/15 minutes\. Britain attacks/);

    const mode = editor.button(/^Mode: /);
    await tabTo(editor, mode, "Shift+Tab");
    await keyboard.press("ArrowDown");
    await expect(page.getByRole("option", { name: "Army Battlefield" })).toBeFocused();
    await keyboard.press("ArrowDown");
    await keyboard.press("ArrowDown");
    await expect(page.getByRole("option", { name: "Army Assault" })).toBeFocused();
    await keyboard.press("Enter");
    await expect(mode).toHaveAccessibleName("Mode: Army Assault");
    await expect(mode).toBeFocused();

    await tabTo(editor, editor.button("Add map"), "Shift+Tab");
    await keyboard.press("Enter");
    const map = editor.dialog.getByRole("button", { name: /^Autumn Watch/ });
    await expect(editor.dialog.getByRole("searchbox")).toBeFocused();
    await keyboard.type("autumn");
    await tabTo(editor, map);
    await keyboard.press("Space");
    await tabTo(editor, editor.dialog.getByRole("button", { name: "Add map", exact: true }));
    await keyboard.press("Enter");
    await expect(editor.selected).toHaveAccessibleName(/^Round 6, Autumn Watch/);

    await tabTo(editor, editor.button("Review & export"), "Shift+Tab");
    await keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Review and export" })).toBeFocused();
    await tabTo(editor, editor.button("Set to 5 seconds"));
    await keyboard.press("Enter");
    const download = editor.button("Download .txt");
    await tabTo(editor, download);
    const file = page.waitForEvent("download");
    await keyboard.press("Enter");
    expect((await file).suggestedFilename()).toBe("friday-lineup.txt");
  });

  test("one long press of Delete removes one round", async ({ editor, page }) => {
    await editor.round(2).focus();
    for (let times = 0; times < 5; times++) await page.keyboard.down("Delete");
    await page.keyboard.up("Delete");
    await editor.expectMaps("Spanish Farm", "Fort Christina", "Causeways");
    await expect(editor.round(2)).toBeFocused();
  });

  test("a dialog keeps the focus and gives it back", async ({ editor, page }) => {
    const opener = editor.button("Change map");
    await opener.focus();
    await page.keyboard.press("Enter");
    await expect(editor.dialog).toBeVisible();
    const isInside = () =>
      editor.dialog.evaluate((dialog) => dialog.contains(document.activeElement));
    await expect.poll(isInside).toBe(true);
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    expect(await isInside()).toBe(true);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    expect(await isInside()).toBe(true);
    await page.keyboard.press("Escape");
    await expect(editor.dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("a report without a button in it can be read to its end", async ({ editor, page }) => {
    await editor.pickFile(ODD_FILE);
    const end = editor.dialog.getByRole("listitem").last();
    await expect(end).not.toBeInViewport();
    const report = editor.dialog.getByRole("region", { name: ODD_FILE.name });
    await expect(report).toBeVisible();
    await tabTo(editor, report);
    await page.keyboard.press("PageDown");
    await expect(end).toBeInViewport({ ratio: 1 });

    // Where all of it fits, there is nothing to stop for. The focus must not get lost with that.
    await page.setViewportSize({ width: 1440, height: 1400 });
    await expect(report).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(editor.dialog).toHaveCount(0);
  });

  test("a setting is found by its name or its key", async ({ editor, page }) => {
    await editor.round(1).focus();
    await page.keyboard.press("/");
    const search = page.getByRole("combobox", { name: "Search by name or config key" });
    await expect(search).toBeFocused();
    await page.keyboard.type("wave_spawn_vehicle");
    await expect(page.getByRole("option").first()).toContainText("Cavalry respawn");
    await page.keyboard.press("Enter");
    await editor.expectFocusIn("wave_spawn_vehicle_time_seconds");

    await page.keyboard.press("Control+k");
    await expect(search).toBeFocused();
    await page.keyboard.type("voting time");
    await expect(page.getByRole("option").first()).toBeDisabled();
    await expect(page.getByRole("option").first()).toContainText("Only used while voting is on");
  });
});

test("the focus can be seen on every kind of control", async ({ editor, page }) => {
  const kinds = {
    round: editor.round(2),
    button: editor.button("Swap sides"),
    icon: editor.button("Remove round"),
    choice: editor.button(/^Mode: /),
    side: editor.button("France Attacking"),
    switch: page.getByRole("switch", { name: "Friendly fire" }),
    number: page.getByRole("textbox", { name: "Round time, minutes" }),
    text: page.getByRole("textbox", { name: "Config name" }),
    range: editor.button("0–29 players"),
    slider: page.getByRole("slider"),
    group: page.getByRole("button", { name: /^Spawning/ }),
  };
  await page.mouse.move(0, 0);
  for (const [kind, control] of Object.entries(kinds)) {
    await editor.button("Add map").focus();
    await control.scrollIntoViewIfNeeded();
    const box = (await control.boundingBox())!;
    const clip = {
      x: Math.max(0, box.x - 6),
      y: Math.max(0, box.y - 6),
      width: box.width + 12,
      height: box.height + 12,
    };
    const without = await page.screenshot({ clip, caret: "hide" });
    // A key before it tells the browser that somebody uses the keyboard.
    await page.keyboard.press("Shift");
    await control.focus();
    const focused = await page.screenshot({ clip, caret: "hide" });
    expect(focused.equals(without), `the focus on a ${kind}`).toBe(false);
  }
});
