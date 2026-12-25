import { useState } from "react";

import { modeOf } from "../../core/data/game";
import { whyLocked } from "../../core/edit/locked";
import { planChange, type ChangePlan } from "../../core/edit/rounds";
import { valueOf } from "../../core/read";
import type { Round } from "../../core/types";
import { list } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { Button, cx, Icon, Select } from "../ui";
import { erasOf, isIn, modeOptions, modesOf } from "./map-offer";
import { MapBrowser } from "./MapBrowser";

interface Goal {
  readonly map: string;
  /** Only when somebody chose one. Otherwise the round keeps its mode if it can. */
  readonly mode?: string;
}

/** Picks another map for a round, and says first what else that changes. */
export function ChangeMap({ round }: { round: Round }) {
  const { changeMap } = useActions();
  const doc = useEditor((state) => state.doc);
  const config = useEditor((state) => state.config);
  const [to, setTo] = useState<Goal | null>(null);

  const eras = erasOf(config, round);
  const { map_name, game_mode } = round.values;
  const whyNot = whyLocked(config, "map_name", map_name);
  const isModeLocked = whyLocked(config, "game_mode", game_mode) !== null;
  const mode = valueOf(game_mode);
  const known = modeOf(mode ?? "");
  const plan = to && whyNot === null ? planChange(doc, round.id, to) : null;
  const options = to ? modeOptions(modesOf(to.map, eras), plan?.mode) : [];

  return (
    <MapBrowser
      title={`Change the map for round ${round.number}`}
      eras={eras}
      firstMode={known && isIn(eras)(known) ? mode : undefined}
      picked={to ? [to.map] : []}
      current={valueOf(map_name)}
      verb="Use"
      onPick={(map, wanted) => {
        const isChosen = wanted !== undefined && wanted !== mode && !isModeLocked;
        setTo(isChosen ? { map, mode: wanted } : { map });
      }}
      footer={
        <>
          <div className={cx("plan-c")}>
            {plan ? (
              <Plan plan={plan} />
            ) : (
              <p>{whyNot ?? "Pick a map to see what would change. Your rules come along."}</p>
            )}
            {to && plan && !isModeLocked && options.length > 1 && (
              <Select<string | null>
                label="Mode"
                width={330}
                value={plan.mode || null}
                options={options}
                onChange={(next) => next !== null && setTo({ map: to.map, mode: next })}
              />
            )}
          </div>
          <Button
            kind="pri"
            disabled={!plan || plan.changes.length === 0}
            onClick={() => to && changeMap(round.id, to)}
          >
            Change map
          </Button>
        </>
      }
    />
  );
}

function Plan({ plan: { changes, keeps, aside, comesBack, notes } }: { plan: ChangePlan }) {
  return (
    <div>
      {changes.length > 0 && (
        <p>
          <b>Changes</b>{" "}
          {changes.map(([name, before, after]) => (
            <span className={cx("ch")} key={name}>
              {after === "added" ? (
                `${name}: added`
              ) : (
                <>
                  {name}: {before} <Icon name="right" size={13} /> <b>{after}</b>
                </>
              )}
            </span>
          ))}
        </p>
      )}
      {keeps.length > 0 && (
        <p>
          <b>Stays</b> {keeps.join(". ")}.
        </p>
      )}
      {aside.length > 0 && (
        <p>
          <b>Set aside</b> {list(aside)}. {comesBack}
        </p>
      )}
      {notes.map((note) => (
        <p className={cx("wrn")} key={note}>
          <Icon name="warn" size={15} />
          {note}
        </p>
      ))}
    </div>
  );
}
