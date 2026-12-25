// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "../src/App";
import { config, early, editors, SAMPLE } from "./stand-in-editor";

vi.mock("holdfast-config-builder", async (load) => ({
  ...(await load<object>()),
  ConfigBuilder: (await import("./stand-in-editor")).StandInEditor,
}));

const KEY = "holdfast-config-builder:draft";
const PASSWORD = "not-a-real-password-1";
const TOKEN = "not-a-real-webhook-token-1";
const SECRETS_NOTICE =
  "Your draft is back. The passwords and webhooks in Server settings are never kept, so type them again before you download.";

/** Everything that the page ever handed to the storage, whether it was accepted or not. */
let written: string[] = [];
let isFull = false;

/** Lets the page save, and tells the other tabs about it as a browser does. */
function wait(ms = 1000): void {
  const before = localStorage.getItem(KEY);
  act(() => void vi.advanceTimersByTime(ms));
  const after = localStorage.getItem(KEY);
  if (after !== before) tellTabs(after);
}

const tellTabs = (newValue: string | null) =>
  act(() => void window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue })));

const visit = () => render(<App />);
/** Closes every tab as if it crashed, so that only what was saved before is there. */
const closeAll = () => {
  vi.clearAllTimers();
  cleanup();
};
const editor = (index = editors.length - 1) => editors[index]!;
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "null");
const press = (name: string, where = document.body) =>
  fireEvent.click(within(where).getByRole("button", { name }));
/** Whether the browser would ask before it closes the tab. */
const asksToStay = () => !fireEvent(window, new Event("beforeunload", { cancelable: true }));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  written = [];
  isFull = false;
  early.text = null;
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    written.push(key, value);
    if (isFull) throw new DOMException("Full", "QuotaExceededError");
    setItem.call(this, key, value);
  });
  // jsdom draws no dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the draft", () => {
  it("starts with the sample of the editor and stores nothing until something changes", () => {
    visit();
    wait();
    expect(editor().props.files).toBeUndefined();
    expect(written).toEqual([]);
    expect(asksToStay()).toBe(false);
  });

  it("brings back the files, the name and the version to compare with", () => {
    visit();
    act(() => editor().type("server_name Friday\n"));
    act(() => editor().rename("Sunday Siege"));
    wait();
    closeAll();

    visit();
    expect(editor().props).toMatchObject({
      files: config("server_name Friday\n"),
      name: "Sunday Siege",
      baseline: { ...SAMPLE.files, name: "Friday Lineup" },
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps a change that was faster than the first message of the editor", () => {
    early.text = "server_name Fast\n";
    visit();
    wait();
    expect(stored()).toMatchObject({
      files: config("server_name Fast\n"),
      baseline: SAMPLE.files,
    });
  });

  it("saves while somebody types without a pause", () => {
    visit();
    for (const name of ["F", "Fr", "Fri", "Frid"]) {
      act(() => editor().type(`server_name ${name}\n`));
      act(() => void vi.advanceTimersByTime(200));
    }
    expect(stored().files).toEqual(config("server_name Fri\n"));
  });

  it("saves at once when the tab is closed or hidden", () => {
    visit();
    act(() => editor().type("server_name Closed\n"));
    fireEvent(window, new Event("pagehide"));
    expect(stored().files).toEqual(config("server_name Closed\n"));

    act(() => editor().type("server_name Hidden\n"));
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(stored().files).toEqual(config("server_name Hidden\n"));
  });

  it("compares with the file that was opened, and with the one before after an undo", () => {
    const opened = config("server_name Opened\n", "opened.txt");
    visit();
    act(() => editor().type("server_name Mine\n"));
    act(() => editor().open(opened));
    wait();
    expect(stored()).toMatchObject({ files: opened, baseline: opened });

    act(() => editor().undo());
    wait();
    expect(stored()).toMatchObject({ files: config("server_name Mine\n"), baseline: SAMPLE.files });

    act(() => editor().redo());
    act(() => editor().type("server_name Changed\n"));
    wait();
    expect(stored().baseline).toEqual(opened);
  });

  it("does not ask before the page closes, because the draft is kept", () => {
    visit();
    act(() => editor().type("server_name Mine\n"));
    expect(asksToStay()).toBe(false);
    expect(stored().files).toEqual(config("server_name Mine\n"));
  });

  it("can be thrown away, after a question", () => {
    visit();
    press("Holdfast Config Builder");
    expect(screen.queryByRole("button", { name: "Throw the draft away" })).toBeNull();
    press("Close");

    act(() => editor().type("server_name Mine\n"));
    press("Holdfast Config Builder");
    press("Throw the draft away");
    press("Keep it");
    expect(editor().text()).toBe("server_name Mine\n");
    press("Throw the draft away");
    press("Throw it away");
    wait();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(editor().text()).toBe(SAMPLE.files.files[0]!.text);
  });
});

