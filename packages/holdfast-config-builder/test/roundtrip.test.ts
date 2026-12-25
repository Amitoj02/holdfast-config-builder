import { describe, expect, it } from "vitest";
import { changesBetween } from "../src/core/changes";
import { applyChange } from "../src/core/edit/change";
import { removeRule, setLimits, setRange, setRule, setServer } from "../src/core/edit/rules";
import { fileOf, type ConfigFiles } from "../src/core/files";
import { openDoc, readConfig, valueOf } from "../src/core/read";
import { sourceLines } from "../src/core/source";
import type { Doc, EditResult } from "../src/core/types";
import { CONFIGS, readBytes, readTestConfig } from "./support/configs";
import { roundtripFailures } from "./support/roundtrip";

describe("a config that nobody has changed", () => {
  it.each(CONFIGS)("keeps every byte, shows every rule and no secret: %s", (name) => {
    expect(roundtripFailures(readTestConfig(name), readBytes)).toEqual([]);
  });
});

/** The test files are only worth something as long as they still have what they were made for. */
describe("the test files", () => {
  const read = (name: string) => readConfig(openDoc(readTestConfig(name)));
  const bytesOf = (name: string) => Buffer.from(readBytes(name)).toString("latin1");

  it("have kept their line endings", () => {
    const endingsOf = (name: string) => new Set(bytesOf(name).match(/\r\n|\r|\n/g));
    expect(endingsOf("endings-unix.txt")).toEqual(new Set(["\n"]));
    expect(endingsOf("endings-windows.txt")).toEqual(new Set(["\r\n"]));
    expect(endingsOf("endings-old-mac.txt")).toEqual(new Set(["\r"]));
    expect(endingsOf("endings-mixed.txt")).toEqual(new Set(["\r\n", "\r", "\n"]));
    expect(bytesOf("ending-missing.txt")).toMatch(/[^\r\n]$/);
  });

  it("have kept their byte order marks and bytes that aren't UTF-8", () => {
    expect(bytesOf("byte-order-mark.txt").startsWith("\u00EF\u00BB\u00BF")).toBe(true);
    expect(bytesOf("byte-order-mark-round.txt")).toMatch(/^\u00EF\u00BB\u00BF!map_rotation start/);
    expect(readTestConfig("old-encoding.txt").files[0]!.encoding).toBe("latin-1");
  });

  it("have 30 rounds on 3,000 lines, no line at all, and only comments", () => {
    expect(read("long.txt").rounds).toHaveLength(30);
    expect(read("long.txt").lines.get("long.txt")).toHaveLength(3000);
    expect(readBytes("empty.txt")).toHaveLength(0);
    const kinds = read("only-comments.txt").serverLines.map(({ content }) => content.kind);
    expect(new Set(kinds)).toEqual(new Set(["comment", "blank"]));
  });

  it("have rounds that can't be told apart in every file that is called broken, and only there", () => {
    const broken = CONFIGS.filter((name) => read(name).broken);
    expect(broken).toEqual(CONFIGS.filter((name) => name.startsWith("broken-")));
    expect(broken).toHaveLength(6);
  });

  it("have a shared file that eight rounds read", () => {
    const { rounds } = read("imports.txt");
    const readers = rounds.filter(({ imports }) => imports.includes("shared/rules.txt"));
    expect(readers).toHaveLength(8);
  });
});

// ── Mistakes that the checks above and those of every control have found ──

const configOf = (main: string, shared: Readonly<Record<string, string>> = {}): ConfigFiles => ({
  entry: "friday.txt",
  files: [
    { name: "friday.txt", text: main },
    ...Object.entries(shared).map(([name, text]) => ({ name, text })),
  ],
});
const roundOf = (...lines: string[]) =>
  ["!map_rotation start", ...lines, "!map_rotation end", ""].join("\n");
const docOf = (result: EditResult): Doc => {
  if (result.kind !== "done") throw new Error(`The edit is ${result.kind}.`);
  return result.doc;
};
const textOf = (doc: Doc) => fileOf(doc.files, "friday.txt")!.text;

describe("a name in place of one that nobody knows", () => {
  it("isn't changed to small letters, because it would be another name", () => {
    const doc = openDoc(configOf(roundOf("map_name my_mod_map", "game_mode ArmyBattlefield")));
    const next = docOf(applyChange(doc, doc.rounds[0]!.id, { map: "SomeModMap" }));

    expect(textOf(next)).toContain("map_name SomeModMap\n");
  });

  it("is written as the game writes it, also in a list of limits", () => {
    const doc = openDoc(configOf(roundOf("map_name SpanishFarm", "spawn_override A my_class 4")));
    const { id, values } = readConfig(doc).rounds[0]!;
    const limits = valueOf(values.limits)!.map((limit) => ({ ...limit, class: "Surgeon" }));

    expect(textOf(docOf(setLimits(doc, id, limits, "change the class")))).toContain(
      "spawn_override A Surgeon 4\n",
    );
  });

  it("still follows the manner of a known name", () => {
    const doc = openDoc(configOf(roundOf("map_name spanishfarm", "game_mode armybattlefield")));
    const next = docOf(applyChange(doc, doc.rounds[0]!.id, { map: "Sharpton" }));

    expect(textOf(next)).toContain("map_name sharpton\n");
  });
});

