import { expect, type Locator, type Page } from "@playwright/test";
import type { Field } from "holdfast-config-builder/core";

import { COMMUNITY_NIGHT, EVENT_RULES, type PickedFile } from "./files";

/** `host` is a page of another site, with switches for how it uses the editor. */
export type Start = "website" | "host";

type RowName = Field | "kept" | "imports";

/** What a person can see and do in the editor. The tests know nothing else about it. */
export class Editor {
  /** The rounds of the list. A label tells everything that the row shows. */
  readonly rounds: Locator;
  readonly selected: Locator;
  readonly configText: Locator;
  readonly dialog: Locator;
  /** Says what was just done, with a button to undo it. */
  readonly message: Locator;
  readonly undo: Locator;

  constructor(readonly page: Page) {
    this.rounds = page.getByRole("button", { name: /^Round \d+, / });
    this.selected = this.rounds.and(page.locator('[aria-current="true"]'));
    this.configText = page.getByRole("region", { name: "Config text" });
    this.dialog = page.getByRole("dialog");
    this.message = page.getByRole("button", { name: "Dismiss" }).locator("..");
    this.undo = page.getByRole("button", { name: /^(Undo: |Nothing to undo)/ });
  }

  /** The editor hides its list behind the round when it is this narrow. */
  get isNarrow(): boolean {
    return this.page.viewportSize()!.width < 660;
  }

  async open(start: Start): Promise<void> {
    const response = await this.page.goto(`/${start}/`);
    if (!response?.ok()) throw new Error("There is nothing to test. Run npm run build first.");
    await expect(this.round(1)).toBeVisible();
    await this.page.evaluate(() => document.fonts.ready);
  }

  /** A string has to be the whole name. */
  button(name: string | RegExp): Locator {
    return this.page.getByRole("button", { name, exact: true });
  }

  /** The row of a setting, by its name in the file. */
  field(name: RowName): Locator {
    return this.page.locator(`[data-field="${name}"]`);
  }

  async type(name: RowName, value: number): Promise<void> {
    await this.field(name).getByRole("textbox").fill(String(value));
    await this.page.keyboard.press("Enter");
  }

  async expectFocusIn(name: RowName): Promise<void> {
    await expect(this.field(name).locator(":focus")).toHaveCount(1);
  }

  // The list

  round(number: number): Locator {
    return this.page.getByRole("button", { name: new RegExp(`^Round ${number}, `) });
  }

  row(number: number): Locator {
    return this.page.getByRole("listitem").filter({ has: this.round(number) });
  }

  /** The names of the maps, in the order of the list. */
  async maps(): Promise<string[]> {
    const labels = await this.rounds.evaluateAll((rounds) =>
      rounds.map((round) => round.ariaLabel),
    );
    return labels.map((label) => /^Round \d+, (.+?)\. /.exec(label ?? "")?.[1] ?? "");
  }

  async expectMaps(...names: string[]): Promise<void> {
    await expect.poll(() => this.maps()).toEqual(names);
  }

  async openRound(number: number): Promise<void> {
    if (this.isNarrow) await this.showList();
    await this.select(number);
    await expect(this.page.getByRole("region", { name: "Selected round" })).toBeVisible();
  }

  /** Clicks on the name: the buttons of the selected round lie over the middle of its row. */
  private async select(number: number): Promise<void> {
    await this.round(number).click({ position: { x: 90, y: 20 } });
  }

  async openServerSettings(): Promise<void> {
    if (this.isNarrow) await this.showList();
    await this.page
      .getByRole("button", { name: /^Server settings/ })
      .first()
      .click();
    await expect(this.page.getByRole("region", { name: "Server settings" })).toBeVisible();
  }

  async showList(): Promise<void> {
    const back = this.button("Back to list");
    if (await back.isVisible()) await back.click();
  }

  /** One of the things that can be done with a round in the list. */
  async act(number: number, name: string): Promise<void> {
    if (this.isNarrow) {
      await this.showList();
      await this.button(new RegExp(`^Actions for round ${number}, `)).click();
      await this.page.getByRole("menuitem", { name }).click();
    } else {
      await this.select(number);
      await this.row(number).getByRole("button", { name, exact: true }).click();
    }
  }

