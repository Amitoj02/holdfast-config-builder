import { readConfig } from "../../../src/core/read";
import type { Config, Doc, Round } from "../../../src/core/types";
import type { Attempt } from "./attempt";
import { newRoundAttempts, roundAttempts } from "./rounds";
import { ruleAttempts } from "./rules";
import { serverAttempts } from "./server";

export type { Attempt, Done, How } from "./attempt";

/** Every control of every round, with other values, and everything that can be done with the rounds. */
export function* attemptsFor(doc: Doc): Generator<Attempt> {
  const config = readConfig(doc);
  yield* attemptsForServer(config);
  for (const round of config.rounds) yield* attemptsForRound(config, round);
}

/** Everything that isn't about one round. */
export function* attemptsForServer(config: Config): Generator<Attempt> {
  yield* serverAttempts(config);
  yield* newRoundAttempts(config);
}

export function* attemptsForRound(config: Config, round: Round): Generator<Attempt> {
  yield* ruleAttempts(config, round);
  yield* roundAttempts(config, round);
}
