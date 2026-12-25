import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fileOf, readConfigFile, toBytes, type ConfigFiles } from "../src/core/files";
import { readLines } from "../src/core/lines";
import { openDoc, readConfig } from "../src/core/read";
import { editableText, editText } from "../src/core/text-edit";
import type { Doc, EditResult } from "../src/core/types";
import { numbers } from "./support/numbers";
import { leaksIn, pick, secretConfig } from "./support/secret-configs";

const PASSWORD = "not-a-real-password-1";

function open(main: string, shared = ""): Doc {
  const files: ConfigFiles = {
    entry: "friday-lineup.txt",
    files: [
      { name: "friday-lineup.txt", text: main },
      { name: "shared/rules.txt", text: shared },
    ],
  };
  return openDoc(files);
}

function done(result: EditResult): Extract<EditResult, { kind: "done" }> {
  if (result.kind !== "done") throw new Error(`It is ${JSON.stringify(result)}.`);
  return result;
}

const MAIN = "friday-lineup.txt";
const textOf = (doc: Doc, file = MAIN) => fileOf(doc.files, file)!.text;
const shownOf = (main: string) => editableText(open(main), MAIN);

/** The text of the main file after somebody changed it. */
function edited(main: string, change: (text: string) => string): string {
  const doc = open(main);
  return textOf(done(editText(doc, MAIN, change(editableText(doc, MAIN)))).doc);
}

/** Why a change is refused. */
function whyNot(main: string, change: (text: string) => string): string {
  const doc = open(main);
  const result = editText(doc, MAIN, change(editableText(doc, MAIN)));
  if (result.kind !== "refused") throw new Error(`It is ${result.kind}.`);
  return result.why;
}

describe("a file as text to type in", () => {
  it("has the line endings of a text box and no byte order mark", () => {
    expect(shownOf("\uFEFFserver_name A\r\n\r\nserver_region usa\r# B")).toBe(
      "server_name A\n\nserver_region usa\n# B",
    );
  });

  it("has a number in place of every secret", () => {
    const text = `server_password ${PASSWORD}\n# Say ${PASSWORD}\nrc login a b\nserver_admin_password <ADMIN_PASSWORD>\n`;

    expect(shownOf(text)).toBe(
      "server_password (hidden-1)\n# Say (hidden-2)\nrc login (hidden-3)\nserver_admin_password <ADMIN_PASSWORD>\n",
    );
  });

  it("doesn't use a number that the file has already", () => {
    expect(shownOf("# See (hidden-1)\nserver_password abc\n")).toBe(
      "# See (hidden-1)\nserver_password (hidden-2)\n",
    );
  });

  it("is empty for a file that isn't here", () => {
    expect(editableText(open(""), "other.txt")).toBe("");
  });
});

describe("text that is put back", () => {
  it("is one edit, called after the file", () => {
    const doc = open("server_name A\n");

    expect(editText(doc, MAIN, "server_name B\n")).toMatchObject({
      kind: "done",
      label: "edit friday-lineup.txt as text",
      touched: [],
      doc: { name: doc.name, isNew: doc.isNew },
    });
  });

  it("is no edit when nothing was changed", () => {
    const main = `\uFEFFserver_name A\r\nserver_password ${PASSWORD}\r# (hidden-1)\n\n\r\nend`;
    const doc = open(main);

    expect(editText(doc, MAIN, editableText(doc, MAIN))).toEqual({ kind: "same" });
    expect(editText(doc, MAIN, editableText(doc, MAIN).replaceAll("\n", "\r\n"))).toEqual({
      kind: "same",
    });
  });

  it("can't be put into a file that isn't here", () => {
    expect(editText(open(""), "other.txt", "server_name A")).toEqual({
      kind: "refused",
      why: "other.txt isn't here, so its text can't be changed.",
    });
  });

  it("can repair a file whose rounds can't be told apart", () => {
    const doc = open("!map_rotation start\nmap_name Linburg\n");
    const next = done(editText(doc, MAIN, `${editableText(doc, MAIN)}!map_rotation end\n`)).doc;

    expect(readConfig(doc).broken).not.toBeNull();
    expect(readConfig(next)).toMatchObject({ broken: null, rounds: [{ number: 1 }] });
  });

  it("can't have characters that the file has no bytes for", () => {
    const main = {
      name: MAIN,
      text: `server_password ${PASSWORD}\n`,
      encoding: "latin-1" as const,
    };
    const doc = openDoc({ entry: MAIN, files: [main] });

    expect(editText(doc, MAIN, "server_password (hidden-1)\nserver_name Łódź\n")).toEqual({
      kind: "refused",
      why: "Line 2: friday-lineup.txt is an old kind of text file that can't hold one of these characters. Plain letters, numbers and signs work.",
    });
    expect(done(editText(doc, MAIN, "server_name Zürich\n")).doc.files.files[0]).toEqual({
      ...main,
      text: "server_name Zürich\n",
    });
  });

  it("can't have a character that no config file has", () => {
    expect(editText(open("friendly_fire true\n"), MAIN, "# One\n# T\0wo\n")).toEqual({
      kind: "refused",
      why: "Line 2: One of these characters can't stand in a config file. Type the text instead of pasting it.",
    });
  });
});

