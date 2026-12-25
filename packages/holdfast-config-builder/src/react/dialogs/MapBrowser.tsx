import { useMemo, useRef, useState, type ReactNode } from "react";

import { MAP_KINDS, type Era, type MapInfo, type MapKind } from "../../core/data/game";
import { list, nameOf, plural } from "../../core/words";
import { useActions, useEditor, useHost } from "../state/context";
import { cx, Dialog, Icon, MapPicture, SearchField } from "../ui";
import { ERA_NAMES, isIn, mapsLike, otherMapIn } from "./map-offer";
import { ModeList, ModeSelect } from "./MapModes";

/** With a search that leaves no more than these, maps that don't fit the mode are shown at once. */
const FEW = 8;

interface MapBrowserProps {
  title: string;
  eras: readonly Era[];
  /** What the mode and the search field say at first. */
  firstMode?: string | undefined;
  firstSearch?: string | undefined;
  picked: readonly string[];
  /** The map that the round has already. */
  current?: string | undefined;
  /** What picking a map does with it. */
  verb: "Add" | "Use";
  /** `mode` is the one to use it in, when somebody chose one. */
  onPick(map: string, mode: string | undefined): void;
  footer: ReactNode;
}

/** All maps with their pictures, to start with a mode or with a map. */
export function MapBrowser(props: MapBrowserProps) {
  const { title, eras, firstMode, firstSearch = "", picked, current, verb, onPick, footer } = props;
  const { closeDialog } = useActions();
  const isNarrow = useEditor(({ size }) => size === "narrow");
  const [search, setSearch] = useState(firstSearch);
  const [mode, setMode] = useState<string | null>(firstMode ?? null);
  const [isRestOpen, setIsRestOpen] = useState(false);

  const found = useMemo(() => mapsLike(search), [search]);
  const here = found.filter(isIn(eras));
  const fits = here.filter(({ modes }) => mode === null || modes.includes(mode));
  const rest = here.filter((map) => !fits.includes(map));
  const other = otherMapIn(search);
  const modeName = mode === null ? "" : nameOf("mode", mode);

  const box = useRef<HTMLDivElement>(null);
  const chooseMode = (next: string | null) => {
    setMode(next);
    setIsRestOpen(false);
    if (box.current) box.current.scrollTop = 0;
  };

  const tile = (map: MapInfo, isOff = false) => (
    <Tile
      key={map.id}
      map={map}
      isOn={picked.includes(map.id)}
      isOff={isOff}
      isCurrent={map.id === current && picked.length === 0}
      verb={verb}
      onPick={(wanted = mode ?? undefined) => onPick(map.id, wanted)}
    />
  );
  return (
    <Dialog
      className={cx("maps")}
      title={title}
      onClose={closeDialog}
      head={
        <SearchField
          label="Search maps"
          placeholder="Search maps"
          isFirst
          value={search}
          onChange={setSearch}
        />
      }
      footer={footer}
    >
      {isNarrow ? (
        <ModeSelect eras={eras} mode={mode} onChange={chooseMode} />
      ) : (
        <ModeList eras={eras} mode={mode} onChange={chooseMode} />
      )}
      <div className={cx("tiles")} ref={box}>
        {(Object.keys(MAP_KINDS) as MapKind[]).map((kind) => {
          const maps = fits.filter((map) => map.kind === kind);
          return (
            maps.length > 0 && (
              <section key={kind}>
                <h3>{MAP_KINDS[kind]}</h3>
                <div className={cx("tg")}>{maps.map((map) => tile(map))}</div>
              </section>
            )
          );
        })}
        {fits.length === 0 && (
          <p className={cx("none")}>
            No map matches “{search.trim()}”{modeName && ` in ${modeName}`}.{" "}
            <button
              type="button"
              className={cx("lnk")}
              onClick={() => {
                setSearch("");
                chooseMode(null);
              }}
            >
              Show every map
            </button>
          </p>
        )}
        {here.length === 0 && found.length > 0 && (
          <p className={cx("hint")}>
            {nameSome(found)} {found.length === 1 ? "needs" : "need"} the whole server set to{" "}
            {ERA_NAMES[found[0]!.era]}.
          </p>
        )}
        {rest.length > 0 && (
          <Rest
            count={rest.length}
            mode={modeName}
            isFew={search.trim() !== "" && rest.length <= FEW}
            isOpen={isRestOpen}
            onToggle={() => setIsRestOpen(!isRestOpen)}
          >
            {rest.map((map) => tile(map, true))}
          </Rest>
        )}
        {other !== undefined && (
          <p className={cx("hint")}>
            {found.length === 0 &&
              "Is it another map? Any name works, but the builder can't tell which modes fit. "}
            <button
              type="button"
              className={cx("lnk")}
              onClick={() => onPick(other, mode ?? undefined)}
            >
              {verb} “{other}” as written
            </button>
          </p>
        )}
        <p className={cx("hint", "art")}>
          The pictures are illustrations of each map's kind of terrain, not screenshots.
        </p>
      </div>
    </Dialog>
  );
}

