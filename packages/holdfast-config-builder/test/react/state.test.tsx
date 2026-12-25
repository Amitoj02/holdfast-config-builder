import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { changesBetween } from "../../src/core/changes";
import { findProblems } from "../../src/core/checks";
import { addRounds, moveRound } from "../../src/core/edit/rounds";
import { fileOf, type ConfigFiles } from "../../src/core/files";
import type { Doc, EditResult, SharedChoice } from "../../src/core/types";
import type { SavedDraft } from "../../src/react/props";
import { createActions } from "../../src/react/state/actions";
import { isDirty, outlineOf } from "../../src/react/state/select";
import type { Edit } from "../../src/react/state/snapshot";
import { EditorStore, type Host } from "../../src/react/state/store";

vi.mock("../../src/core/changes", { spy: true });
vi.mock("../../src/core/checks", { spy: true });

const round = (map: string, minutes = 20) =>
  `!map_rotation start\nmap_name ${map}\ngame_mode ArmyBattlefield\nround_time_minutes ${minutes}\n!map_rotation end\n`;
const files = (text: string, entry = "friday.txt"): ConfigFiles => ({
  entry,
  files: [{ name: entry, text }],
});
const FRIDAY = files(
  `server_name Friday\n\n${round("SpanishFarm")}\n${round("Highlands")}\n${round("Causeways")}`,
);

/** Small edits that do what the test needs and nothing else. */
function edited(doc: Doc, change: (text: string) => string, label: string): EditResult {
  const [main] = doc.files.files;
  const text = change(main!.text);
  if (text === main!.text) return { kind: "same" };
  return {
    kind: "done",
    doc: { ...doc, files: { ...doc.files, files: [{ ...main!, text }] } },
    label,
    touched: [],
  };
}
const setName =
  (name: string): Edit =>
  (doc) =>
    edited(doc, (text) => text.replace(/^server_name .*$/m, `server_name ${name}`), `set ${name}`);
const removeRound =
  (id: string): Edit =>
  (doc) => {
    const at = doc.rounds.findIndex((round) => round.id === id);
    const parts = doc.files.files[0]!.text.split(/(?=^!map_rotation start)/m);
    const result = edited(doc, () => parts.filter((_, i) => i !== at + 1).join(""), "remove it");
    if (result.kind !== "done") return result;
    return { ...result, doc: { ...result.doc, rounds: doc.rounds.filter((_, i) => i !== at) } };
  };
/** An edit in a file that rounds 2 and 3 share. */
const sharedEdit: Edit = (doc, shared) =>
  shared === undefined
    ? { kind: "ask", files: ["shared/rules.txt"], rounds: [2, 3] }
    : edited(doc, (text) => text.replace("20", "25"), `set it ${shared}`);