describe("line endings", () => {
  it("stay with their lines, whatever happens around them", () => {
    const main = "a 1\r\nb 2\nc 3\r\nd 4\n";

    expect(edited(main, (text) => text.replace("a 1\n", ""))).toBe("b 2\nc 3\r\nd 4\n");
    expect(edited(main, () => "c 3\na 1\nb 2\nd 4\n")).toBe("c 3\r\na 1\r\nb 2\nd 4\n");
  });

  it("stay when a line is changed", () => {
    expect(edited("a 1\r\nb 2\nc 3\r\n", (text) => text.replace("2", "5"))).toBe(
      "a 1\r\nb 5\nc 3\r\n",
    );
  });

  it("are those of the line above for a new line", () => {
    const main = "a 1\r\nb 2\nc 3\r\n";

    expect(edited(main, (text) => text.replace("a 1", "a 1\nnew"))).toBe(
      "a 1\r\nnew\r\nb 2\nc 3\r\n",
    );
    expect(edited(main, (text) => text.replace("b 2", "b 2\nnew\nnew"))).toBe(
      "a 1\r\nb 2\nnew\nnew\nc 3\r\n",
    );
    expect(edited(main, (text) => `new\n${text}`)).toBe("new\r\na 1\r\nb 2\nc 3\r\n");
    expect(edited("", () => "a 1\nb 2\n")).toBe("a 1\nb 2\n");
  });

  it("never swallow an empty line", () => {
    expect(edited("a 1\rb 2\n\nc 3\n", (text) => text.replace("b 2\n", ""))).toBe("a 1\r\rc 3\n");
  });
});

describe("the end of a file", () => {
  it("has a line ending again when a line is added behind the last one", () => {
    expect(edited("a 1\r\n", (text) => `${text}b 2`)).toBe("a 1\r\nb 2\r\n");
  });

  it("stays without a line ending when it had none", () => {
    expect(edited("a 1\r\nb 2", (text) => `${text}\nc 3`)).toBe("a 1\r\nb 2\r\nc 3");
    expect(edited("a 1\r\nb 2", (text) => text.replace("2", "3"))).toBe("a 1\r\nb 3");
    expect(edited("a 1\r\nb 2", () => "a 1")).toBe("a 1");
  });

  it("changes when somebody changes it", () => {
    expect(edited("a 1\r\nb 2\r\n", (text) => text.slice(0, -1))).toBe("a 1\r\nb 2");
    expect(edited("a 1\r\nb 2", (text) => `${text}\n`)).toBe("a 1\r\nb 2\r\n");
    expect(edited("a 1\r\nb 2\r\n", (text) => `${text}\n`)).toBe("a 1\r\nb 2\r\n\r\n");
  });
});

describe("a byte order mark", () => {
  it("stays at the start, whatever line comes first", () => {
    const main = "\uFEFFserver_name A\nserver_region usa\n";

    expect(edited(main, (text) => `# New\n${text}`)).toBe(
      "\uFEFF# New\nserver_name A\nserver_region usa\n",
    );
    expect(edited(main, (text) => text.replace("server_name A\n", ""))).toBe(
      "\uFEFFserver_region usa\n",
    );
    expect(edited(main, () => "")).toBe("\uFEFF");
  });
});

