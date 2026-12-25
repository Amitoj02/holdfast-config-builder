import { describe, expect, it } from "vitest";
import { addSharedFile, renameDoc, replaceFiles } from "../src/core/edit/files";
import { applyChange } from "../src/core/edit/rounds";
import { fileOf, type ConfigFile } from "../src/core/files";
import { openDoc, readConfig } from "../src/core/read";
import type { Doc, EditResult } from "../src/core/types";
import { writeConfig } from "../src/core/write";

const MAIN = "main.txt";
const RULES = "shared/rules.txt";

const filesOf = (text: string, shared: Record<string, string> = {}) => ({
  entry: MAIN,
  files: Object.entries({ [MAIN]: text, ...shared }).map(([name, text]): ConfigFile => ({
    name,
    text,
  })),
});
const open = (text: string, shared: Record<string, string> = {}) => openDoc(filesOf(text, shared));
const textOf = (doc: Doc) => fileOf(doc.files, doc.files.entry)!.text;
const idOf = (doc: Doc, number = 1) => doc.rounds[number - 1]!.id;

function done(result: EditResult): Extract<EditResult, { kind: "done" }> {
  if (result.kind !== "done") throw new Error(`Not done: ${JSON.stringify(result)}`);
  return result;
}

const round = (...lines: string[]) =>
  ["!map_rotation start", ...lines, "!map_rotation end", ""].join("\n");
const FARM = round("map_name SpanishFarm", "game_mode ArmyConquest", "conquest_max_tickets 900");
const FORT = round("map_name FortPierre", "game_mode ArmySiege", `import ${RULES}`);
const BROKEN = "!map_rotation start\nmap_name Highlands\n";

describe("renameDoc", () => {
  const made = () =>
    openDoc(writeConfig("Friday Lineup", { server: { server_name: "Friday" }, rounds: [] }), {
      name: "Friday Lineup",
      isNew: true,
    });

  it("gives a config that was made here the new name in its first line and as file name", () => {
    const doc = made();
    const result = done(renameDoc(doc, "Sunday Café"));
    expect(result.label).toBe("rename to “Sunday Café”");
    expect(result.doc.name).toBe("Sunday Café");
    expect(result.doc.files.entry).toBe("sunday-cafe.txt");
    expect(result.doc.files.files.map(({ name }) => name)).toEqual(["sunday-cafe.txt"]);
    expect(textOf(result.doc)).toBe(textOf(doc).replace("# Friday Lineup", "# Sunday Cafe"));
    const back = done(renameDoc(result.doc, "Friday Lineup")).doc;
    expect(back.files).toEqual(doc.files);
  });

  it("changes no byte of a file that was opened, and not its name either", () => {
    const doc = open(`# main\n${FARM}`);
    const result = done(renameDoc(doc, "Friday"));
    expect(result.doc.name).toBe("Friday");
    expect(result.doc.files).toBe(doc.files);
    expect(result.doc.rounds).toBe(doc.rounds);
  });

  it("leaves a first line alone that a person wrote", () => {
    const doc = made();
    const files = {
      ...doc.files,
      files: doc.files.files.map((file) => ({
        ...file,
        text: file.text.replace("# Friday Lineup", "# Friday Lineup, the best one"),
      })),
    };
    const result = done(renameDoc({ ...doc, files }, "Sunday"));
    expect(textOf(result.doc)).toBe(files.files[0]!.text);
  });

  it("doesn't take the name of another file", () => {
    const doc = made();
    const { entry, files } = doc.files;
    const other = { name: "sunday.txt", text: "friendly_fire true\n" };
    const result = done(
      renameDoc({ ...doc, files: { entry, files: [...files, other] } }, "Sunday"),
    );
    expect(result.doc.files.entry).toBe(entry);
    expect(result.doc.files.files).toHaveLength(2);
  });

  it("never shows a password in the name of the edit", () => {
    const doc = open("server_admin_password not-a-real-password-1\n");
    const { label } = done(renameDoc(doc, "with not-a-real-password-1"));
    expect(label).not.toContain("not-a-real-password-1");
  });

  it("does nothing for the same name, and works in a file that can't be read", () => {
    const doc = open(BROKEN);
    expect(renameDoc(doc, doc.name)).toEqual({ kind: "same" });
    expect(done(renameDoc(doc, "Friday")).doc.name).toBe("Friday");
  });
});

