import { useEditor } from "../state/context";
import { hasControl } from "../state/select";
import { cx } from "../ui";
import { NumberRow, SwitchRow } from "./server-rows";

export function WhatComesNext() {
  return (
    <section>
      <h3>What comes next</h3>
      <SwitchRow
        field="map_voting_enabled"
        note={(isOn) =>
          isOn
            ? "Players pick the next round from the ones that fit the player count."
            : "Rounds run in the order of your list, then start again."
        }
        more={<VoteSettings />}
      />
      <SwitchRow
        field="map_rotation_start_randomise"
        note={(isOn) =>
          isOn
            ? "The order in your list is only a pool to draw from."
            : "The server starts with round 1."
        }
      />
    </section>
  );
}

function VoteSettings() {
  const config = useEditor((state) => state.config);
  const rows = [
    hasControl("map_voting_duration", config) && (
      <NumberRow
        key="duration"
        field="map_voting_duration"
        min={5}
        max={120}
        step={5}
        unit="seconds"
      />
    ),
    hasControl("map_voting_max_choices", config) && (
      <NumberRow
        key="choices"
        field="map_voting_max_choices"
        note="Holdfast allows 2 to 4."
        min={2}
        max={4}
      />
    ),
    hasControl("map_voting_history_count", config) && (
      <NumberRow
        key="history"
        field="map_voting_history_count"
        note="Maps that were just played stay out of the vote."
        max={20}
      />
    ),
    hasControl("map_voting_allow_same_map", config) && (
      <SwitchRow key="same" field="map_voting_allow_same_map" />
    ),
  ].filter(Boolean);
  return rows.length > 0 && <div className={cx("nest")}>{rows}</div>;
}