function nameSome(maps: readonly MapInfo[]): string {
  const names = maps.map(({ name }) => name);
  return list(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names);
}

interface TileProps {
  map: MapInfo;
  isOn: boolean;
  /** Not listed for the mode that is chosen. */
  isOff: boolean;
  isCurrent: boolean;
  verb: "Add" | "Use";
  onPick(mode?: string): void;
}

function Tile({ map, isOn, isOff, isCurrent, verb, onPick }: TileProps) {
  const { mapImage } = useHost();
  const names = map.modes.map((mode) => nameOf("mode", mode));
  const usual = map.modes[0];
  const about = isCurrent
    ? "This round now"
    : isOff
      ? `Listed for ${list(names.map((name) => name.replace("Army ", "")))}`
      : names.length > 2
        ? plural(names.length, "mode")
        : names.join(", ");
  return (
    <div className={cx("tile", isOn && "on", isOff && "off")}>
      <button
        type="button"
        className={cx("tile-b")}
        aria-pressed={isOn}
        disabled={isOff || isCurrent}
        onClick={() => onPick()}
      >
        <MapPicture image={mapImage?.(map.id, "small")} />
        <span className={cx("tile-c")}>{isOn && <Icon name="check" size={16} />}</span>
        <b>{map.name}</b>
        <small>{about}</small>
      </button>
      {isOff && usual !== undefined && (
        <button type="button" className={cx("lnk")} onClick={() => onPick(usual)}>
          {verb} as {nameOf("mode", usual)}
        </button>
      )}
    </div>
  );
}

interface RestProps {
  count: number;
  mode: string;
  /** Nothing to open: there are only a few of them, and somebody has searched for them. */
  isFew: boolean;
  isOpen: boolean;
  onToggle(): void;
  children: ReactNode;
}

/** The maps that aren't listed for the mode, and why they can't be picked for it. */
function Rest({ count, mode, isFew, isOpen, onToggle, children }: RestProps) {
  const [these, they, it] =
    count === 1 ? ["it", "It", "it in a mode it is"] : ["these", "They", "them in a mode they are"];
  return (
    <section className={cx("rest")}>
      {isFew ? (
        <h3>Not listed for {mode}</h3>
      ) : (
        <button type="button" className={cx("lnk")} aria-expanded={isOpen} onClick={onToggle}>
          {isOpen ? "Hide" : "Show"} {plural(count, "map")} not listed for {mode}
        </button>
      )}
      {(isFew || isOpen) && (
        <>
          <p className={cx("hint")}>
            Holdfast's own map list doesn't pair {these} with {mode}. {they} could load without
            working objectives or spawn points, so use {it} listed for.
          </p>
          <div className={cx("tg")}>{children}</div>
        </>
      )}
    </section>
  );
}