describe("addSharedFile", () => {
  const file = { name: RULES, text: "friendly_fire true\r\n" };

  it("adds the file as it is and names the rounds that read it", () => {
    const doc = open(FARM + FORT);
    expect(readConfig(doc).missing).toEqual([RULES]);
    const result = done(addSharedFile(doc, file));
    expect(result.label).toBe(`add ${RULES}`);
    expect(result.touched).toEqual([idOf(doc, 2)]);
    expect(result.doc.files.files).toEqual([...doc.files.files, file]);
    expect(result.doc.rounds).toBe(doc.rounds);
    expect(readConfig(result.doc).missing).toEqual([]);
  });

  it("finds the rounds when the path is written in another way", () => {
    const doc = open(FORT.replace(RULES, ".\\Shared\\rules.txt"));
    expect(done(addSharedFile(doc, file)).touched).toEqual([idOf(doc)]);
  });

  it("never replaces a file that is there", () => {
    const doc = open(FORT, { [RULES]: file.text });
    expect(addSharedFile(doc, file)).toEqual({ kind: "same" });
    const other = { name: RULES, text: "friendly_fire false\n" };
    expect(addSharedFile(doc, other)).toEqual({
      kind: "refused",
      why: `${RULES} is here already.`,
    });
    expect(addSharedFile(doc, { name: MAIN, text: "" }).kind).toBe("refused");
  });
});

describe("replaceFiles", () => {
  const label = "open friday.txt";

  it("keeps the ids of the rounds that are still there and names those that changed", () => {
    const doc = open(FARM + FORT);
    const files = filesOf(FORT + round("map_name Linburg") + FARM.replace("900", "500"));
    const result = done(replaceFiles(doc, files, { label }));
    expect(result.label).toBe(label);
    expect(result.doc.files).toBe(files);
    const [fort, fresh, farm] = result.doc.rounds.map(({ id }) => id);
    expect([fort, farm]).toEqual([idOf(doc, 2), idOf(doc, 1)]);
    expect([idOf(doc, 1), idOf(doc, 2)]).not.toContain(fresh);
    expect(result.touched).toEqual([fresh, farm]);
  });

  it("keeps rules that were set aside only for a round whose text is the same", () => {
    const doc = open(FARM + FORT);
    const siege = done(applyChange(doc, idOf(doc), { mode: "ArmySiege" })).doc;
    const same = done(replaceFiles(siege, filesOf(`# new\n\n${textOf(siege)}`), { label }));
    expect(same.doc.rounds).toEqual(siege.rounds);
    expect(same.touched).toEqual([]);
    const other = done(replaceFiles(siege, filesOf(textOf(doc)), { label }));
    expect(other.doc.rounds).toEqual(doc.rounds);
  });

  it("notices a change in a shared file", () => {
    const doc = open(FARM + FORT, { [RULES]: "friendly_fire true\n" });
    const files = filesOf(FARM + FORT, { [RULES]: "friendly_fire false\n" });
    expect(done(replaceFiles(doc, files, { label })).touched).toEqual([idOf(doc, 2)]);
  });

  it("takes the name of another file, or the one that it is given", () => {
    const doc = { ...open(FARM), name: "Friday", isNew: true };
    const other = { entry: "sunday.txt", files: [{ name: "sunday.txt", text: FARM }] };
    const opened = done(replaceFiles(doc, other, { label })).doc;
    expect([opened.name, opened.isNew]).toEqual(["sunday", false]);
    const named = done(replaceFiles(doc, other, { label, name: "Sunday Fun", isNew: true })).doc;
    expect([named.name, named.isNew]).toEqual(["Sunday Fun", true]);
    const own = done(replaceFiles(doc, filesOf(FORT), { label })).doc;
    expect([own.name, own.isNew]).toEqual(["Friday", true]);
  });

  it("does nothing for the same files and takes one that can't be read", () => {
    const doc = open(FARM);
    expect(replaceFiles(doc, filesOf(FARM), { label })).toEqual({ kind: "same" });
    const broken = done(replaceFiles(doc, filesOf(BROKEN), { label })).doc;
    expect(readConfig(broken).broken).not.toBeNull();
    expect(done(replaceFiles(broken, filesOf(FARM), { label })).doc.rounds).toHaveLength(1);
  });
});
