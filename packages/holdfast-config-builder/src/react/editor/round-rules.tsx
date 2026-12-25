import { modeOf } from "../../core/data/game";
import { valueOf } from "../../core/read";
import type { Round, RoundField } from "../../core/types";
import { plural, whyUnused } from "../../core/words";
import { useHost } from "../state/context";
import { RuleGroup, summaryOf } from "./round-group";
import { isShown, NumberRow, SwitchRow } from "./round-rows";

const TICKETS = [
  "conquest_max_tickets",
  "conquest_tickets_per_capture",
  "conquest_tick_reward",
  "conquest_ticker_time_seconds",
  "conquest_territory_lock_time_seconds",
] as const satisfies readonly RoundField[];

/** In Army Conquest, the ticket limit takes the place of the reinforcements at the top. */
export const hasLimitOnTop = ({ values }: Round) => valueOf(values.game_mode) === "ArmyConquest";

export function TicketsGroup({ round }: { round: Round }) {
  if (!TICKETS.some((field) => isShown(round, field))) return null;
  const { values } = round;
  const mode = modeOf(valueOf(values.game_mode) ?? "");
  const perCapture = valueOf(values.conquest_tickets_per_capture);
  const reward = valueOf(values.conquest_tick_reward);
  const every = valueOf(values.conquest_ticker_time_seconds);
  const summary =
    mode && !mode.hasTickets
      ? whyUnused("conquest_max_tickets")
      : summaryOf(
          TICKETS.map((field) => values[field]),
          [
            perCapture !== undefined && `${perCapture} per capture`,
            reward !== undefined &&
              every !== undefined &&
              `${reward} every ${plural(every, "second")}`,
          ],
        );
  return (
    <RuleGroup id="conquest" title="Tickets" summary={summary}>
      {!hasLimitOnTop(round) && (
        <NumberRow round={round} field="conquest_max_tickets" step={100} unit="tickets" />
      )}
      <NumberRow
        round={round}
        field="conquest_tickets_per_capture"
        note="Earned when a side takes a point."
        step={10}
      />
      <NumberRow
        round={round}
        field="conquest_tick_reward"
        note="Earned again and again while a side holds a point."
      />
      <NumberRow
        round={round}
        field="conquest_ticker_time_seconds"
        note="How often held points pay out."
        min={1}
        unit="seconds"
      />
      <NumberRow
        round={round}
        field="conquest_territory_lock_time_seconds"
        note={(time) =>
          time
            ? "A point cannot be retaken during this time."
            : "A point can be retaken straight away."
        }
        step={5}
        unit="seconds"
      />
    </RuleGroup>
  );
}

export function ArenaGroup({ round }: { round: Round }) {
  const { amount_of_rounds: wins, round_spawn_close_timer_seconds: grace } = round.values;
  if (!isShown(round, "amount_of_rounds") && !isShown(round, "round_spawn_close_timer_seconds")) {
    return null;
  }
  const mode = modeOf(valueOf(round.values.game_mode) ?? "");
  const count = valueOf(wins);
  const summary =
    mode && !mode.isArena
      ? whyUnused("amount_of_rounds")
      : summaryOf([wins, grace], [count !== undefined && `${plural(count, "win")} needed`]);
  return (
    <RuleGroup id="arena" title="Arena rounds" summary={summary}>
      <NumberRow round={round} field="amount_of_rounds" min={1} max={100} />
      <NumberRow round={round} field="round_spawn_close_timer_seconds" step={5} unit="seconds" />
    </RuleGroup>
  );
}

export function SpawnGroup({ round }: { round: Round }) {
  const { values } = round;
  const protection = valueOf(values.spawn_immunity_timer);
  const respawns = valueOf(values.max_player_respawns);
  const cavalry = isShown(round, "wave_spawn_vehicle_time_seconds")
    ? valueOf(values.wave_spawn_vehicle_time_seconds)
    : undefined;
  const summary = summaryOf(
    [values.spawn_immunity_timer, values.max_player_respawns, values.allow_midround_spawning],
    [
      protection !== undefined && `${protection} s protection`,
      respawns === -1
        ? "unlimited respawns"
        : respawns !== undefined && plural(respawns, "respawn"),
      cavalry !== undefined && `cavalry every ${cavalry} s`,
    ],
  );
  return (
    <RuleGroup id="spawn" title="Spawning" summary={summary}>
      <NumberRow
        round={round}
        field="spawn_immunity_timer"
        note="How long players are safe after they spawn. 5 seconds at most."
        problem="Holdfast allows 5 seconds at most"
        max={5}
        unit="seconds"
      />
      <NumberRow
        round={round}
        field="wave_spawn_vehicle_time_seconds"
        note="Cavalry come back on their own timer."
        prefix="Every"
        step={5}
        min={1}
        max={600}
        unit="seconds"
      />
      <NumberRow
        round={round}
        field="max_player_respawns"
        none={{ value: -1, name: "Unlimited", back: 3 }}
      />
      <SwitchRow
        round={round}
        field="allow_midround_spawning"
        note={(isOn) =>
          isOn
            ? "Players can spawn into a round that is already going."
            : "Latecomers wait for the next round."
        }
      />
    </RuleGroup>
  );
}

const MOST_PLAYERS = "Holdfast supports up to 200.";
/** Only for pages that don't say what their host does. */
const MAYBE_REPLACED = "Some hosting panels replace this in every round when the server starts.";

export function PlayersGroup({ round }: { round: Round }) {
  const { replacedAtStart } = useHost();
  const { values } = round;
  const { faction_balancing: balancing } = values;
  const isEven = valueOf(balancing);
  const difference = valueOf(values.faction_balancing_discrepancy_amount);
  const most = valueOf(values.maximum_players);
  const summary = summaryOf(
    [balancing, values.allow_faction_switching, values.allow_spectating, values.maximum_players],
    [
      isEven === true &&
        (difference === undefined
          ? "sides kept even"
          : `sides kept within ${plural(difference, "player")}`),
      isEven === false && "sides can be uneven",
      most !== undefined && `up to ${plural(most, "player")}`,
    ],
  );
  const allowed = ["Allowed", "Not allowed"] as const;
  return (
    <RuleGroup id="players" title="Players and balance" summary={summary}>
      <SwitchRow
        round={round}
        field="faction_balancing"
        note={(isOn) =>
          isOn
            ? "The server steps in when one side gets too big."
            : "One side can end up much bigger."
        }
        more={
          <NumberRow
            round={round}
            field="faction_balancing_discrepancy_amount"
            label="Step in when a side is ahead by"
            parent={balancing}
            min={1}
            max={100}
            unit="players"
          />
        }
      />
      <SwitchRow
        round={round}
        field="allow_faction_switching"
        note={(isOn) =>
          isOn ? "Players can change to the other side." : "Players stay on the side they joined."
        }
        words={allowed}
      />
      <SwitchRow round={round} field="allow_spectating" words={allowed} />
      <NumberRow
        round={round}
        field="maximum_players"
        note={replacedAtStart ? MOST_PLAYERS : `${MOST_PLAYERS} ${MAYBE_REPLACED}`}
        problem="Too many for this server"
        min={1}
        max={250}
        step={10}
        unit="players"
      />
      <NumberRow
        round={round}
        field="minimum_players"
        min={1}
        max={250}
        unit="players"
        none={{ value: -1, name: "No minimum", back: 10 }}
      />
    </RuleGroup>
  );
}