describe("passwords", () => {
  const SECRET_TEXT = [
    `server_admin_password ${PASSWORD}`,
    `server_password ${PASSWORD}`,
    `discord_webhook_warning_token ${TOKEN}`,
    `#server_password ${PASSWORD}`,
    "",
  ].join("\n");

  it("never reach the storage, from a file that was opened or typed", () => {
    visit();
    act(() => editor().type(`server_name Typed\nserver_admin_password ${PASSWORD}\n`));
    wait();
    act(() => editor().open(config(SECRET_TEXT, "opened.txt")));
    wait();
    act(() => editor().type(`${SECRET_TEXT}server_name Changed\n`));
    fireEvent(window, new Event("pagehide"));
    act(() => editor().undo());
    act(() => editor().undo());
    wait();

    expect(written.length).toBeGreaterThan(4);
    const everything = [
      ...written,
      ...Object.values(localStorage),
      ...Object.values(sessionStorage),
    ];
    expect(everything.join("\n")).not.toContain(PASSWORD);
    expect(everything.join("\n")).not.toContain(TOKEN);
    expect(document.cookie).toBe("");
    expect(window.location.href).not.toContain(PASSWORD);
  });

  it("can't be told from other words in a note, and the page says so", () => {
    const NOTE = "# admin password: not-a-real-note-1";
    visit();
    act(() => editor().type(`server_admin_password ${PASSWORD}\n${NOTE}\n`));
    wait();
    expect(stored().files.files[0].text).toContain(NOTE);
    press("Holdfast Config Builder");
    const about = screen.getByRole("dialog").textContent;
    expect(about).toContain("The passwords and webhooks in Server settings are never kept.");
    expect(about).toContain(
      "A password that only stands in a note can't be recognised, so look through a copy before you share it.",
    );
  });

  it("are asked for again when the draft comes back, in a line that can be closed", () => {
    visit();
    // Without its password, this text is the same as the one before.
    act(() => editor().open(config("#server_admin_password <ADMIN_PASSWORD>\n")));
    act(() => editor().type(`server_admin_password ${PASSWORD}\n`));
    wait();
    closeAll();

    visit();
    expect(screen.getByRole("status").textContent).toContain(SECRETS_NOTICE);
    press("Close");
    expect(screen.queryByRole("status")).toBeNull();

    act(() => editor().type("server_name Still without a password\n"));
    wait();
    closeAll();
    visit();
    expect(screen.getByRole("status").textContent).toContain(SECRETS_NOTICE);
  });

  it("are not asked for after another file took the place of the draft", () => {
    visit();
    act(() => editor().type(`server_admin_password ${PASSWORD}\n`));
    wait();
    closeAll();
    visit();
    act(() => editor().open(config("server_name No password here\n")));
    wait();
    closeAll();
    visit();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("a storage that doesn't work", () => {
  const NOT_KEPT = "This browser can't keep your draft.";

  it("is said when it is full, asks before leaving, and is forgotten when there is room", () => {
    isFull = true;
    visit();
    expect(asksToStay()).toBe(false);
    act(() => editor().type("server_name Mine\n"));
    wait();
    expect(screen.getByRole("status").textContent).toContain(NOT_KEPT);
    expect(asksToStay()).toBe(true);
    act(() => editor().download());
    expect(asksToStay()).toBe(false);

    isFull = false;
    act(() => editor().type("server_name Mine again\n"));
    wait();
    expect(screen.queryByRole("status")).toBeNull();
    expect(stored().files).toEqual(config("server_name Mine again\n"));
  });

  it("does not stop the page when it is switched off", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("Off", "SecurityError");
    });
    visit();
    act(() => editor().type("server_name Mine\n"));
    act(() => void vi.advanceTimersByTime(1000));
    expect(editor().text()).toBe("server_name Mine\n");
    expect(screen.getByRole("status").textContent).toContain(NOT_KEPT);
  });

  it.each([
    ["no JSON", "{"],
    ["another kind of value", "17"],
    ["files without a main file", `{"name":"a","files":{"entry":"a","files":[]}}`],
    [
      "a draft without a version to compare with",
      JSON.stringify({ name: "a", files: SAMPLE.files, lostSecrets: false }),
    ],
    [
      "a name that is no text",
      JSON.stringify({
        name: "a",
        files: SAMPLE.files,
        baseline: { ...SAMPLE.files, name: 5 },
        lostSecrets: false,
      }),
    ],
  ])("opens the sample when it holds %s, and saves over it", (_, broken) => {
    localStorage.setItem(KEY, broken);
    visit();
    expect(editor().props.files).toBeUndefined();
    act(() => editor().type("server_name Mine\n"));
    wait();
    expect(screen.queryByRole("status")).toBeNull();
    expect(stored().files).toEqual(config("server_name Mine\n"));
  });
});

describe("two tabs", () => {
  const OTHER_TAB = "Your draft was changed in another tab.";

  function openTwo() {
    visit();
    act(() => editor().type("server_name Shared\n"));
    wait();
    cleanup();
    const [a, b] = [visit().container, visit().container];
    return { a, b };
  }

  it("say so instead of overwriting each other", () => {
    const { a, b } = openTwo();
    act(() => editor(1).type("server_name From B\n"));
    wait();
    expect(a.textContent).toContain(OTHER_TAB);
    expect(b.textContent).not.toContain(OTHER_TAB);

    act(() => editor(0).type("server_name From A\n"));
    wait();
    expect(stored().files).toEqual(config("server_name From B\n"));

    press("Keep this one", a);
    tellTabs(localStorage.getItem(KEY));
    expect(stored().files).toEqual(config("server_name From A\n"));
    expect(a.textContent).not.toContain(OTHER_TAB);
    expect(b.textContent).toContain(OTHER_TAB);
  });

  it("notice each other without a word from the browser", () => {
    const { a } = openTwo();
    act(() => editor(1).type("server_name From B\n"));
    act(() => void vi.advanceTimersByTime(1000));
    act(() => editor(0).type("server_name From A\n"));
    act(() => void vi.advanceTimersByTime(1000));
    expect(stored().files).toEqual(config("server_name From B\n"));
    expect(a.textContent).toContain(OTHER_TAB);
    expect(asksToStay()).toBe(true);
  });

  it("can take over what the other one has", () => {
    const { a } = openTwo();
    act(() => editor(1).type("server_name From B\n"));
    wait();
    press("Open the other one", a);
    expect(editors.map((each) => each.text())).toEqual([
      "server_name From B\n",
      "server_name From B\n",
    ]);
    expect(a.textContent).not.toContain(OTHER_TAB);
  });

  it("go on when the other one threw the draft away", () => {
    const { a } = openTwo();
    act(() => editor(1).type("server_name From B\n"));
    wait();
    act(() => editor(0).type("server_name From A\n"));
    localStorage.removeItem(KEY);
    tellTabs(null);
    expect(a.textContent).not.toContain(OTHER_TAB);
    expect(stored().files).toEqual(config("server_name From A\n"));
  });
});

describe("the page", () => {
  it("says that the tool is unofficial", () => {
    visit();
    press("Holdfast Config Builder");
    expect(screen.getByRole("dialog").textContent).toContain("unofficial");
  });

  it("does not start on the button that throws the draft away", () => {
    visit();
    act(() => editor().type("server_name Mine\n"));
    press("Holdfast Config Builder");
    expect(document.activeElement?.textContent).toBe("Close");
  });

  it("stays when a file is dropped next to the editor", () => {
    visit();
    const isAllowed = (type: string) =>
      fireEvent.dragOver(document.body, { dataTransfer: { types: [type] } });
    expect(isAllowed("Files")).toBe(false);
    expect(isAllowed("text/plain")).toBe(true);
  });

  it("offers a way out when the editor can't open the draft", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = config("stop");
    localStorage.setItem(
      KEY,
      JSON.stringify({ name: "a", files: broken, baseline: SAMPLE.files, lostSecrets: false }),
    );
    visit();
    const message = within(screen.getByRole("main")).getByRole("alert");
    expect(message.textContent).toContain(
      "Your draft is still in this browser, without the passwords in Server settings.",
    );
    press("Throw the draft away");
    expect(editor().text()).toBe(SAMPLE.files.files[0]!.text);
  });
});
