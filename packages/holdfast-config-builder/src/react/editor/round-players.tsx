import { useId } from "react";

import { sharedFileOf } from "../../core/read";
import type { Config, PlayerRange, PlayerRanges, Round } from "../../core/types";
import { hasClearRanges, list, rangesOf, sayPlayers } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { Box, cx } from "../ui";
import { FieldRow } from "./FieldRow";

/** The player counts that a round is for. */
export function PlayersRow({ round }: { round: Round }) {
  const { goTo, setHere } = useActions();
  const config = useEditor((state) => state.config);
  const { population: value } = round.values;
  return (
    <FieldRow
      field="population"
      label="When it runs"
      value={value}
      note={(ranges) => sayWhen(ranges, config, missingIn(round, config))}
      isWide
      onSetHere={() => setHere(round.id, "population")}
      more={value.state === "set" && <Ranges round={round} ranges={value.value} />}
    >
      {() => (
        <button
          type="button"
          className={cx("lnk")}
          onClick={() => goTo({ target: "population_low_min_players" })}
        >
          Change the ranges for the whole server
        </button>
      )}
    </FieldRow>
  );
}

const RANGES: readonly PlayerRange[] = ["verylow", "low", "medium", "high"];

function Ranges({ round, ranges }: { round: Round; ranges: PlayerRanges }) {
  const { setRange } = useActions();
  const config = useEditor((state) => state.config);
  const isMissing = missingIn(round, config).length > 0;
  const usual = hasClearRanges(config) && sayUsualNumbers(config);
  const usualId = useId();
  return (
    <>
      <div
        className={cx("segs")}
        role="group"
        aria-label="Player ranges in which this round runs"
        aria-describedby={usual ? usualId : undefined}
      >
        {rangesOf(config).map(({ id, label }) => {
          const isOn = ranges[id];
          const gap = isOn !== undefined ? "" : isMissing ? ", unknown" : ", not set";
          return (
            <button
              key={id}
              type="button"
              className={cx("seg", isOn && "on")}
              aria-pressed={isOn ?? "mixed"}
              disabled={isOn === undefined && isMissing}
              onClick={() => setRange(round.id, id, isOn !== true)}
            >
              <Box isOn={isOn === true} />
              <span>
                <b>{label}</b>
                <small>players{gap}</small>
              </span>
            </button>
          );
        })}
      </div>
      {usual && (
        <p className={cx("hint")} id={usualId}>
          {usual}
        </p>
      )}
    </>
  );
}

/** Whose numbers the boxes show, where the config doesn't say it. */
function sayUsualNumbers(config: Config): string | null {
  const usual = rangesOf(config).flatMap(({ id, from }) =>
    id !== "verylow" && config.server[`population_${id}_min_players`].state === "unset"
      ? [String(from)]
      : [],
  );
  if (usual.length === 0) return null;
  return usual.length === 1
    ? `${usual[0]} is the usual number. This config doesn't set it.`
    : `${list(usual)} are the usual numbers. This config doesn't set them.`;
}

function sayWhen(ranges: PlayerRanges, config: Config, missing: readonly string[]): string {
  if (RANGES.some((range) => ranges[range] === undefined)) {
    return missing.length > 0
      ? `Not all of the ranges are in this file. The others may be set in ${missing.join(" or ")}.`
      : "This file does not set all four ranges, so nobody can tell when the round runs.";
  }
  const players = sayPlayers(ranges, config);
  if (players === "never") return "Never. Turn on at least one player range.";
  if (players === "unknown") return "Where the ranges start is not clear in the server settings.";
  const isAlways = RANGES.every((range) => ranges[range]);
  return `Runs with ${players}.${isAlways ? "" : " Otherwise the server skips it."}`;
}

/** The shared files of a round that aren't there. */
export function missingIn({ imports }: Round, { doc }: Config): readonly string[] {
  const missing = imports.filter((path) => sharedFileOf(doc.files, path) === undefined);
  return [...new Set(missing)];
}
