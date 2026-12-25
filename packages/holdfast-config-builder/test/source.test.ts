import { describe, expect, it } from "vitest";
import type { ConfigFiles } from "../src/core/files";
import { readLines } from "../src/core/lines";
import { longSample } from "../src/core/presets";
import { openDoc, readConfig } from "../src/core/read";
import { sourceLines } from "../src/core/source";
import type { SourceLine } from "../src/core/types";
import { numbers } from "./support/numbers";
import { leaksIn, secretConfig } from "./support/secret-configs";

const MAIN = `server_name Friday
#server_password not-a-real-password-1
made_up_setting 4
server_port 20100
150 what

# Round 1: Spanish Farm, France attacks
!map_rotation start
map_name SpanishFarm
import shared/rules.txt
friendly_fire true
population_low_playable true
objects_override prop 1 2 3
!map_rotation end
`;
const SHARED = "# Rules\nround_time_minutes 20\ncharge_time 3\nserver_region europe\n";

const filesOf = (main: string, shared = SHARED): ConfigFiles => ({
  entry: "main.txt",
  files: [
    { name: "main.txt", text: main },
    { name: "shared/rules.txt", text: shared },
  ],
});
const open = (main: string, shared?: string) => openDoc(filesOf(main, shared));

/** One thing about every line that isn't blank. */
function told<K extends keyof SourceLine>(lines: readonly SourceLine[], key: K) {
  return lines.filter(({ kind }) => kind !== "blank").map((line) => line[key]);
}
const changedIn = (lines: readonly SourceLine[]) =>
  lines.filter((line) => line.isChanged).map(({ number, text }) => `${number} ${text}`);

describe("the lines of a file", () => {
  it("are shown as written, with their numbers", () => {
    const lines = sourceLines(open("server_name  A \r\n\r\n# B"), "main.txt");

    expect(lines.map(({ number, kind, text }) => [number, kind, text])).toEqual([
      [1, "setting", "server_name  A "],
      [2, "blank", ""],
      [3, "comment", "# B"],
    ]);
  });

  it("are none for a file that isn't here", () => {
    expect(sourceLines(open("import other.txt\n"), "other.txt")).toEqual([]);
  });

  it("say where the value is, also behind something that is covered", () => {
    const doc = open(
      "server_name  A B # C\nserver_region usa # x\nserver_password abc\nmade_up abc123 on\nrc login abc123\nserver_port\n",
    );
    const values = sourceLines(doc, "main.txt").map((line) =>
      line.text.slice(line.valueAt, line.valueEnd),
    );

    expect(values).toEqual(["A B # C", "usa", "••••••••", "•••••••• on", "login ••••••••", ""]);
  });

  it("know the control that shows them", () => {
    const doc = open(MAIN);

    expect(told(sourceLines(doc, "main.txt"), "field")).toEqual([
      "server_name",
      "server_password",
      "kept",
      "kept",
      "kept",
      undefined,
      undefined,
      "map_name",
      "imports",
      "friendly_fire",
      "population",
      "kept",
      undefined,
    ]);
    expect(told(sourceLines(doc, "shared/rules.txt"), "field")).toEqual([
      "kept",
      "round_time_minutes",
      "kept",
      "kept",
    ]);
  });

  it("lead to the vote for its list of modes, which the editor writes together with it", () => {
    const doc = open(
      "map_voting_gameplay_modes ArmySiege\n\n!map_rotation start\nmap_name Linburg\ngame_mode ArmySiege\n!map_rotation end\n",
    );

    expect(sourceLines(doc, "main.txt")[0]!.field).toBe("map_voting_enabled");
  });

  it("have no control in a file that nothing reads", () => {
    const doc = open("server_name A\n");

    expect(told(sourceLines(doc, "shared/rules.txt"), "field")).toEqual(Array(4).fill(undefined));
  });

  it("belong to a round from its comment to its end, in the main file only", () => {
    const doc = open(MAIN);
    const [{ id } = { id: "" }] = readConfig(doc).rounds;
    const lines = sourceLines(doc, "main.txt");

    expect(lines.filter(({ round }) => round === id).map(({ number }) => number)).toEqual([
      7, 8, 9, 10, 11, 12, 13, 14,
    ]);
    expect(told(sourceLines(doc, "shared/rules.txt"), "round")).toEqual(Array(4).fill(undefined));
  });

  it("say which settings nobody knows", () => {
    const lines = sourceLines(open(MAIN), "main.txt");

    expect(lines.filter(({ isUnknown }) => isUnknown).map(({ text }) => text)).toEqual([
      "made_up_setting 4",
      "150 what",
    ]);
  });

  it("can be shown when the rounds can't be told apart", () => {
    const doc = open("!map_rotation start\nmap_name Linburg\n!map_rotation start\n");

    expect(readConfig(doc).broken).not.toBeNull();
    expect(sourceLines(doc, "main.txt")).toHaveLength(3);
  });
});

