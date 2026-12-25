import { expect, test as base, type Page } from "@playwright/test";

import { Editor, type Start } from "./editor";

export { expect };

/** Opens the editor, and fails when the browser had anything to complain about in the meantime. */
export const test = base.extend<{ start: Start; editor: Editor }>({
  start: ["website", { option: true }],
  editor: async ({ page, start }, use) => {
    const complaints = listen(page);
    const editor = new Editor(page);
    await editor.open(start);
    await use(editor);
    expect(complaints, "what the browser complained about").toEqual([]);
  },
});

/** The sizes of the windows that the editor has to fit. */
export const WINDOWS = {
  1440: { viewport: { width: 1440, height: 900 } },
  1024: { viewport: { width: 1024, height: 768 } },
  768: { viewport: { width: 768, height: 900 } },
  390: {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  },
} as const;

function listen(page: Page): string[] {
  const complaints: string[] = [];
  page.on("pageerror", (error) => complaints.push(error.message));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) complaints.push(message.text());
  });
  page.on("requestfailed", (request) => complaints.push(`failed: ${request.url()}`));
  page.on("response", (response) => {
    if (response.status() >= 400) complaints.push(`${response.status()}: ${response.url()}`);
  });
  page.on("request", (request) => {
    const url = request.url();
    const isAllowed = url.startsWith(process.env.TEST_SERVER!) || /^(blob|data):/.test(url);
    if (!isAllowed) complaints.push(`asked another site: ${url}`);
  });
  return complaints;
}
