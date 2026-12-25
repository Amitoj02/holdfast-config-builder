import { useState } from "react";

import { mapOf } from "../../core/data/game";
import { nameOf } from "../../core/words";
import { useActions, useEditor, useHost } from "../state/context";
import { Button, cx, Icon, MapPicture, Select } from "../ui";
import { erasOf, modeOptions, modesOf } from "./map-offer";
import { MapBrowser } from "./MapBrowser";

interface Pick {
  readonly map: string;
  /** Null for a map that isn't in the list, until somebody chooses one. */
  readonly mode: string | null;
}

/** Picks maps that become new rounds at the end of the rotation. */
export function AddMaps({ search }: { search: string | undefined }) {
  const { addRounds } = useActions();
  const { mapImage } = useHost();
  const config = useEditor((state) => state.config);
  const [picks, setPicks] = useState<readonly Pick[]>([]);
  const eras = erasOf(config);

  const toggle = (map: string, wanted: string | undefined) => {
    const listed = mapOf(map)?.modes;
    const isFit = wanted !== undefined && (listed === undefined || listed.includes(wanted));
    const mode = isFit ? wanted : (listed?.[0] ?? null);
    const others = picks.filter((pick) => pick.map !== map);
    setPicks(others.length < picks.length ? others : [...picks, { map, mode }]);
  };
  const ready = picks.flatMap(({ map, mode }) => (mode === null ? [] : [{ map, mode }]));
  const waiting = picks.find(({ mode }) => mode === null);

  return (
    <MapBrowser
      title="Add maps"
      eras={eras}
      firstSearch={search}
      picked={picks.map(({ map }) => map)}
      verb="Add"
      onPick={toggle}
      footer={
        <>
          <div className={cx("tray")}>
            {picks.map(({ map, mode }) => {
              const name = nameOf("map", map);
              return (
                <span className={cx("chip")} key={map}>
                  <MapPicture image={mapImage?.(map, "small")} />
                  <b>{name}</b>
                  <Select<string | null>
                    label={`Mode for ${name}`}
                    size="mini"
                    width={300}
                    value={mode}
                    options={modeOptions(modesOf(map, eras))}
                    onChange={(next) =>
                      setPicks(picks.map((pick) => (pick.map === map ? { map, mode: next } : pick)))
                    }
                  />
                  <button
                    type="button"
                    aria-label={`Leave out ${name}`}
                    onClick={() => setPicks(picks.filter((pick) => pick.map !== map))}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </span>
              );
            })}
            {waiting && <p>Choose a mode for {nameOf("map", waiting.map)} first.</p>}
            {picks.length === 0 && (
              <p>Pick one or more maps. Each one becomes a new round at the end of the list.</p>
            )}
          </div>
          <Button
            kind="pri"
            disabled={picks.length === 0 || waiting !== undefined}
            onClick={() => addRounds(ready)}
          >
            {picks.length > 1 ? `Add ${picks.length} maps` : "Add map"}
          </Button>
        </>
      }
    />
  );
}
