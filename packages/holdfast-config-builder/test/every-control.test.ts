import { describe, expect, it } from "vitest";
import { COPYABLE_RULES } from "../src/core/edit/rounds";
import { ROUND_FIELDS, SERVER_FIELDS } from "../src/core/fields";
import { openDoc } from "../src/core/read";
import { CONFIGS, readTestConfig } from "./support/configs";
import { prove, type Way } from "./support/prove";

/** The long one is in `every-control-long.test.ts`. */
const NAMES = CONFIGS.filter((name) => name !== "long.txt");

/** How often each control was used, by how it went. */
const used = new Map<string, Record<Way, number>>();

describe("every control changes only its own lines, is told as it is, and can go back", () => {
  it.each(NAMES)("%s", { timeout: 120_000 }, (name) => {
    const { tried, failures } = prove(openDoc(readTestConfig(name)));
    for (const [control, ways] of tried) {
      const all = used.get(control) ?? { alone: 0, here: 0, everywhere: 0, same: 0, refused: 0 };
      for (const way of Object.keys(ways) as Way[]) all[way] += ways[way];
      used.set(control, all);
    }
    expect(failures.slice(0, 10)).toEqual([]);
  });

  // Without this, a mistake in the table could leave a control out and everything would still pass.
  it("were all used, also with both answers about a shared file", () => {
    const isUsed = (control: string, ways: readonly Way[]) =>
      ways.every((way) => (used.get(control)?.[way] ?? 0) > 0);
    const missing = (controls: readonly string[], ...ways: Way[]) =>
      controls.filter((control) => !isUsed(control, ways));
    const settings = [...SERVER_FIELDS, ...ROUND_FIELDS]
      .flatMap((field) => field.settings)
      // Edits of the ships are counted under the lines of the ships.
      .filter((setting) => setting !== "ships_preset");
    const starts = ["low", "medium", "high"].map((range) => `range start: ${range}`);
    const lists = ["swap sides", "another map", "another mode", "remove rule: limits"];
    const rules = ["sappers", "melee", "label"];
    const removed = rules.map((rule) => `remove rule: ${rule}`);

    const shared = [...settings, ...starts, ...lists, ...removed];
    expect(missing(shared, "alone", "here", "everywhere")).toEqual([]);
    const alone = [
      "move",
      "duplicate",
      "remove",
      "add rounds",
      ...COPYABLE_RULES.map(({ id }) => `copy: ${id}`),
      ...rules.map((rule) => `add rule: ${rule}`),
      ...ROUND_FIELDS.map(({ id }) => `set here: ${id}`).filter(
        (control) => !/map_name$|game_mode$|limits$/.test(control),
      ),
    ];
    expect(missing(alone, "alone")).toEqual([]);
  });
});