  // The toolbar, which is a menu when there is little room

  async command(name: "New" | "Open .txt" | "Find a setting" | "View config"): Promise<void> {
    if (this.isNarrow) {
      await this.button("More").click();
      await this.page.getByRole("menuitem", { name }).click();
    } else {
      await this.button(name).first().click();
    }
  }

  async review(): Promise<void> {
    await this.button(/^Review &/).click();
    await expect(this.page.getByRole("region", { name: "Review" })).toBeVisible();
  }

  /** What "View config" shows, without the numbers of the lines. */
  async config(): Promise<string> {
    const wasOpen = await this.configText.isVisible();
    if (!wasOpen) await this.command("View config");
    const text = await this.configText.innerText();
    if (!wasOpen) await this.button("Close the config").click();
    return text
      .split("\n")
      .filter((line) => !/^\d+$/.test(line.trim()))
      .map((line) => line.trimEnd())
      .join("\n");
  }

  /** The line of a setting in the config view: the first one is that of the first round. */
  line(setting: string, index = 0): Locator {
    return this.configText
      .getByRole("button")
      .filter({ hasText: new RegExp(`^\\d*\\s*${setting} `) })
      .nth(index);
  }

  /** Picks from a list that a button opens. */
  async pick(button: Locator, option: string | RegExp): Promise<void> {
    await button.click();
    await this.page.getByRole("option", { name: option }).click();
  }

  // Files

  async openLongRotation(): Promise<void> {
    const { longSample } = await import("holdfast-config-builder/core");
    const { entry, files } = longSample().files;
    await this.openFile({ name: entry, text: files[0]!.text });
    await expect(this.rounds).toHaveCount(30);
  }

  /** Stops at what the editor says about the file. */
  async pickFile(file: PickedFile): Promise<void> {
    await this.pickFiles("Open .txt", file);
    await expect(this.dialog).toHaveAccessibleName(file.name);
  }

  /** The shared file of this one is missing. */
  async pickCommunityNight(): Promise<void> {
    await this.pickFile(COMMUNITY_NIGHT);
  }

  async openCommunityNight(): Promise<void> {
    await this.pickCommunityNight();
    await this.addSharedFile();
    await this.button("Open in the editor").click();
    await expect(this.round(2)).toHaveAccessibleName(/^Round 2, Arendan River\. /);
  }

  /** Gives the shared file of {@link pickCommunityNight} to the button that asks for it. */
  async addSharedFile(): Promise<void> {
    await this.pickFiles("Add the file", EVENT_RULES);
  }

  async openFile(file: PickedFile): Promise<void> {
    await this.pickFiles("Open .txt", file);
    await this.finishOpening();
  }

  /** The files are picked in a window of the system. A dialog may come before it. */
  private async pickFiles(button: string, file: PickedFile): Promise<void> {
    const window = this.page.waitForEvent("filechooser", { timeout: 10_000 });
    if (button === "Open .txt") {
      await this.command("Open .txt");
      const choose = this.dialog.getByRole("button", { name: /^Choose/ });
      await Promise.race([window, choose.click()]);
    } else {
      await this.button(button).click();
    }
    await (
      await window
    ).setFiles({ name: file.name, mimeType: "text/plain", buffer: Buffer.from(file.text) });
  }

  /** The editor may have something to say about a file before it shows it. */
  private async finishOpening(): Promise<void> {
    const open = this.button("Open in the editor");
    await expect(open.or(this.message)).toBeVisible();
    if (await open.isVisible()) await open.click();
    await expect(this.dialog).toHaveCount(0);
  }

  /** Presses a button that downloads and gives back the file. */
  async download(name: string): Promise<{ name: string; text: string }> {
    const download = this.page.waitForEvent("download");
    await this.button(name).click();
    const file = await download;
    const chunks: Buffer[] = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
    return { name: file.suggestedFilename(), text: Buffer.concat(chunks).toString("utf8") };
  }
}
