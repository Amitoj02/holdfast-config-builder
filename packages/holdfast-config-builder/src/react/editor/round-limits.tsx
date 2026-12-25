import { CLASSES, modeOf, type ClassInfo } from "../../core/data/game";
import { valueOf } from "../../core/read";
import type { ClassLimit, Round } from "../../core/types";
import { list, nameOf, plural } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { Button, cx, Icon, IconButton, Select, Stepper, type SelectHeading } from "../ui";
import { FieldRow, isShared, SharedBy } from "./FieldRow";
import { sideIn } from "./list-words";
import { RuleGroup } from "./round-group";
import { eraOf } from "./round-mode";

const POINTS = "ABCDEFGHIJKLMN".split("");
/** What a list usually needs besides its first class. */
const USUAL = ["ArmyLineInfantry", "ArmyInfantryOfficer", "Surgeon", "NavalSailor", "NavalCaptain"];
/** The classes that most players take, so a new limit for them is high. */
const COMMON = ["ArmyLineInfantry", "NavalSailor"];

/** Class limits, for a round that has some or where somebody has just started a list. */
export function LimitsGroup({ round }: { round: Round }) {
  const { removeRule } = useActions();
  const isStarted = useEditor(({ startedLimits }) => startedLimits.has(round.id));
  const { limits: value } = round.values;
  if (value.state !== "set" && value.state !== "unclear" && !isStarted) return null;
  const limits = valueOf(value) ?? [];
  const points = [...new Set(limits.map(({ point }) => point))].sort();
  const summary =
    limits.length > 0
      ? `${plural(limits.length, "limit")} at spawn ${list(points)}`
      : value.state === "unclear"
        ? "Unknown"
        : "None yet";
  return (
    <RuleGroup
      id="limits"
      field="limits"
      title="Class limits"
      summary={summary}
      onRemove={value.state === "unclear" ? undefined : () => removeRule(round.id, "limits")}
    >
      {value.state === "unclear" ? (
        <FieldRow field="limits" label="At spawn points" value={value} onSetHere={() => {}}>
          {() => null}
        </FieldRow>
      ) : (
        <Limits round={round} limits={limits} points={points} />
      )}
    </RuleGroup>
  );
}

interface LimitsProps {
  round: Round;
  limits: readonly ClassLimit[];
  points: readonly string[];
}

function Limits({ round, limits, points }: LimitsProps) {
  const { setLimits } = useActions();
  const isFrontlines = useEditor(({ config }) => eraOf(config, round)) === "ww1";
  const isSea = modeOf(valueOf(round.values.game_mode) ?? "")?.isSea === true;
  const pool = CLASSES.filter(({ where, frontlinesName }) =>
    isFrontlines ? frontlinesName !== null : where === "both" || where === (isSea ? "sea" : "land"),
  );
  const manyOf = (soldier: string): string => {
    const name = isFrontlines && CLASSES.find(({ id }) => id === soldier)?.frontlinesMany;
    return name || nameOf("class", soldier, "many");
  };

  const add = (point: string, soldier: string, count: number, usedBy: ClassLimit["usedBy"]) =>
    setLimits(
      round.id,
      [...limits, { point, class: soldier, count, usedBy, place: null }],
      `add a limit for ${manyOf(soldier)} at spawn ${point}`,
    );
  // In the order of the file, so that a list stays the same one when its letter changes.
  const inFile = [...new Set(limits.map(({ point }) => point))];
  const free = POINTS.find((point) => !points.includes(point));
  const first = isSea ? "NavalMarine" : isFrontlines ? "Surgeon" : "Rifleman";
  return (
    <>
      <p className={cx("hint")}>
        Spawn points have letters in the game's spawn menu. A list here replaces the classes that
        can spawn at that point.
      </p>
      <SharedBy value={round.values.limits} />
      {points.map((point) => (
        <SpawnPoint
          key={inFile.indexOf(point)}
          {...{ round, limits, point, points, pool, manyOf, add }}
        />
      ))}
      {free !== undefined && (
        <Button icon="plus" isSmall onClick={() => add(free, first, 4, nextUserOf(limits))}>
          {points.length > 0 ? "Add another spawn point" : "Add a class limit"}
        </Button>
      )}
      {points.length > 0 && (
        <p className={cx("hint")}>
          “Used by” is a note for you and goes into the file as a comment. The map decides which
          side spawns where.
        </p>
      )}
    </>
  );
}

/** The side that has no spawn point yet. Nobody can say that next to one without a note. */
function nextUserOf(limits: readonly ClassLimit[]): ClassLimit["usedBy"] {
  const users = new Set(limits.map(({ usedBy }) => usedBy));
  if (users.has(null)) return null;
  return users.has("attackers") && !users.has("defenders") ? "defenders" : "attackers";
}

interface SpawnPointProps extends LimitsProps {
  point: string;
  /** The classes that can be picked. */
  pool: readonly ClassInfo[];
  manyOf(soldier: string): string;
  add(point: string, soldier: string, count: number, usedBy: ClassLimit["usedBy"]): void;
}

