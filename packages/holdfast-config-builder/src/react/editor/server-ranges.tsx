import { valueOf } from "../../core/read";
import type { Config, PlayerRange } from "../../core/types";
import { hasClearRanges, labelOf, plural, rangesOf } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { cx, Stepper } from "../ui";
import { FieldRow } from "./FieldRow";
import { percent, placeOnScale } from "./list-preview";

const STARTS = ["low", "medium", "high"] as const;

/** The three numbers that split the player count into the ranges of the rounds. */
export function PlayerRanges() {
  return (
    <section>
      <h3>Player ranges</h3>
      <p className={cx("hint")}>
        Rounds can be saved for a busy or a quiet server. These three numbers split the player count
        into the ranges that rounds use.
      </p>
      <RangeLine />
      {STARTS.map((range) => (
        <RangeStart key={range} range={range} />
      ))}
    </section>
  );
}

function RangeStart({ range }: { range: (typeof STARTS)[number] }) {
  const { setRangeStart } = useActions();
  const field = `population_${range}_min_players` as const;
  const value = useEditor(({ config }) => config.server[field]);
  const usual = useEditor(({ config }) => rangesOf(config).find(({ id }) => id === range)!.from);
  return (
    <FieldRow field={field} value={value} onSetHere={() => setRangeStart(range, usual)}>
      {(players, describedBy) => (
        <Stepper
          label={labelOf(field)}
          value={players}
          min={1}
          max={250}
          step={5}
          unit="players"
          onChange={(next, isQuick) => setRangeStart(range, next, isQuick)}
          // Each number pushes the others out of its way, and half of one would push them too far.
          isWaiting
          describedBy={describedBy}
        />
      )}
    </FieldRow>
  );
}

/** The four ranges as parts of a line, with the number of rounds that run in each. */
function RangeLine() {
  const config = useEditor((state) => state.config);
  const { server } = config;
  const starts = STARTS.map((range) => valueOf(server[`population_${range}_min_players`]));
  // Nobody has documented where a range starts that the file doesn't set.
  if (starts.includes(undefined) || !hasClearRanges(config)) return null;
  return (
    <div className={cx("line")}>
      {rangesOf(config).map(({ id, from, to, label }) => {
        const width = percent(placeOnScale(to + 1, config) - placeOnScale(from, config));
        const { words, isEmpty } = sayRounds(config, id);
        return (
          <div key={id} className={cx(isEmpty && "none")} style={{ width }}>
            <b>{label}</b>
            <small>{words}</small>
          </div>
        );
      })}
    </div>
  );
}

function sayRounds({ rounds }: Config, range: PlayerRange): { words: string; isEmpty: boolean } {
  const answers = rounds.map(({ values }) => valueOf(values.population)?.[range]);
  const count = answers.filter(Boolean).length;
  const isSure = !answers.includes(undefined);
  if (count === 0) return { words: isSure ? "No rounds" : "Unknown", isEmpty: true };
  return { words: isSure ? plural(count, "round") : `${count} or more rounds`, isEmpty: false };
}
