// @vitest-environment jsdom
/** The draft of the real editor. The tests of the page itself have a stand-in for it. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import {
  prepareBuilderTests,
  type,
} from "../../../packages/holdfast-config-builder/test/react/show-builder";
import { App } from "../src/App";

const JOIN = "not-a-real-join-7";
const ROUND = `
!map_rotation start
map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
faction_attacking French
faction_defending British
!map_rotation end
`;
const BACK =
  "Your draft is back. The passwords and webhooks in Server settings are never kept, so type them again before you download.";
const IN_OTHER_LINES = " Where another line had one of them, it now says (hidden).";

prepareBuilderTests();
beforeEach(() => {
  localStorage.clear();
  render(<App />);
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const find = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const textField = (id: string) => find<HTMLInputElement>(`[data-field="${id}"] input`);

/** Drops a file on the editor, which needs no window of the system. */
async function open(name: string, ...lines: string[]): Promise<void> {
  const file = new File([`${lines.join("\n")}\n${ROUND}`], name);
  const dataTransfer = { types: ["Files"], items: [], files: [file] };
  fireEvent.drop(find(".hcb"), { dataTransfer });
  await screen.findAllByText(`Opened ${name}`);
}

function setServer(id: string, value: string): void {
  press(/^Server settings/);
  type(textField(id), value);
}

/** Everything on this device. A page that is left has kept the last edits as well. */
function kept(): string {
  fireEvent(window, new Event("pagehide"));
  return JSON.stringify({ ...localStorage });
}

function comeBack(): void {
  kept();
  cleanup();
  render(<App />);
}

function changes(): readonly string[] {
  press(/^Review/);
  return Array.from(document.querySelectorAll(".hcb-chg li"), (change) =>
    Array.from(change.children, ({ textContent }) => textContent).join(": "),
  );
}

describe("a password that another line repeats", () => {
  const NOTE = `# The join password is the same as last week: ${JOIN}`;
  const WELCOME = `server_welcome_message Say ${JOIN} to your officer`;

  it("is kept nowhere when it was typed after the file was opened", async () => {
    await open("friday.txt", WELCOME, NOTE, "server_password not-a-real-old-1");
    setServer("server_password", JOIN);
    expect(kept()).not.toContain(JOIN);

    comeBack();
    expect(changes()).toEqual([]);
    expect(kept()).not.toContain(JOIN);
  });

  it("is kept nowhere when it was typed before the file was opened", async () => {
    await open("friday.txt", "server_password not-a-real-old-1");
    setServer("server_password", JOIN);
    await open("saturday.txt", WELCOME, NOTE);
    expect(kept()).not.toContain(JOIN);
  });

  it("isn't kept in the name of the config either", async () => {
    await open("friday.txt", `server_password ${JOIN}`);
    type(find(".hcb-name input"), `Say ${JOIN}`);
    expect(kept()).toContain('\\"name\\":\\"Say ••••••••\\"');
    expect(kept()).not.toContain(JOIN);
  });

  it("isn't kept after another one took its place", async () => {
    await open("friday.txt", WELCOME, NOTE, "server_password not-a-real-old-1");
    setServer("server_password", JOIN);
    type(find(".hcb-name input"), `Say ${JOIN}`);
    setServer("server_password", "not-a-real-new-1");
    expect(kept()).not.toContain(JOIN);
  });

  it("isn't kept in the name of a file that has the name of the config", () => {
    press(/^Server settings/);
    fireEvent.click(screen.getByRole("switch", { name: /join/i }));
    setServer("server_password", JOIN);
    type(find(".hcb-name input"), `Say ${JOIN}`);
    expect(kept()).toContain('\\"entry\\":\\"say.txt\\"');
    expect(kept()).not.toContain(JOIN);

    comeBack();
    // It is still a config from here, so its file goes on having its name.
    type(find(".hcb-name input"), "Sunday siege");
    expect(kept()).toContain('\\"entry\\":\\"sunday-siege.txt\\"');
  });

  it("stays in the name of a file that somebody opened, which others may import", async () => {
    await open(`say-${JOIN}.txt`, `server_password ${JOIN}`);
    comeBack();
    expect(kept()).toContain(`\\"entry\\":\\"say-${JOIN}.txt\\"`);
  });
});

describe("the version that the review compares with", () => {
  it("is the one before when an undo takes back an opened file with the same password", async () => {
    await open("friday.txt", `# On Saturday the word is ${JOIN}`, "server_name Friday");
    setServer("server_name", "Friday night");
    await open("saturday.txt", "server_name Saturday", `server_password ${JOIN}`);
    press(/^Undo: open saturday/);
    comeBack();
    expect(changes()).toEqual([
      "Whole server: Server name changed from “Friday” to “Friday night”.",
    ]);
  });
});

describe("the name that an opened file had before somebody renamed the config", () => {
  const renamed = async () => {
    await open("friday.txt", "server_name Friday");
    type(find(".hcb-name input"), "Sunday siege");
  };

  it("is still in the list of changes after every visit", async () => {
    await renamed();
    for (let visit = 1; visit <= 2; visit++) {
      comeBack();
      expect(changes()).toEqual(["Name: Renamed from “friday” to “Sunday siege”."]);
    }
  });

  it("isn't in a draft of an earlier version of this page, which opens all the same", async () => {
    await renamed();
    kept();
    const [[key, text]] = Object.entries<string>({ ...localStorage }) as [[string, string]];
    const { baseline, ...draft } = JSON.parse(text);
    const { entry, files } = baseline;
    cleanup();
    localStorage.setItem(key, JSON.stringify({ ...draft, baseline: { entry, files } }));
    render(<App />);
    expect(find<HTMLInputElement>(".hcb-name input").value).toBe("Sunday siege");
    expect(changes()).toEqual([]);
  });
});

describe("the line about the draft that is back", () => {
  const notice = () => find(".notice p")?.textContent;

  it("only names the server settings when nothing else was left out", async () => {
    await open("friday.txt", "server_name Friday", `server_password ${JOIN}`);
    comeBack();
    expect(notice()).toBe(BACK);
  });

  it("says that other lines lost something, too", async () => {
    await open(
      "friday.txt",
      `# Doors open at 19:00, the word is ${JOIN}`,
      `server_password ${JOIN}`,
    );
    comeBack();
    expect(notice()).toBe(BACK + IN_OTHER_LINES);
  });

  it("says it also when the password itself was switched off before", async () => {
    await open(
      "friday.txt",
      `# Doors open at 19:00, the word is ${JOIN}`,
      `server_password ${JOIN}`,
    );
    press(/^Server settings/);
    fireEvent.click(screen.getByRole("switch", { name: /join/i }));
    comeBack();
    expect(notice()).toBe(BACK + IN_OTHER_LINES);
  });

  it("isn't there when nothing was left out", async () => {
    await open("friday.txt", "server_name Friday");
    comeBack();
    expect(notice()).toBeUndefined();
  });
});
