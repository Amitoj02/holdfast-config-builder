import { useEffect, useMemo, useRef } from "react";

import { valueOf } from "../../core/read";
import type { Problem, Round } from "../../core/types";
import { plural, runsWith } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { Badge, Button, cx, Icon, Slide } from "../ui";
import { inert } from "./inert";
import { placeDuring, useDrag } from "./list-drag";
import { placeOnScale, PlayerPreview } from "./list-preview";
import { RoundRow } from "./list-row";
import { reveal } from "./list-rows";

/** With more rounds than this, the rows get smaller. */
const MOST_LARGE_ROWS = 8;

/** `isCovered`: the page of a round is on top of it. It stays there, so that it keeps its place. */
export function RotationList({ isCovered }: { isCovered: boolean }) {
  const { openDialog, openServer } = useActions();
  const { config, view, problems } = useEditor();
  const { rounds } = config;
  const isServer = view === "server";
  const isServerBad = problems.some(
    ({ level, round, field }) => level === "block" && round === undefined && field !== undefined,
  );
  return (
    <nav className={cx("rot")} aria-label="Rotation and server settings" {...inert(isCovered)}>
      <button
        type="button"
        className={cx("srv", isServer && "on")}
        aria-current={isServer ? "true" : undefined}
        onClick={openServer}
      >
        <Icon name="server" size={20} />
        <span>
          <b>Server settings</b>
          <small>For the whole server</small>
        </span>
        {isServerBad && (
          <Badge icon="stop" isBad>
            Fix
          </Badge>
        )}
        <Icon name="right" size={16} />
      </button>
      <div className={cx("scroll")}>
        <div className={cx("top")}>
          <div className={cx("rot-h")}>
            <h2>Map rotation</h2>
            <span>
              {rounds.length > 0
                ? `${plural(rounds.length, "round")}, ${lengthOf(rounds)}`
                : "Empty"}
            </span>
          </div>
          <PlayerPreview />
        </div>
        <Rounds />
        <div className={cx("addw")}>
          <Button
            icon="plus"
            className={cx("addm")}
            onClick={() => openDialog({ type: "add-maps" })}
          >
            Add map
          </Button>
        </div>
      </div>
    </nav>
  );
}

function Rounds() {
  const { config, base, selected, view, size, players, problems, flash } = useEditor();
  const { drag, start } = useDrag();
  const list = useRef<HTMLOListElement>(null);
  const { rounds } = config;
  const isNarrow = size === "narrow";
  const isDense = rounds.length > MOST_LARGE_ROWS;
  const problemOf = useMemo(() => firstProblems(problems), [problems]);

  // Going back to the list on a phone must not move it, so its size doesn't count there.
  const number = rounds.findIndex(({ id }) => id === selected) + 1;
  const shape = isNarrow ? "" : size;
  // The first of several new rounds is selected. The others come into sight with it.
  const together = flash?.rounds[0] === selected ? flash.rounds.length : 1;
  const before = useRef(rounds.length);
  useEffect(() => {
    const rows = list.current!.querySelectorAll<HTMLElement>(":scope > li");
    const row = rows[number - 1];
    const isMore = rounds.length > before.current;
    before.current = rounds.length;
    if (row) reveal(row, isMore ? rows[number - 2 + together] : row);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- each of these can hide the row
  }, [selected, number, together, rounds.length, view, shape]);

  return (
    <Slide within={list} of={base} order={rounds.map(({ id }) => id).join(" ")}>
      <ol
        className={cx("rows", isDense && "dense", drag && "moving")}
        ref={list}
        // The space beside the scale, and the width of the line itself.
        style={{
          backgroundPositionX: `calc(14px + (100% - 27px) * ${placeOnScale(players, config)})`,
        }}
      >
        {rounds.map((round, index) => (
          <RoundRow
            key={round.id}
            round={round}
            config={config}
            number={placeDuring(drag, index) + 1}
            isSelected={view === "round" && round.id === selected}
            isDragged={drag?.from === index}
            skippedWith={runsWith(round, players, config) === "no" ? players : null}
            problem={problemOf.get(round.id)}
            flash={flash?.rounds.includes(round.id) ? flash.id : undefined}
            isDense={isDense}
            isNarrow={isNarrow}
            onGrab={start}
          />
        ))}
      </ol>
    </Slide>
  );
}

/** For every round the first thing that has to be fixed. */
function firstProblems(problems: readonly Problem[]): ReadonlyMap<string, Problem> {
  const first = new Map<string, Problem>();
  for (const problem of problems) {
    const { level, round } = problem;
    if (level === "block" && round !== undefined && !first.has(round)) first.set(round, problem);
  }
  return first;
}

/** How long all rounds take together: `1 h 20 min`. */
function lengthOf(rounds: readonly Round[]): string {
  const times = rounds.map(({ values }) => valueOf(values.round_time_minutes));
  if (times.includes(-1)) return "open-ended";
  let total = 0;
  for (const minutes of times) {
    if (minutes === undefined) return "length unknown";
    total += minutes;
  }
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
