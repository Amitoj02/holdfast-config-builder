import { describe, expect, it } from "vitest";
import { openDoc, readConfig, valueOf } from "../src/core/read";
import { attemptsForRound, attemptsForServer } from "./support/attempts";
import { readTestConfig } from "./support/configs";
import { prove } from "./support/prove";

/** Enough for a slow computer that does other things at the same time. */
const TIMEOUT = 120_000;

/** One round of each mode in it, with the first and the last round among them. */
const ROUNDS = [1, 8, 15, 22, 29, 30];

describe("every control of a config with 30 rounds and 3,000 lines", () => {
  const doc = openDoc(readTestConfig("long.txt"));
  const config = readConfig(doc);

  it.each(ROUNDS)("round %i", { timeout: TIMEOUT }, (number) => {
    const { tried, failures } = prove(doc, {
      attempts: attemptsForRound(config, config.rounds[number - 1]!),
      wordsEvery: 7,
    });
    expect(failures.slice(0, 10)).toEqual([]);
    expect(tried.get("move")?.alone).toBe(29);
  });

  it("the whole server", { timeout: TIMEOUT }, () => {
    const { failures } = prove(doc, { attempts: attemptsForServer(config) });
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it("tries each mode that the config has", () => {
    const modes = config.rounds.map(({ values }) => valueOf(values.game_mode));
    expect(new Set(ROUNDS.map((number) => modes[number - 1]))).toEqual(new Set(modes));
  });
});
