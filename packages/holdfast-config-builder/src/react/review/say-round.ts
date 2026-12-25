import { valueOf } from "../../core/read";
import type { Config, KeptLines, Round, Value } from "../../core/types";
import { capital, keptLinesOf, list, nameOf, say, sayPlayers, sideDoes } from "../../core/words";
import { wordsFor } from "../editor/list-words";

/** Nobody can say what unknown lines do, or those that belong into another part of the file. */
const isNoticed = ({ kind, isUnknown, isMisplaced }: KeptLines) =>
  kind === "rule" && !isUnknown && !isMisplaced;

/** What players get in a round, as far as the files tell. */
export function sayRound(round: Round, config: Config): { title: string; text: string } {
  const { values } = round;
  const map = told(values.map_name, "map", (id) => nameOf("map", id));
  const time = told(values.round_time_minutes, "round time", (minutes) =>
    say("round_time_minutes", minutes, config),
  );
  const mode = told(values.game_mode, "mode", (id) => nameOf("mode", id));
  const sides = [
    told(values.faction_attacking, "attackers", (side) => sideDoes(side, "attack")),
    told(values.faction_defending, "defenders", (side) => sideDoes(side, "defend")),
  ];
  const friendlyFire = told(
    values.friendly_fire,
    "friendly fire",
    (isOn) => `friendly fire ${isOn ? "on" : "off"}`,
  );
  const more = keptLinesOf(round, config)
    .filter(isNoticed)
    .map(({ label }) => label);

  const sentences = [
    mode,
    sides.join(", "),
    friendlyFire,
    whenItRuns(round, config),
    more.length > 0 && `also ${list(more)}`,
  ];
  return {
    title: `${round.number}. ${capital(map)}, ${time}`,
    text: sentences.flatMap((words) => (words ? [`${capital(words)}.`] : [])).join(" "),
  };
}

/** A value in words, or that nobody knows it. Nothing here may sound as if the file had said it. */
function told<T>(value: Value<T>, name: string, sayIt: (value: T) => string): string {
  return value.state === "set" ? sayIt(value.value) : wordsFor(value, name);
}

/** Nothing for a round that always runs. */
function whenItRuns({ values }: Round, config: Config): string {
  return told(values.population, "player ranges", (ranges) => {
    const players = sayPlayers(ranges, config);
    if (players === "unknown") return "player ranges unknown";
    if (players === "never") return "never runs";
    return players === "any number of players" ? "" : `runs with ${players}`;
  });
}

const WHY_UNKNOWN = {
  unset: "your files don't say",
  unknown: "a shared file is missing",
  unclear: "your files aren't clear about it",
};

/** How the server picks the next round. */
export function sayOrder({ server }: Config): string {
  const { map_voting_enabled: vote, map_rotation_start_randomise: shuffle } = server;
  if (valueOf(vote)) return "Players vote for each next round, so the order is open.";
  // The shuffle only counts without a vote.
  const decisive = vote.state === "set" ? shuffle : vote;
  if (decisive.state === "set") {
    return decisive.value
      ? "The order is shuffled when the server starts."
      : "Rounds run in this order, then start again.";
  }
  const { state } = decisive;
  const questions = [
    ...(vote.state === state ? ["whether players vote for the next round"] : []),
    ...(shuffle.state === state ? ["whether the order is shuffled"] : []),
  ];
  const way = state === "unset" ? `You can set ${questions.length > 1 ? "both" : "it"}` : "Look";
  return `Nobody can tell ${questions.join(" or ")}, because ${WHY_UNKNOWN[state]}. ${way} in Server settings under “What comes next”.`;
}
