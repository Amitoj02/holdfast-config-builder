import { mapOf, modeOf, MODES, type Era, type ModeInfo } from "../../core/data/game";
import { valueOf } from "../../core/read";
import type { Config, Round } from "../../core/types";
import { labelOf, nameOf } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { Select, type SelectHeading, type SelectOption } from "../ui";
import { FieldRow } from "./FieldRow";

export function ModeRow({ round }: { round: Round }) {
  const { changeMode } = useActions();
  const config = useEditor((state) => state.config);
  const { game_mode: value } = round.values;
  const choose = (mode: string | null) => (
    <Select<string | null>
      label={labelOf("game_mode")}
      value={mode}
      options={optionsFor(round, eraOf(config, round))}
      onChange={(next) => next !== null && changeMode(round.id, next)}
      size="full"
      width={360}
    />
  );
  return (
    <FieldRow<string>
      field="game_mode"
      value={value}
      note={(mode) =>
        modeOf(mode)?.about ??
        "This mode isn't in the builder's list. Its name stays exactly as written."
      }
      isStacked
      onSetHere={() => {}}
      unset={choose(null)}
    >
      {choose}
    </FieldRow>
  );
}

/** What the server is set to, or the era of the round's mode when the file doesn't say. */
export function eraOf({ server }: Config, { values }: Round): Era {
  const isFrontlines = valueOf(server.frontlines_mode);
  if (isFrontlines !== undefined) return isFrontlines ? "ww1" : "naw";
  return modeOf(valueOf(values.game_mode) ?? "")?.era ?? "naw";
}

/** The modes of the map first. The others are there too, with the reason why they can't be picked. */
function optionsFor({ values }: Round, era: Era): readonly (SelectOption | SelectHeading)[] {
  const map = mapOf(valueOf(values.map_name) ?? "");
  const mode = valueOf(values.game_mode);
  const isIn = (modes: readonly ModeInfo[]) => modes.some(({ id }) => id === mode);

  const listed = map && MODES.filter(({ id }) => map.modes.includes(id));
  const offered = listed ?? MODES.filter((other) => other.era === era);
  const rest = MODES.filter((other) => !offered.includes(other));
  const unfit = rest.filter((other) => other.era === era);
  const otherEra = rest.filter((other) => other.era !== era);

  const off = ({ id, name }: ModeInfo) => ({ value: id, name, off: true });
  return [
    ...(mode === undefined || isIn(MODES)
      ? []
      : [{ value: mode, name: nameOf("mode", mode), about: "As written in the file" }]),
    ...(listed ? [] : [{ heading: "The builder doesn't know which modes this map has." }]),
    ...offered.map(({ id, name, about }) => ({ value: id, name, about })),
    ...(map && unfit.length > 0
      ? [
          {
            heading: `Not for ${map.name}. Holdfast's map list doesn't pair ${unfit.length === 1 ? "it" : "them"}.`,
          },
        ]
      : []),
    ...unfit.map(off),
    ...(otherEra.length > 0
      ? [
          {
            heading: `Only when the whole server is set to ${era === "naw" ? "Frontlines" : "Nations at War"}.`,
          },
        ]
      : []),
    ...otherEra.map(off),
  ];
}