describe("hidden secrets in a text that is put back", () => {
  const main = `server_name A\nserver_password ${PASSWORD}\nserver_admin_password one two #3\nrc login abc\n# Say ${PASSWORD} to join\n`;

  it("come back, also when their lines moved", () => {
    const shown = shownOf(main);

    expect(edited(main, (text) => text.replace("server_name A", "server_name B"))).toBe(
      main.replace("server_name A", "server_name B"),
    );
    expect(edited(main, () => shown.split("\n").toReversed().join("\n").slice(1))).toBe(
      `${main.trimEnd().split("\n").toReversed().join("\n")}\n`,
    );
  });

  it("may be deleted with their lines", () => {
    expect(edited(main, (text) => text.replace("server_password (hidden-1)\n", ""))).toBe(
      main.replace(`server_password ${PASSWORD}\n`, ""),
    );
  });

  it("may be replaced by a typed value", () => {
    expect(edited(main, (text) => text.replace("(hidden-1)", "not-a-real-password-2"))).toContain(
      "server_password not-a-real-password-2\n",
    );
  });

  it("may be switched off and on again, because the setting is the same", () => {
    const off = edited(main, (text) => text.replace("server_password", "# Server_Password"));

    expect(off).toContain(`# Server_Password ${PASSWORD}\n`);
    expect(edited(off, (text) => text.replace("# Server_Password", "server_password"))).toBe(main);
    expect(edited(main, (text) => text.replace("rc login", "#rc login"))).toContain(
      "#rc login abc\n",
    );
  });

  it("may stay in a sentence that is changed around them", () => {
    expect(edited(main, (text) => text.replace("to join", "at the door"))).toContain(
      `# Say ${PASSWORD} at the door\n`,
    );
  });

  it("may stay in the address of a webhook that gets another token", () => {
    const address = "https://discord.com/api/webhooks/990000000000000001";
    const webhook = `# ${address}/not-a-real-token-1\n`;

    expect(shownOf(webhook)).toBe("# https://discord.com/api/webhooks/(hidden-1)/(hidden-2)\n");
    expect(edited(webhook, (text) => text.replace("(hidden-2)", "not-a-real-token-2"))).toBe(
      `# ${address}/not-a-real-token-2\n`,
    );
    expect(whyNot(webhook, () => "server_name (hidden-1)\n")).toMatch(/^Line 1: \(hidden-1\) can/);
  });

  it("can't move behind another setting, where people might read them", () => {
    const why =
      "(hidden-1) can only stand behind server_password, with nothing after it. Type the value instead.";

    expect(whyNot(main, (text) => text.replace("server_name A", "server_name (hidden-1)"))).toBe(
      `Line 1: ${why}`,
    );
    expect(whyNot(main, (text) => text.replace("(hidden-2)", "(hidden-1)"))).toBe(`Line 3: ${why}`);
    expect(whyNot(main, (text) => text.replace("(hidden-1)", "(hidden-1) #2"))).toBe(
      `Line 2: ${why}`,
    );
    expect(whyNot(main, (text) => `${text}server_name server_password (hidden-1)`)).toBe(
      `Line 6: ${why}`,
    );
    expect(whyNot(main, (text) => `${text}server_password a (hidden-1)`)).toBe(`Line 6: ${why}`);
  });

  it("can't leave the line that they are in without being the whole value of a setting", () => {
    expect(whyNot(main, (text) => text.replace("# Say", "server_name"))).toBe(
      "Line 5: (hidden-4) can only stay in the line that it was in, switched off. Type the value instead.",
    );
    expect(
      whyNot(`rc broadcast Say ${PASSWORD}\nserver_password ${PASSWORD}\n`, (text) =>
        text.replace("rc broadcast", "rc set"),
      ),
    ).toMatch(/^Line 1: \(hidden-1\) can only stay/);
  });

  it("can't be read by the players when their line is switched on", () => {
    const off = `#server_name ${PASSWORD}\n// rc broadcast Say ${PASSWORD}\n${main}`;
    const why = "can only stay in the line that it was in, switched off. Type the value instead.";

    expect(whyNot(off, (text) => text.replace("#server", "server"))).toBe(
      `Line 1: (hidden-1) ${why}`,
    );
    expect(whyNot(off, (text) => text.replace("// rc", "rc"))).toBe(`Line 2: (hidden-2) ${why}`);
    expect(edited(`server_name ${off.slice(13)}`, (text) => `#${text}`)).toBe(off);
  });

  it("can't stand a second time in a console command, where all before it counts", () => {
    const command = `rc broadcast Say ${PASSWORD}\n${main}`;

    expect(whyNot(command, (text) => text.replace("(hidden-1)", "(hidden-1) (hidden-1)"))).toBe(
      "Line 1: (hidden-1) can only stay in the line that it was in. Type the value instead.",
    );
    expect(edited(main, (text) => text.replace("(hidden-4)", "(hidden-4) (hidden-4)"))).toContain(
      `# Say ${PASSWORD} ${PASSWORD} to join\n`,
    );
  });

  it("can't be made up", () => {
    expect(whyNot(main, (text) => `${text}server_password (hidden-9)`)).toBe(
      "Line 6: This file has no (hidden-9). Type the value instead.",
    );
  });
});