describe("a rule that the mode doesn't use", () => {
  it("is still there after another mode that uses it, and back", () => {
    const text = roundOf(
      "map_name Caribbean",
      "game_mode NavalBattlefield",
      "faction_attacking British",
      "faction_defending French",
      "ships_preset 37",
      "wave_spawn_vehicle_time_seconds 30",
    );
    const doc = openDoc(configOf(text));
    const { id } = doc.rounds[0]!;
    const onLand = docOf(applyChange(doc, id, { map: "SpanishFarm", mode: "ArmyBattlefield" }));
    const back = docOf(applyChange(onLand, id, { map: "Caribbean", mode: "NavalBattlefield" }));

    expect(textOf(onLand)).toContain("wave_spawn_vehicle_time_seconds 30\n");
    expect(textOf(back)).toBe(text);
  });
});

describe("a text that isn't set", () => {
  it("isn't written as an empty line when somebody leaves it empty", () => {
    const doc = openDoc(configOf(`server_name Friday lineup\n${roundOf("map_name SpanishFarm")}`));

    expect(setServer(doc, "server_welcome_message", "")).toEqual({ kind: "same" });
  });
});

describe("why a setting is locked", () => {
  it("is a sentence, wherever the round stands in it", () => {
    const main = roundOf("import shared.txt", "map_name SpanishFarm", "friendly_fire false");
    const doc = openDoc(configOf(main, { "shared.txt": "friendly_fire true\n" }));

    expect(setRule(doc, doc.rounds[0]!.id, "friendly_fire", true)).toEqual({
      kind: "refused",
      why: "shared.txt sets it to true, and this round to false. Which one counts is not documented.",
    });
  });
});

describe("a player range in a shared file", () => {
  const shared = { "shared.txt": "population_low_playable true\n" };
  const labelOf = (...rounds: string[]) => {
    const doc = openDoc(configOf(rounds.join(""), shared));
    const result = setRange(doc, doc.rounds[0]!.id, "low", false, "everywhere");
    return result.kind === "done" ? result.label : result.kind;
  };
  const only = (...others: string[]) => roundOf("import shared.txt", ...others);
  const off = ["verylow", "medium", "high"].map((range) => `population_${range}_playable false`);

  it("doesn't say when the rounds run if they don't all run with the same players", () => {
    const on = off.map((line) => line.replace("false", "true"));

    expect(labelOf(only(...off), only(...on))).toBe("turn off the second player range in 2 rounds");
    expect(labelOf(only(...off), only(...off))).toBe("run 2 rounds at no player count");
  });
});

describe("the changed lines of a file with a byte order mark", () => {
  it("are only those that were changed when one comes before the first", () => {
    const doc = openDoc(configOf(`\uFEFF${roundOf("map_name SpanishFarm")}`));
    const next = docOf(setServer(doc, "server_name", "Friday lineup"));
    const lit = sourceLines(next, "friday.txt", doc).filter(({ isChanged }) => isChanged);

    expect(textOf(next).startsWith("\uFEFFserver_name")).toBe(true);
    expect(lit.map(({ text }) => text.trim())).not.toContain("!map_rotation start");
  });
});

describe("the summary of a round that got its own copy of a shared file", () => {
  // The round can only speak for itself. Whether anything else reads the file is told with the file.
  const left = "shared.txt: This config no longer reads it. The file itself stays where it is.";
  const told = (before: Doc, after: Doc) =>
    changesBetween(before, after).map(({ title, text }) => `${title}: ${text}`);

  it("names the rule that is gone, because the others sound as if all were kept", () => {
    const doc = openDoc(
      configOf(roundOf("map_name SpanishFarm", "import shared.txt"), {
        "shared.txt": "map_name_override Friday\nfriendly_fire true\nround_time_minutes 20\n",
      }),
    );
    const next = docOf(removeRule(doc, doc.rounds[0]!.id, "label", "here"));

    expect(told(doc, next)).toEqual([
      "Round 1, Spanish Farm: Name shown to players changed from “Friday” to not set, no longer reads shared.txt and 2 rules now set by the round itself.",
      left,
    ]);
  });

  it("says no more than that the file isn't read when nothing of it was kept", () => {
    const [main, shared] = [
      roundOf("map_name SpanishFarm", "import shared.txt"),
      "melee_weapons_only true\n",
    ];
    const doc = openDoc(configOf(main, { "shared.txt": shared }));
    const without = openDoc(configOf(roundOf("map_name SpanishFarm"), { "shared.txt": shared }));
    const next = { ...without, rounds: doc.rounds };

    expect(told(doc, next)).toEqual(["Round 1, Spanish Farm: No longer reads shared.txt.", left]);
  });
});
