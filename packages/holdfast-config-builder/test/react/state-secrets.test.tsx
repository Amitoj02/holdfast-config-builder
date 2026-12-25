import { afterEach, describe, expect, it, vi } from "vitest";

import { fileOf, type ConfigFiles } from "../../src/core/files";
import { sourceLines } from "../../src/core/source";
import { editableText } from "../../src/core/text-edit";
import { fileNameFor } from "../../src/core/write";
import { createActions } from "../../src/react/state/actions";
import { EditorStore, type Host } from "../../src/react/state/store";

const OLD = "not-a-real-old-1";
const NEW = "not-a-real-new-1";
const ROUND =
  "!map_rotation start\nmap_name SpanishFarm\ngame_mode ArmyBattlefield\n!map_rotation end\n";
const COMMENT = `# Say ${OLD} to join\n${ROUND}`;
const files = (text: string): ConfigFiles => ({
  entry: "friday.txt",
  files: [{ name: "friday.txt", text }],
});
const withPassword = files(`server_password ${OLD}\n${COMMENT}`);
const withComment = files(COMMENT);

function open(host: Partial<Host> = {}) {
  const store = new EditorStore({ files: files(ROUND), finish: "export", ...host });
  const text = () => fileOf(store.get().doc.files, store.get().doc.files.entry)!.text;
  return { store, actions: createActions(store), text };
}

describe("a password that is also in a version outside of the editor", () => {
  /** Everything that the editor shows, and what it gives for the storage of a browser. */
  const shownBy = ({ store }: ReturnType<typeof open>): string => {
    const { doc, base, problems, changes, past, future, message } = store.get();
    const { entry } = doc.files;
    const said = [[...past, ...future].map(({ label }) => label), message, problems, changes];
    return [
      ...sourceLines(doc, entry, base).map(({ text }) => text),
      editableText(doc, entry),
      ...store.withoutSecrets().files.map(({ text }) => text),
      JSON.stringify(said),
    ].join("\n");
  };

  it.each<[string, () => ReturnType<typeof open> | Promise<ReturnType<typeof open>>]>([
    ["that was opened", () => open({ files: withPassword })],
    ["that the page compares with", () => open({ files: withComment, baseline: withPassword })],
    [
      "that the page compares with later",
      () => {
        const opened = open({ files: withComment });
        opened.store.setBaseline(withPassword);
        return opened;
      },
    ],
    [
      "that took the place of the first one",
      () => {
        const opened = open();
        opened.actions.openFiles(withPassword, { label: "open friday.txt", message: "Opened" });
        return opened;
      },
    ],
    [
      "that was saved",
      async () => {
        const opened = open({ files: withComment, finish: "save", onSave: async () => {} });
        opened.actions.setSecret("server_password", OLD);
        await opened.actions.save();
        return opened;
      },
    ],
    [
      "that was downloaded",
      () => {
        const opened = open({ files: withComment });
        opened.actions.setSecret("server_password", OLD);
        opened.store.remember(opened.store.get().doc.files);
        return opened;
      },
    ],
  ])("stays hidden after another one took its place: %s", async (_, start) => {
    const opened = await start();
    const { store, actions, text } = opened;
    expect(shownBy(opened)).not.toContain(OLD);
    actions.setSecret("server_password", NEW);
    actions.setServer("server_welcome_message", `Say ${OLD}`);
    actions.setSecret("server_password", null);
    expect(text()).not.toContain(`server_password ${OLD}`);
    expect(text().split(OLD)).toHaveLength(3);
    expect(shownBy(opened)).not.toContain(OLD);

    // An older step doesn't know what was saved or compared since.
    while (store.get().past.length > 0) {
      actions.undo();
      expect(shownBy(opened)).not.toContain(OLD);
    }
    while (store.get().future.length > 0) {
      actions.redo();
      expect(shownBy(opened)).not.toContain(OLD);
    }
  });

  it("is hidden in the name of a step from before it was one", async () => {
    const opened = open({ finish: "save", onSave: async () => {} });
    const { store, actions } = opened;
    actions.setServer("server_welcome_message", `Say ${OLD}`);
    actions.setSecret("server_password", OLD);
    await actions.save();
    actions.undo();

    expect(store.get().past.at(-1)!.label).toBe("set welcome message to “Say ••••••••”");
    expect(shownBy(opened)).not.toContain(OLD);
  });

  it("is an ordinary word when it was only typed on the way to another one", () => {
    const { store, actions, text } = open({ files: files(`# Everybody is welcome\n`) });
    for (const typed of ["welcom", "welcome", "welcome7"]) {
      actions.setSecret("server_password", typed, true);
    }
    expect(text()).toBe("# Everybody is welcome\nserver_password welcome7\n");
    expect(store.withoutSecrets().files[0]!.text).toContain("# Everybody is welcome\n");
  });

  it("keeps its number while somebody types, and is hidden once they are done", () => {
    const main = `# Say ${OLD}\nserver_password ${NEW}\n${ROUND}`;
    const opened = open({ files: files(main) });
    const { store, actions, text } = opened;
    actions.editAsText();
    const { before } = store.get().configView.text!;
    expect(before).toContain("server_password (hidden-1)");
    store.setBaseline(withPassword);
    actions.typeText(`${before}# Thanks\n`);
    actions.finishText();
    expect(text()).toBe(`${main}# Thanks\n`);
    expect(shownBy(opened)).not.toContain(OLD);

    const other = open({ files: files(main) });
    other.actions.editAsText();
    other.store.setBaseline(withPassword);
    // The page may store the files at any time.
    expect(other.store.withoutSecrets().files[0]!.text).not.toContain(OLD);
    other.actions.cancelText();
    expect(shownBy(other)).not.toContain(OLD);
  });

  it("doesn't make another config of the one that leaves the editor", async () => {
    const { store, actions } = open({ finish: "save", onSave: async () => {} });
    actions.setSecret("server_password", OLD);
    const { doc } = store.get();
    await actions.save();
    store.remember(doc.files);
    expect(store.get().doc).toBe(doc);
  });
});

