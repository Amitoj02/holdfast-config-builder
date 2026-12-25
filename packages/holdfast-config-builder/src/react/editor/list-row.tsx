import { memo, useRef, type KeyboardEvent, type PointerEvent } from "react";

import { mapOf } from "../../core/data/game";
import { valueOf } from "../../core/read";
import type { Config, Problem, Round, Value } from "../../core/types";
import { sideDoes, spansOf } from "../../core/words";
import { useActions, useEditor, useRoundImage } from "../state/context";
import { Button, cx, Flag, Icon, IconButton, MapPicture, Menu } from "../ui";
import { percent, placeOnScale } from "./list-preview";
import { focusRow, moveWithFocus, removeWithFocus, reveal } from "./list-rows";
import { inRow, labelOf, mapOfRound, modeOf, playersOf, timeOf, whySkipped } from "./list-words";
import { useRoundMenu } from "./round-menu";

interface RoundRowProps {
  round: Round;
  config: Config;
  /** The number to show, which is another one while a round is dragged. */
  number: number;
  isSelected: boolean;
  isDragged: boolean;
  /** The number of players that it doesn't run with, or null. */
  skippedWith: number | null;
  /** What has to be fixed in this round first. */
  problem: Problem | undefined;
  /** Another number lights it up again. */
  flash: number | undefined;
  /** The list is long, so every row has less room. */
  isDense: boolean;
  isNarrow: boolean;
  onGrab: (event: PointerEvent<HTMLElement>, round: string) => void;
}

/**
 * One round in the list. A long list has many, so a row is only drawn again when something in it is
 * different: moving the player count changes nothing in most of them.
 */
