import type { Page } from "@playwright/test";

import { Editor } from "./editor";
import { COMMUNITY_NIGHT, EVENT_RULES, SHORT_FILE } from "./files";
import { expect, test } from "./test";

/** The files as an editor on Windows leaves them. */
const onWindows = (text: string) => `\uFEFF${text.replaceAll("\n", "\r\n")}`;
const MAIN = onWindows(COMMUNITY_NIGHT.text);
const SHARED = onWindows(EVENT_RULES.text);

/** Picks both files in one go. */
async function openBoth(editor: Editor): Promise<void> {
  const window = editor.page.waitForEvent("filechooser");
  await editor.command("Open .txt");
  await editor.button(/^Choose files/).click();
  const files = [
    { name: EVENT_RULES.name, text: SHARED },
    { name: COMMUNITY_NIGHT.name, text: MAIN },
  ];
  await (
    await window
  ).setFiles(
    files.map(({ name, text }) => ({ name, mimeType: "text/plain", buffer: Buffer.from(text) })),
  );
  await editor.button("Open in the editor").click();
  await expect(editor.rounds).toHaveCount(4);
}

const keptBy = (page: Page) => page.evaluate(() => JSON.stringify(localStorage));

test.describe("the website", { tag: "@every-browser" }, () => {
  test("downloads every file that changed, and every other byte as it was", async ({
    editor,
    page,
  }) => {
    await openBoth(editor);
    await editor.type("round_time_minutes", 40);
    await editor.button("More respawn").click();
    await editor.button(/^Change it in all 3 rounds/).click();
    await editor.review();

    const files: Record<string, string> = {};
    page.on("download", async (download) => {
      const chunks: Buffer[] = [];
      for await (const chunk of await download.createReadStream()) chunks.push(chunk as Buffer);
      files[download.suggestedFilename()] = Buffer.concat(chunks).toString("utf8");
    });
    await editor.button("Download 2 files").click();
    await expect
      .poll(() => files)
      .toEqual({
        [COMMUNITY_NIGHT.name]: MAIN.replace("round_time_minutes 15", "round_time_minutes 40"),
        [EVENT_RULES.name]: SHARED.replace(
          "wave_spawn_time_seconds 15",
          "wave_spawn_time_seconds 20",
        ),
      });
  });

  test("keeps a draft after the tab was closed, but no password", async ({ editor, page }) => {
    await openBoth(editor);
    await editor.type("round_time_minutes", 40);
    await expect.poll(() => keptBy(page)).toContain("round_time_minutes 40");
    expect(await keptBy(page)).not.toContain("not-a-real");
    const context = page.context();
    await page.close();

    const later = new Editor(await context.newPage());
    await later.open("website");
    await expect(later.round(1)).toHaveAccessibleName(/40 minutes/);
    await expect(later.rounds).toHaveCount(4);
    await expect(later.page.getByText(/^Your draft is back\./)).toBeVisible();
    await later.openServerSettings();
    await expect(later.field("server_admin_password").getByRole("textbox")).toHaveValue("");
    await expect(later.page.getByText(/^Some hosting panels replace these settings/)).toBeVisible();

    await later.review();
    const review = later.page.getByRole("region", { name: "Review" });
    await expect(review).toContainText("The admin password is still a placeholder");
    await expect(review).toContainText("The warning webhook is still a placeholder");
    await expect(review).toContainText("Placeholders show where they go.");
    // The shared file came back as well, but nobody has changed it.
    await expect(review).toContainText(`This is ${COMMUNITY_NIGHT.name}, the only file that has`);
  });

  test("keeps no password that was replaced, also where another line repeats it", async ({
    editor,
    page,
  }) => {
    const password = "not-a-real-password-1";
    const lines = `server_password ${password}\n# Say ${password} to join\n`;
    await editor.openFile({ name: "friday.txt", text: lines + SHORT_FILE.text });
    await editor.openServerSettings();
    await editor.field("server_password").getByRole("textbox").fill("not-a-real-password-2");
    await editor.openRound(1);
    await editor.type("round_time_minutes", 40);
    await expect.poll(() => keptBy(page)).toContain("round_time_minutes 40");
    expect(await keptBy(page)).toContain("# Say (hidden) to join");
    expect(await keptBy(page)).not.toContain("not-a-real");
  });

  test("keeps no password that a note of the opened file has told already", async ({
    editor,
    page,
  }) => {
    const password = "not-a-real-join-7";
    const lines = [
      `server_welcome_message Say ${password} to your officer`,
      `# The join password is the same as last week: ${password}`,
      "#server_password <SERVER_PASSWORD>",
    ];
    await editor.openFile({ name: "friday.txt", text: `${lines.join("\n")}\n${SHORT_FILE.text}` });
    await editor.openServerSettings();
    await editor.field("server_password").getByRole("switch").click();
    await editor.field("server_password").getByRole("textbox").fill(password);
    await expect.poll(() => keptBy(page)).toContain("Say (hidden) to your officer");
    expect(await keptBy(page)).not.toContain(password);
    const context = page.context();
    await page.close();

    const later = new Editor(await context.newPage());
    await later.open("website");
    await expect(later.page.getByText(/^Your draft is back\./)).toContainText(
      "Where another line had one of them, it now says (hidden).",
    );
    await later.review();
    // Nobody has changed the welcome message.
    await expect(later.page.getByRole("region", { name: "Review" })).toContainText(
      "Nothing yet. Every line is as it was.",
    );
    expect(await keptBy(later.page)).not.toContain(password);
  });

  test("says when another tab has changed the draft", async ({ editor, page }) => {
    const other = new Editor(await page.context().newPage());
    await other.open("website");
    await editor.type("round_time_minutes", 40);
    await other.button("Open the other one").click();
    await expect(other.round(1)).toHaveAccessibleName(/40 minutes/);
    await expect(other.button("Open the other one")).toHaveCount(0);
  });

  for (const way of ["loaded again", "closed"]) {
    test(`keeps a number that somebody is still typing when the page is ${way}`, async ({
      editor,
      page,
    }) => {
      const typed = "population_low_min_players";
      await editor.openServerSettings();
      await editor.field(typed).getByRole("textbox").fill("42");
      const context = page.context();
      if (way === "closed") {
        const isClosed = page.waitForEvent("close");
        await page.close({ runBeforeUnload: true });
        await isClosed;
      }
      const later = new Editor(way === "closed" ? await context.newPage() : page);
      await later.open("website");
      await later.openServerSettings();
      await expect(later.field(typed).getByRole("textbox")).toHaveValue("42");
    });
  }

  // This one takes no editor, which would fail because of what the browser says about it.
  test("can't open a connection", async ({ page }) => {
    await new Editor(page).open("website");
    const answers = await page.evaluate(() =>
      Promise.all(
        ["./licenses.txt", "https://example.com/"].map((address) =>
          fetch(address, { mode: "no-cors" }).then(
            () => "opened",
            () => "refused",
          ),
        ),
      ),
    );
    expect(answers).toEqual(["refused", "refused"]);
  });
});

test("says what to do when its script doesn't come", async ({ page }) => {
  await page.route("**/*.js", (route) => route.abort());
  await page.goto("/website/");
  const advice = page.getByText("load the page again");
  await expect(advice).toBeHidden();
  await page.evaluate(() => document.getAnimations().forEach((motion) => motion.finish()));
  await expect(advice).toBeVisible();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("says nothing else than that it needs it", async ({ page }) => {
    await page.goto("/website/");
    await expect(page.locator("body")).toHaveText(
      "The builder needs JavaScript. Turn it on for this page.",
      { useInnerText: true },
    );
  });
});