describe("a password that only this editor had, in the files that a page keeps", () => {
  afterEach(() => void vi.useRealTimers());

  /** Opens files with a comment that has the password, and types it into its setting. */
  function typePassword() {
    vi.useFakeTimers();
    const opened = open({ files: withComment });
    opened.actions.setSecret("server_password", OLD, true);
    return opened;
  }
  const keptBy = ({ store }: ReturnType<typeof open>): string =>
    [store.withoutSecrets(), store.withoutSecrets(store.get().base.files)]
      .flatMap(({ files }) => files.map(({ text }) => text))
      .join("\n");

  it.each<[string, (opened: ReturnType<typeof open>) => void]>([
    ["another one took its place", ({ actions }) => actions.setSecret("server_password", NEW)],
    ["it got longer", ({ actions }) => actions.setSecret("server_password", `${OLD}23`, true)],
    ["it was switched off", ({ actions }) => actions.setSecret("server_password", null)],
    ["an undo took it back", ({ actions }) => actions.undo()],
    [
      "its line was removed from the text",
      ({ store, actions }) => {
        actions.editAsText();
        const { before } = store.get().configView.text!;
        actions.typeText(before.replace(/^server_password .*\n/, ""));
        actions.finishText();
      },
    ],
  ])("is covered after %s", (_, change) => {
    const opened = typePassword();
    vi.advanceTimersByTime(60_000);
    expect(keptBy(opened)).not.toContain(OLD);
    change(opened);
    expect(opened.text()).toContain(`# Say ${OLD} to join`);
    expect(opened.text()).not.toMatch(new RegExp(`^server_password ${OLD}$`, "m"));
    expect(keptBy(opened)).not.toContain(OLD);
  });

  it("counts at its longest, and what is on the way there and back is an ordinary word", () => {
    vi.useFakeTimers();
    const text = "# The password is with the officers\n# Last week it was password1\n";
    const { store, actions } = open({ files: files(text) });
    const letters = [..."password1"].map((_, at) => "password1".slice(0, at + 1));
    for (const typed of [...letters, ...letters.toReversed().slice(1), null, NEW]) {
      actions.setSecret("server_password", typed, true);
      vi.advanceTimersByTime(100);
    }
    const kept = store.withoutSecrets().files[0]!.text;
    expect(kept).toContain(text.replace("password1", "(hidden)"));
  });

  it("counts on the way as well when somebody stopped there", () => {
    vi.useFakeTimers();
    const { store, actions } = open({ files: files("# Everybody is welcome\n") });
    for (const typed of ["welcome", "welcome7"]) {
      actions.setSecret("server_password", typed, true);
      vi.advanceTimersByTime(60_000);
    }
    expect(store.withoutSecrets().files[0]!.text).toContain("# Everybody is (hidden)\n");
  });

  it("is covered when another one was pasted over it at once", () => {
    const opened = typePassword();
    vi.advanceTimersByTime(100);
    opened.actions.setSecret("server_password", NEW, true);
    expect(opened.store.get().past).toHaveLength(1);
    expect(keptBy(opened)).not.toContain(OLD);
  });
});

describe("a password in the name of a config that was made here", () => {
  const RULES = { name: "rules.txt", text: "server_region europe\n" };
  /** The files as a page keeps them, with a shared file that has the name that would be left. */
  function keptAs(name: string, change?: (opened: ReturnType<typeof open>) => void) {
    const text = `# ${name}\nserver_password ${OLD}\nimport rules.txt\n${ROUND}`;
    const entry = fileNameFor(name);
    const opened = open({ files: { entry, files: [{ name: entry, text }, RULES] }, name });
    change?.(opened);
    return opened.store.toKeep(opened.store.get().doc);
  }

  it.each<[string, Parameters<typeof keptAs>[1]]>([
    ["is still in it", undefined],
    ["was cut out of it", ({ actions }) => actions.rename("Rules")],
  ])(
    "isn't kept in the name of its file when a shared file is in the way, and it %s",
    (_, change) => {
      const { name, files } = keptAs(`Rules ${OLD}`, change);
      expect(name).toBe(change ? "Rules" : "Rules ••••••••");
      expect(files.entry).toBe("rules-2.txt");
      expect(files.files.map(({ name }) => name)).toEqual(["rules-2.txt", "rules.txt"]);
      expect(files.files[1]).toEqual(RULES);
      expect(JSON.stringify(files)).not.toContain(OLD);
    },
  );

  it("changes no file name without a password in it", () => {
    const { files } = keptAs("Event", ({ actions }) => actions.rename("Rules"));
    expect(files.entry).toBe("event.txt");
  });
});
