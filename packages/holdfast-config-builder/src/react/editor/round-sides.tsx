import { useRef, type ReactNode } from "react";

import { modeOf, sideOf, SIDES, type Era } from "../../core/data/game";
import { whyLocked } from "../../core/edit/locked";
import { valueOf } from "../../core/read";
import type { Round, Value } from "../../core/types";
import { labelOf, nameOf } from "../../core/words";
import { useActions, useEditor, useHost } from "../state/context";
import {
  coatStyle,
  cx,
  Flag,
  Icon,
  Select,
  Slide,
  type IconName,
  type SelectHeading,
  type SelectOption,
} from "../ui";
import { sayShared, ShowLines } from "./FieldRow";
import { eraOf } from "./round-mode";
import { useIsBlocked } from "./round-rows";

type SideField = "faction_attacking" | "faction_defending";

const FIELDS: readonly SideField[] = ["faction_attacking", "faction_defending"];

/** The two sides. Picking the nation of the other side swaps them. */
export function Matchup({ round }: { round: Round }) {
  const { swapSides } = useActions();
  const sides = useRef<HTMLDivElement>(null);
  const [attacking, defending] = FIELDS.map((field) => round.values[field]);
  const canSwap = attacking?.state === "set" && defending?.state === "set";
  return (
    <>
      <Slide within={sides} order={FIELDS.map((field) => flipOf(round, field)).join()}>
        <div className={cx("match")} ref={sides}>
          <Coat round={round} field="faction_attacking" />
          <button
            type="button"
            className={cx("swap")}
            disabled={!canSwap}
            onClick={() => swapSides(round.id)}
          >
            <Icon name="swap" size={20} />
            <span>Swap sides</span>
          </button>
          <Coat round={round} field="faction_defending" />
        </div>
      </Slide>
      <SideRemarks round={round} />
    </>
  );
}

const flipOf = ({ values }: Round, field: SideField) => valueOf(values[field]) ?? field;

function Coat({ round, field }: { round: Round; field: SideField }) {
  const { setRule } = useActions();
  const config = useEditor((state) => state.config);
  const isNarrow = useEditor(({ size }) => size === "narrow");
  const value = round.values[field];
  const side = valueOf(value);
  const isAttacking = field === "faction_attacking";
  const isLocked = value.state === "unknown" || value.state === "unclear";
  const name = side === undefined ? (isLocked ? "Unknown" : "Not set") : nameOf("side", side);
  return (
    <div
      className={cx("coat", isAttacking ? "att" : "def")}
      style={coatStyle(side ?? "")}
      data-field={field}
      data-flip={flipOf(round, field)}
    >
      <Select<string | null>
        label={labelOf(field)}
        value={side ?? null}
        options={optionsFor(round, field, eraOf(config, round))}
        onChange={(next) => next !== null && setRule(round.id, field, next)}
        className={cx("coat-b")}
        disabled={isLocked}
        face={
          <>
            <Flag side={side ?? ""} size={isNarrow ? 40 : 54} />
            <span className={cx("coat-t")}>
              <b>{name}</b>
              <small>{isAttacking ? "Attacking" : "Defending"}</small>
            </span>
          </>
        }
      />
    </div>
  );
}

function optionsFor(
  { values }: Round,
  field: SideField,
  era: Era,
): readonly (SelectOption | SelectHeading)[] {
  const own = valueOf(values[field]);
  const other = valueOf(
    values[field === "faction_attacking" ? "faction_defending" : "faction_attacking"],
  );
  const isSea = modeOf(valueOf(values.game_mode) ?? "")?.isSea === true;
  const flag = (side: string) => <Flag side={side} size={26} />;

  const option = ({ id, name }: (typeof SIDES)[number]): SelectOption => {
    const isOther = id === other && id !== own;
    if (!isOther) return { value: id, name, icon: flag(id) };
    return own === undefined
      ? { value: id, name, icon: flag(id), off: "Already on the other side" }
      : { value: id, name, icon: flag(id), about: `Swaps with ${nameOf("side", own)}` };
  };
  const sides = SIDES.filter((side) => side.era === era);
  const onLand = isSea ? sides.filter((side) => !side.isSea) : [];
  const isListed = own === undefined || sides.some(({ id }) => id === own);
  return [
    ...(isListed
      ? []
      : [
          {
            value: own,
            name: nameOf("side", own),
            icon: flag(own),
            about: "As written in the file",
          },
        ]),
    ...sides.filter((side) => !onLand.includes(side)).map(option),
    ...(onLand.length > 0 ? [{ heading: "These nations fight on land only." }] : []),
    ...onLand.map(({ id, name }) => ({ value: id, name, icon: flag(id), off: true })),
  ];
}

/** What there is to know about the sides that the two panels have no room for. */
function SideRemarks({ round }: { round: Round }) {
  const config = useEditor((state) => state.config);
  const { sharedWith } = useHost();
  const isBlocked = [
    useIsBlocked(round, "faction_attacking"),
    useIsBlocked(round, "faction_defending"),
  ];
  const { faction_attacking: attacking, faction_defending: defending } = round.values;
  const sharedIn = (value: Value<string>) => (value.state === "set" ? value.shared : null);
  const file = sharedIn(attacking);
  if (file !== null && file === sharedIn(defending)) {
    return <Remark icon="link">{sayShared(config, file, sharedWith?.[file])}</Remark>;
  }
  return FIELDS.map((field, index) => {
    const value = round.values[field];
    const why = whyLocked(config, field, value);
    const shared = sharedIn(value);
    const name = labelOf(field);
    if (value.state === "unset") {
      return (
        <Remark key={field} icon="info">
          {name}: This file does not set it.
        </Remark>
      );
    }
    if (why !== null) {
      return (
        <Remark key={field} icon="lock">
          {name}: {why} <ShowLines value={value} />
        </Remark>
      );
    }
    if (isBlocked[index]) {
      const side = valueOf(value) ?? "";
      return (
        <Remark key={field} icon="stop">
          {sideOf(side)?.name} has no ships. Only Britain and France fight at sea.
        </Remark>
      );
    }
    return shared === null ? null : (
      <Remark key={field} icon="link">
        {name}: {sayShared(config, shared, sharedWith?.[shared])}
      </Remark>
    );
  });
}

/** A sentence between the parts of a round. */
export function Remark({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <p className={cx("scope")}>
      <Icon name={icon} size={15} />
      <span>{children}</span>
    </p>
  );
}
