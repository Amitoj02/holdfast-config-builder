/** The rules that a round only has when somebody adds them. */
import { modeOf } from "../../core/data/game";
import { whyLocked } from "../../core/edit/locked";
import type { ExtraRule } from "../../core/edit/rules";
import { valueOf } from "../../core/read";
import type { Round, RoundField } from "../../core/types";
import { labelOf } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { Menu, TextField } from "../ui";
import { FieldRow, isShared } from "./FieldRow";
import { sideIn } from "./list-words";
import { RuleGroup, summaryOf } from "./round-group";
import { NumberRow, SwitchRow } from "./round-rows";
import { useTypedText } from "./server-rows";

const SAPPERS = [
  "sappers_attacking_starting_materials",
  "sappers_defending_starting_materials",
] as const satisfies readonly RoundField[];

/** Takes a rule out again. There is no way to do that when nobody can say what the rule is. */
function useRemove(round: Round, rule: ExtraRule, fields: readonly RoundField[]) {
  const { removeRule } = useActions();
  const isLocked = fields.some((field) => {
    const { state } = round.values[field];
    return state === "unclear" || state === "unknown";
  });
  return isLocked ? undefined : () => removeRule(round.id, rule);
}

export function SappersGroup({ round }: { round: Round }) {
  const onRemove = useRemove(round, "sappers", SAPPERS);
  const { values } = round;
  if (!SAPPERS.some((field) => has(round, field))) return null;
  const [attacking, defending] = SAPPERS.map((field) => valueOf(values[field]));
  const isSea = modeOf(valueOf(values.game_mode) ?? "")?.isSea;
  const note = isSea ? "Not used in sea battles." : "Building supplies for each sapper.";
  return (
    <RuleGroup
      id="sappers"
      title="Sapper supplies"
      summary={summaryOf(
        SAPPERS.map((field) => values[field]),
        [
          attacking !== undefined && `${attacking} for attackers`,
          defending !== undefined && `${defending} for defenders`,
        ],
      )}
      onRemove={onRemove}
    >
      <NumberRow
        round={round}
        field="sappers_attacking_starting_materials"
        label={`Attackers${sideIn(round, "faction_attacking")}`}
        note={note}
        step={10}
        isAlwaysShown
      />
      <NumberRow
        round={round}
        field="sappers_defending_starting_materials"
        label={`Defenders${sideIn(round, "faction_defending")}`}
        note={note}
        step={10}
        isAlwaysShown
      />
    </RuleGroup>
  );
}

export function MeleeGroup({ round }: { round: Round }) {
  const onRemove = useRemove(round, "melee", ["melee_weapons_only"]);
  const { melee_weapons_only: value } = round.values;
  if (!has(round, "melee_weapons_only")) return null;
  const isOn = valueOf(value);
  return (
    <RuleGroup
      id="melee"
      title="Melee weapons only"
      summary={summaryOf([value], [isOn !== undefined && (isOn ? "On" : "Off")])}
      onRemove={onRemove}
    >
      <SwitchRow
        round={round}
        field="melee_weapons_only"
        label="Swords and bayonets only"
        note={(isOn) => (isOn ? "Nobody can shoot in this round." : "Players can shoot as usual.")}
      />
    </RuleGroup>
  );
}

export function NameGroup({ round }: { round: Round }) {
  const { setHere, setRule, takeBack } = useActions();
  const onRemove = useRemove(round, "label", ["map_name_override"]);
  const { map_name_override: value } = round.values;
  const box = useTypedText({
    text: valueOf(value) ?? "",
    isShared: isShared(value),
    // An empty name takes the whole rule away, which has a button of its own.
    isNeeded: true,
    onType: (text, isQuick) => setRule(round.id, "map_name_override", text, isQuick),
    onEmpty: () => takeBack("map_name_override", round.id),
  });
  if (!has(round, "map_name_override")) return null;
  return (
    <RuleGroup
      id="label"
      title="Name shown to players"
      summary={valueOf(value) ?? "Unknown"}
      onRemove={onRemove}
    >
      <FieldRow
        field="map_name_override"
        label="Name in the map list"
        value={value}
        isStacked
        onSetHere={() => setHere(round.id, "map_name_override")}
      >
        {() => <TextField label={labelOf("map_name_override")} {...box} />}
      </FieldRow>
    </RuleGroup>
  );
}

/** Whether the file has a rule that people add. */
function has({ values }: Round, field: RoundField): boolean {
  const { state } = values[field];
  return state === "set" || state === "unclear";
}

/** Offers the rules that the round doesn't have. */
export function AddRule({ round }: { round: Round }) {
  const { addRule } = useActions();
  const config = useEditor((state) => state.config);
  const isStarted = useEditor(({ startedLimits }) => startedLimits.has(round.id));
  const isSea = modeOf(valueOf(round.values.game_mode) ?? "")?.isSea === true;

  const rules: readonly (readonly [ExtraRule, string, string, readonly RoundField[]])[] = [
    [
      "limits",
      "Class limits",
      "Cap how many players can pick a class at a spawn point",
      ["limits"],
    ],
    ["sappers", "Sapper supplies", "How much each sapper starts with", SAPPERS],
    ["melee", "Melee weapons only", "No shooting in this round", ["melee_weapons_only"]],
    [
      "label",
      "Name shown to players",
      "Give this round its own name in the map list",
      ["map_name_override"],
    ],
  ];
  const items = rules
    .filter(([rule, , , fields]) => {
      if (rule === "sappers" && isSea) return false;
      return !(rule === "limits" && isStarted) && !fields.some((field) => has(round, field));
    })
    .map(([rule, name, about, fields]) => {
      const why = fields
        .map((field) => whyLocked(config, field, round.values[field]))
        .find((why) => why !== null);
      return {
        name,
        about: why ?? about,
        isOff: why !== undefined,
        onPick: () => addRule(round.id, rule),
      };
    });
  return (
    items.length > 0 && <Menu label="Add a rule" icon="plus" hasText width={320} items={items} />
  );
}
