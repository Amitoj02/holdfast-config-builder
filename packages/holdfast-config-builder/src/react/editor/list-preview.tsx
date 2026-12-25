import { useState, type CSSProperties } from "react";

import { valueOf } from "../../core/read";
import type { Config, Round } from "../../core/types";
import { hasClearRanges, plural, rangesOf, runsWith, sayPlayers } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { mapNameOf } from "../state/select";
import { Button, cx, isUndo } from "../ui";

/** Two sizes that are quick to try: a quiet evening and a full event. */
const TRIES = [25, 80];

/** Where a number of players is on the scale, from 0 to 1. The scale is the same in every row. */
export function placeOnScale(players: number, config: Config): number {
  return Math.min(1, players / endOfScale(config));
}

function endOfScale(config: Config): number {
  const high = rangesOf(config).at(-1)!.from;
  return Math.max(150, Math.ceil((high * 1.5) / 10) * 10);
}

export const percent = (part: number) => `${part * 100}%`;

/** Tries out a number of players: which rounds would run then. It never changes the config. */
export function PlayerPreview() {
  const { setPlayers, setRange } = useActions();
  const config = useEditor((state) => state.config);
  const players = useEditor((state) => state.players);
  /** What is in the text box while somebody types there, which can be nothing at all. */
  const [typed, setTyped] = useState<string | null>(null);

  const ranges = rangesOf(config);
  // A number that nobody can be sure about gets no mark on the scale.
  const isClear = hasClearRanges(config);
  const now = ranges.find(({ from, to }) => players >= from && players <= to);
  const end = endOfScale(config);
  const at = (count: number) => percent(placeOnScale(count, config));

  const [first] = config.rounds;
  const isNoneRunning = config.rounds.every((round) => runsWith(round, players, config) === "no");
  const answer = whatRuns(config, players);
  const attempt = (count: number) => {
    setTyped(null);
    setPlayers(count);
  };

  return (
    <div
      className={cx("what")}
      role="group"
      aria-label="Try a player count"
      style={{ "--hcb-n": placeOnScale(players, config) } as CSSProperties}
    >
      <div className={cx("what-q")}>
        <span className={cx("what-l")}>
          What if we have{" "}
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label="Number of players to try"
            value={typed ?? players}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "").slice(0, 3);
              setTyped(digits);
              if (digits !== "") setPlayers(Number(digits));
            }}
            onBlur={() => setTyped(null)}
            onKeyDown={(event) => {
              if (typed !== "" || !isUndo(event)) return;
              event.preventDefault();
              setTyped(null);
            }}
          />{" "}
          players?
        </span>
        <span className={cx("tries")}>
          {TRIES.map((count) => (
            <button
              key={count}
              type="button"
              className={cx("try", players === count && "on")}
              aria-pressed={players === count}
              aria-label={`Try ${count} players`}
              onClick={() => attempt(count)}
            >
              {count}
            </button>
          ))}
        </span>
      </div>
      <div className={cx("what-a")}>
        <p role="status">
          <b>{answer}</b> {orderOf(config)}
        </p>{" "}
        <p>A preview only. It never changes your config.</p>
        {first && isNoneRunning && isClear && now && (
          <Button isSmall onClick={() => setRange(first.id, now.id, true)}>
            {`Let round 1 run with ${sayPlayers({ ...NEVER, [now.id]: true }, config)}`}
          </Button>
        )}
      </div>
      <div className={cx("scale")}>
        <div className={cx("what-t")}>
          <div className={cx("track")}>
            {isClear ? (
              ranges.map(({ id, from, to }) => (
                <i
                  key={id}
                  className={cx(id === now?.id && "on")}
                  style={{
                    left: at(from),
                    width: `calc(${at(to === Infinity ? end : to + 1)} - ${at(from)})`,
                  }}
                />
              ))
            ) : (
              <i style={{ left: 0, width: "100%" }} />
            )}
          </div>
          <input
            type="range"
            min={0}
            max={end}
            value={Math.min(players, end)}
            aria-label="Number of players to try"
            aria-valuetext={`${plural(players, "player")}. ${answer}`}
            onChange={(event) => attempt(Number(event.target.value))}
          />
          <span className={cx("knob")} aria-hidden="true">
            {players}
          </span>
          <div className={cx("ticks")} aria-hidden="true">
            {isClear &&
              withRoom(
                ranges.map(({ from }) => from),
                end,
              ).map((from) => (
                <span key={from} style={{ left: at(from) }}>
                  {from}
                </span>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The numbers under the scale, without those that would stand on top of the one before. */
function withRoom(starts: readonly number[], end: number): readonly number[] {
  let last = 0;
  return starts.filter((start) => {
    if (start - last < end * 0.08) return false;
    last = start;
    return true;
  });
}

const NEVER = { verylow: false, low: false, medium: false, high: false };

/** Which rounds would run, and for which ones the file doesn't tell. */
function whatRuns(config: Config, players: number): string {
  const { rounds } = config;
  const those = (answer: "yes" | "no" | "unknown") =>
    rounds.filter((round) => runsWith(round, players, config) === answer);
  const [running, skipped, unsure] = [those("yes"), those("no"), those("unknown")];
  const isVote = valueOf(config.server.map_voting_enabled) === true;
  const who = plural(players, "player");

  if (rounds.length === 0) return "Add a map to see what would run.";
  if (unsure.length === rounds.length) {
    const what = rounds.length === 1 ? "whether the round" : "which rounds";
    return `Nobody can tell from this file ${what} would run with ${who}.`;
  }
  if (running.length === 0 && unsure.length === 0) return `Nothing is set to run with ${who}.`;
  if (running.length === rounds.length) {
    if (rounds.length === 1) {
      return isVote ? "The round can come up in the vote." : "The round can run.";
    }
    if (isVote) return `Any of the ${rounds.length} rounds can come up in the vote.`;
    return rounds.length === 2 ? "Both rounds can run." : `All ${rounds.length} rounds can run.`;
  }

  const can = isVote ? "come up in the vote" : "run";
  const answers = [`${running.length} of ${rounds.length} rounds can ${can}.`];
  if (skipped.length === 1) answers.push(`${mapNameOf(skipped[0]!)} is skipped.`);
  else if (skipped.length > 0) {
    answers.push(unsure.length > 0 ? `${skipped.length} are skipped.` : "The others are skipped.");
  }
  if (unsure.length > 0) answers.push(`Nobody can tell about ${nameThem(unsure)}.`);
  return answers.join(" ");
}

const nameThem = (rounds: readonly Round[]) =>
  rounds.length === 1 ? mapNameOf(rounds[0]!) : `${rounds.length} others`;

function orderOf({ server }: Config): string {
  if (valueOf(server.map_voting_enabled)) return "Players choose, so the order is open.";
  if (valueOf(server.map_rotation_start_randomise)) {
    return "The order is shuffled when the server starts.";
  }
  return "";
}
