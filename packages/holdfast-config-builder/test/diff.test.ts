import { describe, expect, it } from "vitest";
import { matchLines } from "../src/core/diff";
import { numbers } from "./support/numbers";

/** The longest common part, worked out the slow way. */
function longestMatch(before: readonly string[], after: readonly string[]): number {
  let above = after.map(() => 0);
  for (const line of before) {
    const row: number[] = [];
    for (const [at, other] of after.entries()) {
      const both = (above[at - 1] ?? 0) + 1;
      row.push(line === other ? both : Math.max(above[at] ?? 0, row[at - 1] ?? 0));
    }
    above = row;
  }
  return above.at(-1) ?? 0;
}

describe("the lines of two texts", () => {
  it("are found again behind a new line, so that only the new one counts as changed", () => {
    expect(matchLines(["a", "b", "c"], ["a", "new", "b", "c"])).toEqual([0, null, 1, 2]);
    expect(matchLines(["a", "b", "c"], ["a", "c"])).toEqual([0, 2]);
    expect(matchLines(["a", "b", "c"], ["a", "x", "c"])).toEqual([0, null, 2]);
  });

  it("are found again behind a copy of the lines before them", () => {
    const round = ["start", "map", "end", ""];

    expect(matchLines([...round, "z"], [...round, ...round, "z"])).toEqual([
      0,
      1,
      2,
      3,
      null,
      null,
      null,
      null,
      4,
    ]);
  });

  it("can be missing on one side", () => {
    expect(matchLines([], ["a"])).toEqual([null]);
    expect(matchLines(["a"], [])).toEqual([]);
    expect(matchLines([], [])).toEqual([]);
  });

  it("are matched in order and as often as possible", () => {
    const random = numbers(7);
    for (let run = 0; run < 2000; run++) {
      const lines = () => Array.from({ length: random(16) }, () => String(random(1 + (run % 7))));
      const [before, after] = [lines(), lines()];
      const matches = matchLines(before, after);
      const found = matches.filter((match) => match !== null);

      expect(matches).toHaveLength(after.length);
      for (const [at, match] of matches.entries()) {
        if (match !== null) expect(before[match]).toBe(after[at]);
      }
      expect(found).toEqual([...new Set(found)].sort((a, b) => a - b));
      expect(found).toHaveLength(longestMatch(before, after));
    }
  });

  it("don't hold up the screen when 3,000 of them stand in another order", () => {
    const before = Array.from({ length: 3000 }, (_, at) => `objects_override ${at}`);
    const start = performance.now();
    matchLines(before, before.toReversed());

    expect(performance.now() - start).toBeLessThan(500);
  });
});
