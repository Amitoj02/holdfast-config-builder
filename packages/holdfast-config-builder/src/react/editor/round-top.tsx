import { valueOf } from "../../core/read";
import type { Round } from "../../core/types";
import { plural } from "../../core/words";
import { NumberRow, SwitchRow } from "./round-rows";
import { hasLimitOnTop } from "./round-rules";

export function TimeRow({ round }: { round: Round }) {
  return (
    <NumberRow
      round={round}
      field="round_time_minutes"
      note={(minutes) =>
        minutes === -1
          ? "The round goes on until one side wins."
          : `The round lasts up to ${plural(minutes, "minute")}.`
      }
      isStacked
      step={5}
      min={1}
      max={600}
      unit="minutes"
      none={{ value: -1, name: "No time limit", back: 20 }}
    />
  );
}

export function FriendlyFireRow({ round }: { round: Round }) {
  const { friendly_fire: value } = round.values;
  const sentBack = valueOf(round.values.damage_split) ?? 0;
  const isBouncing = valueOf(round.values.friendly_fire_melee_bounce) === true;
  return (
    <SwitchRow
      round={round}
      field="friendly_fire"
      note={(isOn) => {
        if (isOn) {
          const back =
            sentBack > 0 ? ` ${sentBack}% of the damage goes back to whoever dealt it.` : "";
          return `Teammates can hurt each other.${back}`;
        }
        return `Teammates can't hurt each other.${isBouncing ? " Blades bounce off." : ""}`;
      }}
      more={
        <>
          <NumberRow
            round={round}
            field="damage_split"
            label="Send damage back"
            parent={value}
            step={10}
            max={100}
            unit="%"
          />
          <SwitchRow
            round={round}
            field="friendly_fire_melee_bounce"
            label="Blades bounce off teammates"
            parent={value}
          />
        </>
      }
    />
  );
}

export function SoldiersRows({ round }: { round: Round }) {
  return (
    <>
      <NumberRow
        round={round}
        field="wave_spawn_time_seconds"
        note="Fallen players return in waves."
        prefix="Every"
        unit="seconds"
        step={5}
        min={1}
        max={600}
      />
      {hasLimitOnTop(round) && (
        <NumberRow
          round={round}
          field="conquest_max_tickets"
          note="Capturing and holding points earns tickets."
          step={100}
          unit="tickets"
        />
      )}
      <NumberRow
        round={round}
        field="reinforcements_per_faction"
        note="Soldiers each side can draw on."
        step={50}
        unit="per side"
      />
    </>
  );
}
