import { defineConfig } from "@playwright/test";

/**
 * Chrome runs every test. Firefox and WebKit run those where browsers behave differently: dragging,
 * focus and keys, the undo of a text box, files, and sizes that depend on fonts and scrollbars.
 */
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : 5,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: process.env.TEST_SERVER,
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chrome",
      use: {
        channel: "chrome",
        launchOptions: {
          // Without a window, Chrome hides its scrollbars. On a real screen they take up room.
          ignoreDefaultArgs: ["--hide-scrollbars"],
        },
      },
    },
    // It has no phone mode.
    {
      name: "firefox",
      grep: /@every-browser/,
      grepInvert: /@phone/,
      use: { browserName: "firefox" },
    },
    { name: "webkit", grep: /@every-browser/, use: { browserName: "webkit" } },
  ],
  webServer: {
    command: "node e2e/server.ts",
    wait: { stdout: /Listening on (?<test_server>\S+)/ },
  },
});