function open(host: Partial<Host> = {}) {
  const store = new EditorStore({ files: FRIDAY, finish: "export", ...host });
  const actions = createActions(store);
  const text = () => fileOf(store.get().doc.files, store.get().doc.files.entry)!.text;
  const labels = () => store.get().past.map(({ label }) => label);
  const roundId = (number: number) => store.get().doc.rounds[number - 1]!.id;
  return { store, actions, text, labels, roundId };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("undo and redo", () => {
  it("gives back the same text and selects the round that comes back", () => {
    const { store, actions, roundId } = open();
    const before = store.get().doc;
    const [second, third] = [roundId(2), roundId(3)];
    actions.select(second);
    store.run(removeRound(second));
    expect(store.get().selected).toBe(third);

    actions.undo();
    expect(store.get().doc).toBe(before);
    expect(store.get().selected).toBe(second);
    expect(store.get().flash?.rounds).toEqual([second]);
    expect(store.get().message?.text).toBe("Undone: remove it");

    actions.redo();
    expect(store.get().selected).toBe(third);
    expect(store.get().message?.text).toBe("Redone: remove it");
  });

  it("selects the round before when the last one is removed, and none when it was the only one", () => {
    const { store, actions, roundId } = open();
    const first = roundId(1);
    actions.select(roundId(3));
    store.run(removeRound(roundId(3)));
    expect(store.get().selected).toBe(roundId(2));
    store.run(removeRound(roundId(2)));
    store.run(removeRound(first));
    expect(store.get().selected).toBeNull();
    actions.undo();
    expect(store.get().selected).toBe(first);
  });

  it("shows where the undone edit was made, but doesn't leave the review", () => {
    const { store, actions } = open();
    actions.openServer();
    store.run(setName("Saturday"));
    actions.select(store.get().selected!);
    actions.undo();
    expect(store.get().view).toBe("server");

    actions.openReview();
    actions.redo();
    expect(store.get().view).toBe("review");
  });

  it("brings back the files from before together with what they were compared with", () => {
    const { store, actions, text } = open();
    store.run(setName("Saturday"));
    const { doc, base, changes, selected } = store.get();
    expect(changes).toHaveLength(1);

    const other = files(`server_name Other\n${round("Sharpton")}`, "other.txt");
    actions.openFiles(other, { label: "open other.txt", message: "Opened other.txt" });
    expect(text()).toContain("Sharpton");
    expect(store.get().changes).toEqual([]);
    expect(isDirty(store.get())).toBe(false);
    expect(store.get().configView.file).toBe("other.txt");

    actions.undo();
    expect(store.get()).toMatchObject({ doc, base, selected });
    expect(store.get().changes).toEqual(changes);
    expect(isDirty(store.get())).toBe(true);

    actions.redo();
    expect(store.get().changes).toEqual([]);
    expect(isDirty(store.get())).toBe(false);
  });

  it("forgets the undone steps after another edit", () => {
    const { store, actions, labels } = open();
    store.run(setName("A"));
    actions.undo();
    store.run(setName("B"));
    expect(store.get().future).toEqual([]);
    expect(labels()).toEqual(["set B"]);
  });
});

describe("quick edits", () => {
  it("makes one step of typing in one control, until there is a pause", () => {
    const { store, actions, labels } = open();
    for (const name of ["S", "Sa", "Sat"]) {
      store.run(setName(name), { key: "server_name" });
      vi.advanceTimersByTime(1_000);
    }
    expect(labels()).toEqual(["set Sat"]);

    vi.advanceTimersByTime(600);
    store.run(setName("Sat 2"), { key: "server_name" });
    expect(labels()).toEqual(["set Sat", "set Sat 2"]);

    actions.undo();
    actions.undo();
    expect(store.get().doc.files).toBe(FRIDAY);
  });

  it("keeps edits of different controls and edits without a key apart", () => {
    const { store, labels } = open();
    store.run(setName("A"), { key: "server_name" });
    store.run(setName("B"), { key: "something else" });
    store.run(setName("C"));
    store.run(setName("D"));
    expect(labels()).toHaveLength(4);
  });

  it("doesn't add to a step after an undo", () => {
    const { store, actions, labels } = open();
    store.run(setName("A"), { key: "name" });
    vi.advanceTimersByTime(2_000);
    store.run(setName("B"), { key: "name" });
    actions.undo();
    store.run(setName("C"), { key: "name" });
    expect(labels()).toEqual(["set A", "set C"]);
  });

  it("can be taken back as far as they are one step", () => {
    const { store, text, labels } = open();
    store.run(setName("A"), { key: "name" });
    const before = text();
    vi.advanceTimersByTime(2_000);
    for (const name of ["B", "C"]) store.run(setName(name), { key: "name" });
    store.takeBack("something else");
    expect(labels()).toEqual(["set A", "set C"]);
    for (let time = 0; time < 2; time++) {
      store.takeBack("name");
      expect(labels()).toEqual(["set A"]);
      expect(text()).toBe(before);
    }
  });

  it("leaves nothing to undo when something is typed and taken back", () => {
    const { store, labels } = open();
    const { doc } = store.get();
    store.run(setName("Fridays"), { key: "name" });
    store.run(setName("Friday"), { key: "name" });
    expect(labels()).toEqual([]);
    expect(store.get().doc).toBe(doc);
  });
});

describe("the question about a shared file", () => {
  it("waits for the answer, then makes the same edit with it", () => {
    const { store, actions, text, labels } = open();
    const edit = vi.fn(sharedEdit);
    const onDone = vi.fn();
    expect(store.run(edit, { key: "time", field: "round_time_minutes", onDone })).toBe("ask");

    expect(store.get().dialog).toMatchObject({
      type: "shared",
      files: ["shared/rules.txt"],
      rounds: [2, 3],
      options: { field: "round_time_minutes" },
    });
    expect(text()).toBe(FRIDAY.files[0]!.text);
    expect(onDone).not.toHaveBeenCalled();

    actions.answer("here");
    expect(edit).toHaveBeenLastCalledWith(expect.anything(), "here" satisfies SharedChoice);
    expect(labels()).toEqual(["set it here"]);
    expect(store.get().dialog).toBeNull();
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("knows how the config would be, for showing the new value", () => {
    const { store } = open();
    store.run(sharedEdit);
    const { dialog } = store.get();
    expect(dialog?.type === "shared" && dialog.after?.files.files[0]!.text).toContain("minutes 25");
  });

  it("changes nothing when it is closed", () => {
    const { store, actions } = open();
    store.run(sharedEdit);
    actions.closeDialog();
    actions.answer("everywhere");
    expect(store.get().past).toEqual([]);
    expect(store.get().doc.files).toBe(FRIDAY);
  });
});

describe("edits that change nothing", () => {
  it("says why an edit is refused", () => {
    const { store } = open();
    const why = "This round sets it twice.";
    expect(store.run(() => ({ kind: "refused", why }))).toBe("refused");
    expect(store.get()).toMatchObject({
      past: [],
      message: { text: why, hasUndo: false },
      announcement: { text: why },
    });
  });

  it("ignores an edit that makes no difference", () => {
    const { store } = open();
    const before = store.get();
    expect(store.run(setName("Friday"))).toBe("same");
    expect(store.get()).toBe(before);
  });

  it("keeps the config when it can't be read after an edit", () => {
    const { store } = open();
    const before = store.get();
    vi.mocked(findProblems).mockImplementationOnce(() => {
      throw new Error("A mistake in a check.");
    });
    expect(() => store.run(setName("Saturday"))).toThrow();
    expect(store.get()).toBe(before);
  });
});

describe("messages", () => {
  it.each<[string, (editor: ReturnType<typeof open>) => void]>([
    ["something else was edited", ({ store }) => store.run(setName("Saturday"))],
    ["somebody edits a file as text", ({ actions }) => actions.editAsText()],
  ])("don't offer an undo any more once %s", (_, happens) => {
    for (const hasUndo of [true, false]) {
      const editor = open();
      editor.actions.showMessage("Removed Highlands", { hasUndo });
      happens(editor);
      expect(editor.store.get().message === null).toBe(hasUndo);
    }
  });
});

describe("saving", () => {
  const savedAt = new Date("2026-12-23T14:02:00");
  /** A page that answers when the test says so. */
  function page() {
    const sent: ConfigFiles[] = [];
    const answers: { resolve(draft: SavedDraft): void; reject(error: Error): void }[] = [];
    const onSave = (files: ConfigFiles) => {
      sent.push(files);
      return new Promise<SavedDraft>((resolve, reject) => answers.push({ resolve, reject }));
    };
    return { sent, answers, onSave };
  }

  it("counts what was sent as saved, and not what was typed since", async () => {
    const { sent, answers, onSave } = page();
    const { store, actions } = open({ finish: "save", onSave });
    store.run(setName("Saturday"));
    const saving = actions.save();
    expect(store.get().isSaving).toBe(true);
    store.run(setName("Sunday"));
    answers[0]!.resolve({ savedAt });

    expect(await saving).toBe(true);
    expect(sent[0]!.files[0]!.text).toContain("Saturday");
    expect(store.get()).toMatchObject({
      isSaving: false,
      kept: { how: "saved", at: savedAt },
      message: { text: "Draft saved. The running server has not changed." },
    });
    expect(isDirty(store.get())).toBe(true);

    actions.undo();
    expect(isDirty(store.get())).toBe(false);
  });

  it("is dirty again when an undo goes behind the save", async () => {
    const { store, actions } = open({ finish: "save", onSave: async () => ({ savedAt }) });
    store.run(setName("Saturday"));
    await actions.save();
    expect(isDirty(store.get())).toBe(false);
    actions.undo();
    expect(store.get().changes).toEqual([]);
    expect(isDirty(store.get())).toBe(true);
  });

  it("keeps the edits and the reason when it fails", async () => {
    const { answers, onSave } = page();
    const { store, actions, text } = open({ finish: "save", onSave });
    store.run(setName("Saturday"));
    const saving = actions.save();
    answers[0]!.reject(new Error("You are signed out. Sign in again in another tab."));

    expect(await saving).toBe(false);
    expect(store.get()).toMatchObject({
      isSaving: false,
      saveError: "You are signed out. Sign in again in another tab.",
      kept: { how: "opened" },
    });
    expect(text()).toContain("Saturday");
    expect(isDirty(store.get())).toBe(true);
    expect(store.get().past).toHaveLength(1);

    const again = actions.save();
    expect(store.get().saveError).toBeNull();
    answers[1]!.resolve({ savedAt });
    expect(await again).toBe(true);
    expect(isDirty(store.get())).toBe(false);
  });

  it("doesn't get stuck when the page fails before it starts", async () => {
    const onSave = vi.fn((): Promise<SavedDraft> => {
      throw new Error("No connection.");
    });
    const { store, actions } = open({ finish: "save", onSave });
    expect(await actions.save()).toBe(false);
    expect(await actions.save()).toBe(false);
    expect(store.get().saveError).toBe("No connection.");
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("sends one version at a time, and the newest one last", async () => {
    const { sent, answers, onSave } = page();
    const { store, actions } = open({ finish: "save", onSave });
    store.run(setName("Saturday"));
    const first = actions.save();
    const unchanged = actions.save();
    answers[0]!.resolve({ savedAt });
    expect(await Promise.all([first, unchanged])).toEqual([true, true]);
    expect(sent).toHaveLength(1);

    const second = actions.save();
    store.run(setName("Sunday"));
    const third = actions.save();
    await Promise.resolve();
    expect(sent).toHaveLength(2);
    answers[1]!.resolve({ savedAt });
    await second;
    await vi.waitFor(() => expect(sent).toHaveLength(3));
    answers[2]!.resolve({ savedAt });
    expect(await third).toBe(true);
    expect(sent[2]!.files[0]!.text).toContain("Sunday");
    expect(isDirty(store.get())).toBe(false);
  });

  it("doesn't count another text as saved when the page still has the old one", () => {
    const { store } = open({ finish: "save" });
    store.open(files(round("Sharpton")), { label: "go back to the version from 14:02" });
    expect(isDirty(store.get())).toBe(true);
    expect(store.get().changes.length).toBeGreaterThan(0);
    store.undo();
    expect(isDirty(store.get())).toBe(false);
    expect(store.get().changes).toEqual([]);
  });

  it("counts a download as kept until the text differs from it", () => {
    const { store, actions } = open();
    store.run(setName("Saturday"));
    actions.markExported();
    expect(store.get().kept.how).toBe("exported");
    expect(isDirty(store.get())).toBe(false);
    actions.undo();
    expect(isDirty(store.get())).toBe(true);
    actions.redo();
    expect(isDirty(store.get())).toBe(false);
  });
});

describe("what the changes are compared with", () => {
  const live = files(FRIDAY.files[0]!.text.replace("minutes 20", "minutes 30"));

  it("is the baseline of the page, with the same ids for the same rounds", () => {
    const { store, roundId } = open({ baseline: live });
    expect(store.get().base.files).toBe(live);
    expect(store.get().base.rounds.map(({ id }) => id)).toEqual([1, 2, 3].map(roundId));
    expect(store.get().changes).toMatchObject([{ kind: "edit", round: roundId(1) }]);
  });

  it("is told in the same words when the draft is opened again", () => {
    const { store, roundId } = open({ baseline: FRIDAY });
    store.run((doc) => addRounds(doc, [{ map: "Linburg", mode: "ArmyAssault" }]));
    store.run(removeRound(roundId(2)));
    store.run((doc) => moveRound(doc, roundId(3), 2));
    const again = open({ files: store.get().doc.files, baseline: FRIDAY });
    for (const { changes } of [store.get(), again.store.get()]) {
      expect(changes.map(({ title, text }) => `${title}: ${text}`)).toEqual([
        "Round 2, Linburg: New. Army Assault, 20 minutes, France attacks.",
        "Highlands, was round 2: Removed.",
      ]);
    }
  });

  it("can change while the draft stays, for this step and the ones before", () => {
    const { store, actions } = open({ baseline: live });
    store.run(setName("Saturday"));
    const { doc } = store.get();
    store.setBaseline({ ...doc.files });
    expect(store.get().changes).toEqual([]);
    actions.undo();
    expect(store.get().changes).toHaveLength(1);
  });

  it("tells which problems are new", () => {
    const { store } = open({ baseline: files("server_name Friday\n") });
    expect(outlineOf(store.get())).toMatchObject({ mustFix: 0, newMustFix: 0 });
    store.run((doc) => ({
      kind: "done",
      doc: { ...doc, files: files("server_name Friday\n"), rounds: [] },
      label: "empty it",
      touched: [],
    }));
    expect(outlineOf(store.get())).toMatchObject({ mustFix: 1, newMustFix: 0, isDirty: true });
  });
});

describe("what a config says", () => {
  it("is only worked out when the config changes", () => {
    const { store, actions } = open();
    const { config } = store.get();
    actions.setPlayers(25);
    actions.openReview();
    actions.leaveReview();
    actions.toggleGroup("spawn");
    expect(store.get().config).toBe(config);
    expect(findProblems).toHaveBeenCalledTimes(1);
    expect(changesBetween).toHaveBeenCalledTimes(1);

    store.run(setName("Saturday"));
    expect(findProblems).toHaveBeenCalledTimes(2);
    expect(changesBetween).toHaveBeenCalledTimes(2);
  });
});

describe("getting around", () => {
  it("leads to a control: selects its round, opens its group and offers the way back", () => {
    const { store, actions, roundId } = open();
    store.set({ isRoomy: false });
    actions.openConfigView();
    actions.openReview();
    actions.openConfigView();
    actions.goTo({ round: roundId(2), target: "spawn_immunity_timer", isFromReview: true });
    expect(store.get()).toMatchObject({
      view: "round",
      selected: roundId(2),
      pane: "detail",
      cameFromReview: true,
      configView: { isOpen: false },
      jump: { target: "spawn_immunity_timer", isQuiet: false },
    });
    expect(store.get().openGroups.has("spawn")).toBe(true);

    actions.openReview();
    expect(store.get().cameFromReview).toBe(false);
  });

  it("leaves the files open next to a round when there is room", () => {
    const { store, actions } = open();
    actions.openConfigView();
    actions.goTo({ target: "server_name" });
    expect(store.get()).toMatchObject({ view: "server", configView: { isOpen: true } });
  });

  it("never changes the config when players are tried out", () => {
    const { store, actions } = open();
    const { doc } = store.get();
    actions.setPlayers(999);
    expect(store.get()).toMatchObject({ doc, players: 250, past: [] });
  });
});

describe("what the actions do besides the edit", () => {
  const RULES = "shared/rules.txt";
  const SECRET = "not-a-real-password-1";
  const imports = `import ${RULES}\nround_time_minutes`;
  const SHARED: ConfigFiles = {
    entry: "friday.txt",
    files: [
      { name: "friday.txt", text: FRIDAY.files[0]!.text.replace(/round_time_minutes/g, imports) },
      { name: RULES, text: "spawn_immunity_timer 4\n" },
    ],
  };

  it("selects the rounds that were added", () => {
    const { store, actions, roundId } = open();
    actions.openDialog({ type: "add-maps" });
    actions.addRounds([
      { map: "Sharpton", mode: "ArmyBattlefield" },
      { map: "Highlands", mode: "ArmyBattlefield" },
    ]);
    expect(store.get()).toMatchObject({
      selected: roundId(4),
      pane: "list",
      dialog: null,
      flash: { rounds: [roundId(4), roundId(5)] },
      message: { text: "Added 2 maps as rounds 4 to 5", hasUndo: true },
    });
  });

  it("selects the copy of a round, which stands right after it", () => {
    const { store, actions, roundId } = open();
    actions.duplicateRound(roundId(1));
    expect(store.get().doc.rounds).toHaveLength(4);
    expect(store.get().selected).toBe(roundId(2));
    expect(store.get().message?.text).toMatch(/to round 2\. .* leave round 1 alone\.$/);
  });

  it("says where a round went, and keeps the selection", () => {
    const { store, actions, roundId } = open();
    const { selected } = store.get();
    const last = roundId(3);
    actions.moveRound(last, 1);
    expect(roundId(1)).toBe(last);
    expect(store.get().selected).toBe(selected);
    expect(store.get().announcement.text).toMatch(/ moved to position 1 of 3$/);
  });

  it("asks before a shared rule changes for other rounds", () => {
    const { store, actions, text, roundId } = open({ files: SHARED });
    const shared = () => fileOf(store.get().doc.files, RULES)!.text;
    const question = {
      type: "shared",
      files: [RULES],
      rounds: [1, 2, 3],
      options: { round: roundId(1), field: "spawn_immunity_timer" },
    };
    actions.setRule(roundId(1), "spawn_immunity_timer", 3);
    expect(store.get().dialog).toMatchObject(question);
    actions.answer("everywhere");
    expect(shared()).toBe("spawn_immunity_timer 3\n");
    expect(text()).toBe(SHARED.files[0]!.text);

    actions.setRule(roundId(1), "spawn_immunity_timer", 2);
    actions.answer("here");
    expect(shared()).toBe("spawn_immunity_timer 3\n");
    expect(text()).toContain("spawn_immunity_timer 2");
  });

  it("only counts the rounds that rules were copied to", () => {
    const text = [round("SpanishFarm", 25), round("Highlands"), round("Causeways", 25)].join("\n");
    const { store, actions, roundId } = open({ files: files(text) });
    actions.copyRules(roundId(1), ["time"], [roundId(2), roundId(3)]);
    expect(store.get()).toMatchObject({
      flash: { rounds: [roundId(2)] },
      message: { text: "Copied 1 rule to 1 round" },
    });
  });

  it("shows class limits before there is one, which no file can say", () => {
    const { store, actions, roundId } = open();
    const id = roundId(2);
    actions.addRule(id, "limits");
    expect(store.get().past).toEqual([]);
    expect(store.get().startedLimits.has(id)).toBe(true);
    expect(store.get()).toMatchObject({ selected: id, jump: { target: "limits", isQuiet: true } });
    actions.removeRule(id, "limits");
    expect(store.get().startedLimits.has(id)).toBe(false);
  });

  it("never says a password", () => {
    const { store, actions, labels } = open();
    actions.setSecret("server_admin_password", SECRET);
    actions.undo();
    const { announcement, changes, future, message, problems } = store.get();
    const said = [labels(), future.map(({ label }) => label), message, announcement, changes];
    expect(future).toHaveLength(1);
    expect(JSON.stringify([said, problems])).not.toContain(SECRET);
    actions.redo();
    expect(JSON.stringify([store.get().changes, labels()])).not.toContain(SECRET);
  });
});

describe("typing in the text of a file", () => {
  it("counts as unsaved, and a save takes it along", async () => {
    const sent: ConfigFiles[] = [];
    const onSave = async (files: ConfigFiles) => {
      sent.push(files);
      return { savedAt: new Date() };
    };
    const { store, actions } = open({ finish: "save", onSave });
    actions.editAsText();
    expect(isDirty(store.get())).toBe(false);
    actions.typeText(store.get().configView.text!.before.replace("Friday", "Saturday"));
    expect(isDirty(store.get())).toBe(true);

    expect(await actions.save()).toBe(true);
    expect(sent[0]!.files[0]!.text).toBe(FRIDAY.files[0]!.text.replace("Friday", "Saturday"));
    expect(store.get().configView.text).toBeNull();
    expect(store.get().past).toHaveLength(1);
  });

  it("leaves everything as it was after Cancel", () => {
    const { store, actions } = open();
    actions.editAsText();
    actions.typeText("");
    actions.cancelText();
    expect(store.get().doc.files).toBe(FRIDAY);
    expect(store.get().configView).toMatchObject({ isOpen: true, text: null });
  });
});