export const RoundRow = memo(function RoundRow(props: RoundRowProps) {
  const { round, config, number, isSelected, skippedWith, problem, flash, isDense } = props;
  const { duplicateRound, goTo, moveRound, openDialog, removeRound, select } = useActions();
  const imageOf = useRoundImage();

  const row = useRef<HTMLLIElement>(null);
  const { id, values } = round;
  const count = config.rounds.length;
  const map = valueOf(values.map_name);
  const name = mapOfRound(round);
  const isSkipped = skippedWith !== null;
  const players = playersOf(round, config);
  const [long, short] = whySkipped(players, skippedWith ?? 0, isDense);

  const showPlayers = () => goTo({ target: "population", round: id });
  const move = (by: 1 | -1) => moveWithFocus(row.current!, () => moveRound(id, round.number + by));
  const menu = useRoundMenu(round, move);

  const pressKey = (event: KeyboardEvent<HTMLElement>) => {
    const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : null;
    if (by !== null && event.altKey) {
      move(by);
    } else if (by !== null) {
      const next = config.rounds[round.number - 1 + by];
      const place =
        by === 1 ? row.current!.nextElementSibling : row.current!.previousElementSibling;
      if (next && place instanceof HTMLElement) {
        focusRow(place);
        reveal(place);
        if (!props.isNarrow) select(next.id, true);
      }
    } else if (event.key === "Delete") {
      // The focus goes on to the next round, which a held key would remove as well.
      if (!event.repeat) removeWithFocus(row.current!, () => removeRound(id));
    } else {
      return;
    }
    event.preventDefault();
  };

  return (
    <li
      ref={row}
      className={cx(
        "row",
        isSelected && "on",
        isSkipped && "skip",
        problem && "bad",
        isDense && "dense",
        props.isDragged && "drag",
      )}
      data-flip={id}
      data-flip-in=""
    >
      {flash !== undefined && <i className={cx("glow")} key={flash} />}
      <button
        type="button"
        className={cx("hit")}
        aria-current={isSelected ? "true" : undefined}
        aria-label={labelOf(round, config, skippedWith, problem)}
        // A name from somebody's own map can be longer than the row.
        data-tip={map !== undefined && !mapOf(map) ? name : undefined}
        onClick={() => select(id)}
        onKeyDown={pressKey}
      />
      <button
        type="button"
        className={cx("grip")}
        tabIndex={-1}
        aria-hidden="true"
        title="Drag to reorder"
        onPointerDown={(event) => props.onGrab(event, id)}
      >
        <Icon name="grip" />
      </button>
      <span className={cx("n")}>{number}</span>
      <MapPicture className={cx("th")} image={imageOf(round)} />
      <span className={cx("who")}>
        <b>{name}</b>
        <span className={cx("md")}>{modeOf(round)}</span>
      </span>
      {!isDense && !isSkipped && <Attackers side={values.faction_attacking} />}
      <span className={cx("when")}>
        <span>{timeOf(round)}</span>
        {isDense && (
          <span className={cx("vs")}>
            {/* A gray flag when nobody can tell, which also keeps the place of the others. */}
            <Flag side={valueOf(values.faction_attacking) ?? ""} size={14} />
          </span>
        )}
        {problem?.field !== undefined && (
          <button
            type="button"
            className={cx("tag", "bad")}
            title="Go to the setting that needs fixing"
            aria-label={`Fix a problem in round ${round.number}`}
            onClick={() => goTo({ target: problem.field!, round: id })}
          >
            <Icon name="stop" size={14} />
            <span>Fix</span>
          </button>
        )}
      </span>
      {isSkipped ? (
        <button
          type="button"
          className={cx("tag", "skip")}
          title="Go to the rule that skips it"
          onClick={showPlayers}
        >
          <Icon name="skip" size={14} />
          {long === short ? (
            <span>{long}</span>
          ) : (
            <>
              <span className={cx("lg")}>{long}</span>
              <span className={cx("sm")}>{short}</span>
            </>
          )}
        </button>
      ) : (
        players !== "" && (
          <button
            type="button"
            className={cx("tag")}
            title="Go to the rule that sets this"
            onClick={showPlayers}
          >
            <Icon name="people" size={14} />
            <span>{inRow(players, isDense)}</span>
          </button>
        )
      )}
      <PlayerScale round={round} config={config} />
      {props.isNarrow ? (
        <Menu
          label={`Actions for round ${round.number}, ${name}`}
          className={cx("rowm")}
          items={[{ icon: "copy", name: "Duplicate", onPick: () => duplicateRound(id) }, ...menu]}
        />
      ) : (
        isSelected && (
          <span className={cx("acts")}>
            <Button icon="copy" isSmall tip="Duplicate" onClick={() => duplicateRound(id)}>
              Duplicate
            </Button>
            <IconButton
              icon="up"
              isSmall
              label="Move up (Alt + Up)"
              disabled={round.number === 1}
              onClick={() => move(-1)}
            />
            <IconButton
              icon="dn"
              isSmall
              label="Move down (Alt + Down)"
              disabled={round.number === count}
              onClick={() => move(1)}
            />
            <span className={cx("gap")} />
            <IconButton
              icon="rules"
              isSmall
              label="Copy rules to other rounds"
              disabled={count < 2}
              onClick={() => openDialog({ type: "copy-rules", round: id })}
            />
            <IconButton icon="trash" isSmall label="Remove round" onClick={() => removeRound(id)} />
          </span>
        )
      )}
    </li>
  );
});

/** Who attacks. Nothing when the file doesn't say it, because then there is nothing to know. */
function Attackers({ side }: { side: Value<string> }) {
  const attacking = valueOf(side);
  if (attacking !== undefined) {
    return (
      <span className={cx("vs")}>
        <Flag side={attacking} size={14} />
        <span>{sideDoes(attacking, "attack")}</span>
      </span>
    );
  }
  return side.state === "unset" ? null : (
    <span className={cx("vs")}>
      <span>Side unknown</span>
    </span>
  );
}

/** The ranges that it runs with, on the same scale as the player count above the list. */
function PlayerScale({ round, config }: { round: Round; config: Config }) {
  const spans = spansOf(valueOf(round.values.population) ?? {}, config) ?? [];
  return (
    <span className={cx("span")} aria-hidden="true">
      {spans.map(({ from, to }) => {
        const start = placeOnScale(from, config);
        const end = placeOnScale(to + 1, config);
        return <i key={from} style={{ left: percent(start), width: percent(end - start) }} />;
      })}
      <PlayerMark />
    </span>
  );
}

/** It follows the player count by itself, so that the row doesn't have to be drawn again. */
function PlayerMark() {
  const place = useEditor(({ players, config }) => placeOnScale(players, config));
  return <u style={{ left: percent(place) }} />;
}