describe("rounds in a text that is put back", () => {
  const round = (map: string, more = "") =>
    `!map_rotation start\nmap_name ${map}\n${more}!map_rotation end\n\n`;
  const main = `server_name A\n\n${round("Linburg")}${round("Sharpton", "import shared/rules.txt\n")}${round("Arendorf")}`;
  const idsOf = (doc: Doc) => doc.rounds.map(({ id }) => id);

  it("keep their ids and what belongs to them", () => {
    const opened = open(main);
    const aside = [{ raw: "conquest_max_tickets 300\n", above: ["!map_rotation start"] }];
    const doc = { ...opened, rounds: opened.rounds.map((meta) => ({ ...meta, aside })) };
    const [one, two, three] = idsOf(doc);
    const text = editableText(doc, MAIN)
      .replace(round("Linburg"), "")
      .replace("map_name Sharpton", "map_name Sharpton\nround_time_minutes 20");
    const { doc: next, touched } = done(editText(doc, MAIN, text + round("Fort Winston")));

    expect(idsOf(next).slice(0, 2)).toEqual([two, three]);
    expect([one, two, three]).not.toContain(idsOf(next)[2]);
    expect(next.rounds.map((meta) => meta.aside)).toEqual([aside, aside, undefined]);
    expect(touched).toEqual([two, idsOf(next)[2]]);
  });

  it("are changed by the text of a shared file that they read", () => {
    const doc = open(main, "friendly_fire true\r\n");
    const { doc: next, touched } = done(editText(doc, "shared/rules.txt", "friendly_fire false\n"));

    expect(textOf(next, "shared/rules.txt")).toBe("friendly_fire false\r\n");
    expect(textOf(next)).toBe(main);
    expect(idsOf(next)).toEqual(idsOf(doc));
    expect(touched).toEqual([idsOf(doc)[1]]);
  });
});

describe("real files", () => {
  const folder = new URL("./files/", import.meta.url);
  const names = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) =>
    name.endsWith(".txt"),
  );

  it.each(names)("keep every byte when nothing is changed: %s", (name) => {
    const bytes = readFileSync(new URL(name.replaceAll("\\", "/"), folder));
    const file = readConfigFile(name, bytes);
    const doc = openDoc({ entry: name, files: [file] });
    const text = editableText(doc, name);

    expect(editText(doc, name, text)).toEqual({ kind: "same" });
    const { doc: next } = done(editText(doc, name, `# New\n${text}`));
    const back = done(editText(next, name, text)).doc;
    expect(Buffer.from(toBytes(back.files.files[0]!)).equals(bytes)).toBe(true);
  });
});

describe("invented secrets of many shapes", () => {
  it("never appear in the text or in a refusal, and come back exactly", () => {
    const random = numbers(415);
    let refusals = 0;
    for (let run = 0; run < 600; run++) {
      const { files, secrets } = secretConfig(random);
      const doc = openDoc(files);
      for (const { name, text } of files.files) {
        const shown = editableText(doc, name);
        expect(leaksIn(shown, secrets)).toEqual([]);
        expect(editText(doc, name, shown)).toEqual({ kind: "same" });

        // Every line together with what it stands for, moved, copied, deleted and added at will.
        const raws = readLines(text).map((line) => line.text.replace(/^\uFEFF/, ""));
        const lines = shown
          .replace(/\n$/, "")
          .split("\n")
          .map((line, at) => ({ line, raw: raws[at]! }));
        for (let step = 0; step < 6; step++) {
          const at = random(lines.length);
          const [line] = random(2) ? lines.slice(at, at + 1) : lines.splice(at, 1);
          if (random(3)) lines.splice(random(lines.length), 0, line!);
          if (!random(3)) lines.splice(at, 0, { line: "damage_split 50", raw: "damage_split 50" });
        }
        const isMarker = /^\s*(?:!|import)/;
        const next = lines.filter(({ line }) => !isMarker.test(line));
        const typed = next.map(({ line }) => `${line}\n`).join("");
        const result = done(editText(doc, name, typed));
        expect(result.label).toBe(`edit ${name} as text`);
        expect(
          readLines(textOf(result.doc, name).replace(/^\uFEFF/, "")).map((line) => line.text),
        ).toEqual(next.map(({ raw }) => raw));
        expect(textOf(result.doc, name).startsWith("\uFEFF")).toBe(text.startsWith("\uFEFF"));

        const places = ["server_name (hidden-%)", "server_password x(hidden-%)", "# (hidden-%) !"];
        const wrong = pick(random, places).replace("%", String(3 + random(12)));
        const refused = editText(doc, name, `${shown}\n${wrong}`);
        if (refused.kind !== "refused") continue;
        refusals++;
        expect(refused.why).toMatch(
          /^Line \d+: (?:\(hidden-\d+\) can only st|This file has no \(hidden-)/,
        );
        expect(leaksIn(refused.why, secrets)).toEqual([]);
      }
    }
    expect(refusals).toBeGreaterThan(1000);
  });
});