function SpawnPoint({ round, limits, point, points, pool, manyOf, add }: SpawnPointProps) {
  const { setLimits } = useActions();
  const here = limits.filter((limit) => limit.point === point);
  const usedBy = here.find((limit) => limit.usedBy !== null)?.usedBy ?? null;
  const live = here.filter(({ count }) => count > 0);
  const [only] = live;
  const rest = pool.filter(({ id }) => !here.some((limit) => limit.class === id));
  const [next] = rest;

  /** Changes every limit of this point, or only one of them. */
  const change = (
    to: Partial<ClassLimit>,
    label: string,
    limit: ClassLimit | null,
    isQuick = false,
  ) => {
    const changed = limits.map((other) =>
      (limit === null ? other.point === point : other === limit) ? { ...other, ...to } : other,
    );
    setLimits(round.id, changed, label, isQuick);
  };

  return (
    <div className={cx("spot")}>
      <div className={cx("say")}>
        At spawn
        <Select
          label="Spawn point"
          value={point}
          options={[point, ...POINTS.filter((other) => !points.includes(other))]
            .sort()
            .map((value) => ({ value, name: value }))}
          onChange={(to) => change({ point: to }, `move limits to spawn ${to}`, null)}
          size="mini"
        />
        used by
        <Select
          label="Who uses it"
          value={usedBy}
          options={[
            ...(usedBy === null ? [{ value: null, name: "not noted" }] : []),
            { value: "attackers", name: `the attackers${sideIn(round, "faction_attacking")}` },
            { value: "defenders", name: `the defenders${sideIn(round, "faction_defending")}` },
          ]}
          onChange={(to) => change({ usedBy: to }, `note who uses spawn ${point}`, null)}
          size="mini"
          width={250}
        />
      </div>
      {here.map((limit, index) => (
        <div key={index} className={cx("say", "lim")}>
          <span>{limit.count ? "allow up to" : "allow"}</span>
          <Stepper
            label={`Limit for ${manyOf(limit.class)} at spawn ${point}`}
            value={limit.count}
            max={250}
            isWaiting={isShared(round.values.limits)}
            onChange={(count, isQuick) =>
              change({ count }, `limit ${manyOf(limit.class)} to ${count}`, limit, isQuick)
            }
          />
          <Select
            label="Class"
            value={limit.class}
            options={classOptions({ pool, here, limit, manyOf, point })}
            onChange={(to) =>
              change({ class: to }, `limit for ${manyOf(to)} at spawn ${point}`, limit)
            }
            size="mini"
            width={270}
            hasSearch
          />
          <IconButton
            icon="close"
            kind="ghost"
            isSmall
            label={`Remove the limit for ${manyOf(limit.class)} at spawn ${point}`}
            onClick={() =>
              setLimits(
                round.id,
                limits.filter((other) => other !== limit),
                `remove ${manyOf(limit.class)} at spawn ${point}`,
              )
            }
          />
        </div>
      ))}
      {only && live.length === 1 && (
        <div className={cx("tip")}>
          <Icon name="warn" size={16} />
          <p>
            <b>
              Only {manyOf(only.class)} can spawn at {point} now.
            </b>{" "}
            Add the other classes you want there.
          </p>
          <span>
            {USUAL.filter((id) => rest.some((soldier) => soldier.id === id))
              .slice(0, 3)
              .map((id) => (
                <Button
                  key={id}
                  icon="plus"
                  isSmall
                  onClick={() => add(point, id, COMMON.includes(id) ? 100 : 4, usedBy)}
                >
                  {manyOf(id)}
                </Button>
              ))}
          </span>
        </div>
      )}
      {live.length !== 1 && next && (
        <Button icon="plus" kind="ghost" isSmall onClick={() => add(point, next.id, 100, usedBy)}>
          Add a class at {point}
        </Button>
      )}
    </div>
  );
}

interface ClassOptions extends Pick<SpawnPointProps, "pool" | "manyOf" | "point"> {
  here: readonly ClassLimit[];
  limit: ClassLimit;
}

function classOptions({ pool, here, limit, manyOf, point }: ClassOptions) {
  const isListed = (id: string) => here.some((other) => other.class === id);
  const isOdd = !pool.some(({ id }) => id === limit.class);
  const isLand = pool.some(({ id }) => id === "Rifleman");
  const later: SelectHeading = { heading: "Not available yet" };
  return [
    ...(isOdd
      ? [{ value: limit.class, name: manyOf(limit.class), about: "As written in the file" }]
      : []),
    ...pool.map(({ id }) => ({
      value: id,
      name: manyOf(id),
      off: id !== limit.class && isListed(id) && `Already listed at ${point}`,
    })),
    ...(isLand
      ? [
          later,
          {
            value: "",
            name: "Artillery crews",
            off: "Merged into one class in 5.00. Its config name is not published.",
          },
        ]
      : []),
  ];
}
