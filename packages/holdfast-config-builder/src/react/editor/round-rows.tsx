import type { ReactNode } from "react";

import type { SimpleRoundField } from "../../core/edit/rules";
import type { Round, RoundField, RoundValues, Value } from "../../core/types";
import { isUsed, labelOf, whyUnused } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { Stepper, Switch } from "../ui";
import { FieldRow, isShared } from "./FieldRow";

type FieldOf<T> = {
  [F in SimpleRoundField]: RoundValues[F] extends T ? F : never;
}[SimpleRoundField];

interface RowProps<T> {
  round: Round;
  label?: string;
  note?: string | ((value: T) => string);
  /** What to say when the value has to be fixed. */
  problem?: string;
  isStacked?: boolean;
  /** The row is there in any case, and `note` says so when the round doesn't use the rule. */
  isAlwaysShown?: boolean;
  parent?: Value<unknown>;
  more?: ReactNode;
}

interface NumberRowProps extends RowProps<number> {
  field: FieldOf<number>;
  /** Plus and minus stay between these. */
  min?: number;
  max?: number;
  step?: number;
  /** The words before and after the number. */
  prefix?: string;
  unit?: string;
  none?: { readonly value: number; readonly name: string; readonly back: number };
}

export function NumberRow(props: NumberRowProps) {
  const { round, field, label, note, problem, isStacked, parent, more, ...rest } = props;
  const { isAlwaysShown = false, ...stepper } = rest;
  const { setRule } = useActions();
  const rule = useRule(round, field, isAlwaysShown, note, problem);
  if (!isAlwaysShown && !isShown(round, field)) return null;
  return (
    <FieldRow<number> {...{ field, label, isStacked, parent, more }} {...rule}>
      {(value, describedBy) => (
        <Stepper
          label={labelOf(field)}
          value={value}
          onChange={(next, isQuick) => setRule(round.id, field, next, isQuick)}
          isBad={rule.problem !== undefined}
          isWaiting={isShared(rule.value)}
          describedBy={describedBy}
          {...stepper}
        />
      )}
    </FieldRow>
  );
}

interface SwitchRowProps extends RowProps<boolean> {
  field: FieldOf<boolean>;
  words?: readonly [string, string];
}

export function SwitchRow(props: SwitchRowProps) {
  const { round, field, label, note, words, parent, more } = props;
  const { setRule } = useActions();
  const rule = useRule(round, field, false, note);
  if (!isShown(round, field)) return null;
  return (
    <FieldRow<boolean> {...{ field, label, parent, more }} {...rule}>
      {(isOn, describedBy) => (
        <Switch
          label={labelOf(field)}
          isOn={isOn}
          onChange={(next) => setRule(round.id, field, next)}
          words={words}
          describedBy={describedBy}
        />
      )}
    </FieldRow>
  );
}

function useRule<T extends number | boolean>(
  round: Round,
  field: FieldOf<T>,
  hasOwnNote: boolean,
  note: RowProps<T>["note"],
  problem?: string,
) {
  const { setHere } = useActions();
  const isBlocked = useIsBlocked(round, field);
  return {
    value: round.values[field] as Value<T>,
    // A rule that does nothing says so, and stays where it is.
    note: hasOwnNote || isUsed(round, field) ? note : `${whyUnused(field)}.`,
    problem: isBlocked ? problem : undefined,
    onSetHere: () => setHere(round.id, field),
  };
}

/** Whether a rule has a value that has to be fixed first. */
export function useIsBlocked({ id }: Round, field: RoundField): boolean {
  return useEditor(({ problems }) =>
    problems.some(
      (problem) => problem.level === "block" && problem.round === id && problem.field === field,
    ),
  );
}

/** Rules that only count while a switch is on or off. The switch right above them says which it is. */
const SWITCHES: Partial<Record<RoundField, RoundField>> = {
  damage_split: "friendly_fire",
  friendly_fire_melee_bounce: "friendly_fire",
  faction_balancing_discrepancy_amount: "faction_balancing",
};

/** Another rule that the round doesn't use is only there when the file has it. */
export function isShown(round: Round, field: RoundField): boolean {
  const { state } = round.values[field];
  return isUsed(round, field) || state === "unclear" || (state === "set" && !(field in SWITCHES));
}

/** The row where people find a rule: its own, or that of the switch while it has none. */
export function rowOf(round: Round, field: RoundField): RoundField {
  return isShown(round, field) ? field : (SWITCHES[field] ?? field);
}
