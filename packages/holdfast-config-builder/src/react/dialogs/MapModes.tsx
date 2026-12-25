import { MAPS, MODES, type Era } from "../../core/data/game";
import { list } from "../../core/words";
import { useActions } from "../state/context";
import { cx, Select } from "../ui";
import { ERA_NAMES, isIn, modeOptions } from "./map-offer";

interface ModeProps {
  eras: readonly Era[];
  mode: string | null;
  onChange(mode: string | null): void;
}

/** The modes with what they are about, next to the maps. */
export function ModeList({ eras, mode, onChange }: ModeProps) {
  const { goTo } = useActions();
  const maps = MAPS.filter(isIn(eras));
  const others = MODES.filter((other) => !isIn(eras)(other));
  const entry = (id: string | null, name: string, count: number, about?: string) => (
    <button
      key={id}
      type="button"
      className={cx(mode === id && "on")}
      aria-pressed={mode === id}
      onClick={() => onChange(id)}
    >
      <b>{name}</b>
      <i>{count}</i>
      {about && <small>{about}</small>}
    </button>
  );
  return (
    <div className={cx("mm")} role="group" aria-label="Start with a mode">
      {entry(null, "Any mode", maps.length)}
      {MODES.filter(isIn(eras)).map(({ id, name, about }) =>
        entry(id, name, maps.filter(({ modes }) => modes.includes(id)).length, about),
      )}
      <p className={cx("hint")}>
        {others.length > 0
          ? `${list(others.map(({ name }) => name))} ${others.length === 1 ? "needs" : "need"} the whole server set to ${ERA_NAMES[others[0]!.era]}.`
          : "Nobody can tell which era this server is set to, so all modes are here."}{" "}
        <button
          type="button"
          className={cx("lnk")}
          onClick={() => goTo({ target: "frontlines_mode" })}
        >
          See server settings
        </button>
      </p>
    </div>
  );
}

/** The same in one line, for an editor without room for the list. */
export function ModeSelect({ eras, mode, onChange }: ModeProps) {
  const others = MODES.filter((other) => !isIn(eras)(other));
  return (
    <div className={cx("mm-s")}>
      <Select<string | null>
        label="Mode"
        size="full"
        value={mode}
        options={[
          { value: null, name: "Any mode" },
          ...modeOptions(MODES.filter(isIn(eras))),
          ...(others.length > 0 ? [{ heading: "Not on this server" }] : []),
          ...others.map(({ id, name, era }) => ({
            value: id,
            name,
            off: `Needs the whole server set to ${ERA_NAMES[era]}`,
          })),
        ]}
        onChange={onChange}
      />
    </div>
  );
}