describe("secrets in the lines of a file", () => {
  it("are covered and told", () => {
    const doc = open(
      "\uFEFFserver_password not-a-real-password-1\n# Say not-a-real-password-1\nserver_admin_password <ADMIN_PASSWORD>\n",
    );

    expect(sourceLines(doc, "main.txt").map(({ text, isSecret }) => [text, isSecret])).toEqual([
      ["\uFEFFserver_password ••••••••", true],
      ["# Say ••••••••", true],
      ["server_admin_password <ADMIN_PASSWORD>", false],
    ]);
  });

  it("never appear, in whatever shape they are typed", () => {
    const random = numbers(77);
    for (let run = 0; run < 400; run++) {
      const { files, secrets } = secretConfig(random);
      const doc = openDoc(files);
      const base = openDoc(secretConfig(random).files);
      for (const { name, text } of files.files) {
        const lines = sourceLines(doc, name, base);

        expect(leaksIn(JSON.stringify(lines), secrets)).toEqual([]);
        expect(lines).toHaveLength(readLines(text).length);
        for (const line of lines) {
          expect(line.valueAt).toBeLessThanOrEqual(line.valueEnd);
          expect(line.valueEnd).toBeLessThanOrEqual(line.text.length);
        }
      }
    }
  });
});

describe("changed lines", () => {
  it("are none without something to compare with, and none in the same text", () => {
    const doc = open(MAIN);

    expect(changedIn(sourceLines(doc, "main.txt"))).toEqual([]);
    expect(changedIn(sourceLines(doc, "main.txt", open(MAIN)))).toEqual([]);
  });

  it("are only the new ones, not all that stand behind them", () => {
    const next = MAIN.replace("server_port", "server_region usa\nserver_port").replace("20", "25");

    expect(changedIn(sourceLines(open(next), "main.txt", open(MAIN)))).toEqual([
      "4 server_region usa",
      "5 server_port 25100",
    ]);
  });

  it("include a secret that somebody changed, without showing it", () => {
    const next = MAIN.replace("password-1", "password-2");

    expect(changedIn(sourceLines(open(next), "main.txt", open(MAIN)))).toEqual([
      "2 #server_password ••••••••",
    ]);
  });

  it("don't include lines that only got another line ending, which nobody can see", () => {
    const next = MAIN.replaceAll("\n", "\r\n");

    expect(changedIn(sourceLines(open(next), "main.txt", open(MAIN)))).toEqual([]);
  });

  it("are all lines of a file that wasn't there", () => {
    const before = openDoc({ entry: "main.txt", files: [{ name: "main.txt", text: MAIN }] });

    expect(changedIn(sourceLines(open(MAIN), "shared/rules.txt", before))).toHaveLength(4);
  });

  it("are found when the main file has another name than before", () => {
    const { files } = filesOf(MAIN);
    const renamed = openDoc({ entry: "new.txt", files: [{ ...files[0]!, name: "new.txt" }] });

    expect(changedIn(sourceLines(renamed, "new.txt", open(MAIN)))).toEqual([]);
  });

  it("are found while somebody types, in a file of 3,000 lines", () => {
    const { files } = longSample();
    const { text } = files.files[0]!;
    const rotation = text.slice(text.indexOf("# Round 1:"));
    const objects = "objects_override prop 1 2 3\n!map_rotation end";
    const long = text + rotation.repeat(3).replaceAll("!map_rotation end", objects);
    const main = `server_password not-a-real-password-1\n${long}`;
    const base = open(main);
    const next = open(`# First\n${main}# Last\n`);
    sourceLines(next, "main.txt", base);
    const start = performance.now();
    const lines = sourceLines({ ...next }, "main.txt", base);
    const took = performance.now() - start;

    expect(lines.length).toBeGreaterThan(3000);
    expect(changedIn(lines)).toHaveLength(2);
    expect(took).toBeLessThan(300);
  });
});
