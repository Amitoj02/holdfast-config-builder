import { SHIPS } from "../../core/data/game";
import { valueOf } from "../../core/read";
import type { Round, ShipLine } from "../../core/types";
import { isUsed, list, nameOf, plural, say, whyUnused } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { cx, Flag, Stepper } from "../ui";
import { FieldRow, isShared, SharedBy } from "./FieldRow";
import { RuleGroup, summaryOf } from "./round-group";
import { isShown } from "./round-rows";

export function ShipsGroup({ round }: { round: Round }) {
  const { setHere } = useActions();
  const config = useEditor((state) => state.config);
  const { ships: value } = round.values;
  if (!isShown(round, "ships")) return null;
  const isPlayed = isUsed(round, "ships");
  const ships = valueOf(value);
  const words = ships && say("ships", ships, config);
  const summary = !isPlayed
    ? whyUnused("ships")
    : summaryOf([value], [words && (ships.length > 0 ? `${words} in all` : words)]);
  return (
    <RuleGroup id="ships" title="Ships" summary={summary}>
      {!isPlayed && <p className={cx("hint")}>{whyUnused("ships")}.</p>}
      {ships ? (
        <Fleet round={round} ships={ships} />
      ) : (
        <FieldRow
          field="ships"
          label="Ships of both sides"
          value={value}
          onSetHere={() => setHere(round.id, "ships")}
        >
          {() => null}
        </FieldRow>
      )}
    </RuleGroup>
  );
}

function Fleet({ round, ships }: { round: Round; ships: readonly ShipLine[] }) {
  const { values } = round;
  const sides = [valueOf(values.faction_attacking), valueOf(values.faction_defending)].filter(
    (side, index, all) => side !== undefined && all.indexOf(side) === index,
  ) as readonly string[];
  const known = SHIPS.map(({ id }) => id);
  const others = new Set(ships.map(({ ship }) => ship).filter((ship) => !known.includes(ship)));
  const elsewhere = ships.filter(({ side }) => !sides.includes(side));
  return (
    <div className={cx("fleet")} data-field="ships">
      <SharedBy value={values.ships} />
      <div className={cx("fl-h")}>
        <span />
        {sides.map((side) => (
          <b key={side}>
            <Flag side={side} size={16} />
            {nameOf("side", side)}
          </b>
        ))}
      </div>
      {[...known, ...others].map((ship) => (
        <div key={ship} className={cx("fl-r")}>
          <span>
            <b>{nameOf("ship", ship)}</b>
            <small>{sayCrew(ship)}</small>
          </span>
          {sides.map((side) => (
            <Counts key={side} {...{ round, ships, ship, side }} />
          ))}
        </div>
      ))}
      {elsewhere.length > 0 && (
        <p className={cx("hint")}>
          The file also has ships for sides that aren't in this round:{" "}
          {list(elsewhere.map(sayShips))}. They stay as written.
        </p>
      )}
    </div>
  );
}

function sayCrew(ship: string): string {
  const crew = SHIPS.find(({ id }) => id === ship)?.crew;
  return crew === undefined ? "Not in the builder's list" : `Crew of ${crew}`;
}

const sayShips = ({ ship, count, side }: ShipLine) =>
  `${plural(count, nameOf("ship", ship))} for ${nameOf("side", side)}`;

interface CountsProps {
  round: Round;
  ships: readonly ShipLine[];
  ship: string;
  side: string;
}

/** How many of a ship one side has. A file can have more than one line for that, each with a color. */
function Counts({ round, ships, ship, side }: CountsProps) {
  const { setShips } = useActions();
  const lines = ships.filter((line) => line.ship === ship && line.side === side);
  const name = `${nameOf("ship", ship)}, ${nameOf("side", side)}`;
  const change = (line: ShipLine | undefined, count: number, isQuick: boolean) => {
    if (line === undefined) {
      const added = { ship, side, count, color: null, place: null };
      if (count > 0) setShips(round.id, [...ships, added], isQuick);
      return;
    }
    const changed = ships.map((other) => (other === line ? { ...line, count } : other));
    setShips(round.id, changed, isQuick);
  };
  return (
    <div>
      {/* A ship without a line has a control too, and keeps it when it gets one. */}
      {(lines.length > 0 ? lines : [undefined]).map((line, index) => (
        <Stepper
          key={index}
          label={lines.length > 1 ? `${name}, line ${index + 1}` : name}
          value={line?.count ?? 0}
          max={20}
          isWaiting={isShared(round.values.ships)}
          onChange={(count, isQuick) => change(line, count, isQuick)}
        />
      ))}
    </div>
  );
}
