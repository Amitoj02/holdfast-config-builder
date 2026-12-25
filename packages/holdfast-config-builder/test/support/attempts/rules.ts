/** The controls of one round. */
import { SIDES } from "../../../src/core/data/game";
import {
  addRule,
  removeRule,
  setHere,
  setLimits,
  setRange,
  setRule,
  setShips,
  swapSides,
  type ExtraRule,
  type SimpleRoundField,
} from "../../../src/core/edit/rules";
import { ROUND_FIELDS, type FieldInfo } from "../../../src/core/fields";
import { readConfig, valueOf } from "../../../src/core/read";
import type {
  ClassLimit,
  Config,
  Doc,
  EditResult,
  Place,
  PlayerRange,
  Round,
  RoundField,
  SharedChoice,
  ShipLine,
  Value,
} from "../../../src/core/types";
import { nameOf, nounOf, sayPlayers } from "../../../src/core/words";
import { fileFor } from "../configs";
import { inManner } from "../text";
import {
  changeOf,
  failing,
  hasNoLine,
  isAdded,
  isLocked,
  isReplaced,
  roundOf,
  settingsOf,
  sharedIn,
  sharedPlace,
  valueIn,
  wordsFor,
  type Attempt,
} from "./attempt";

export function* ruleAttempts(config: Config, round: Round): Generator<Attempt> {
  for (const info of ROUND_FIELDS) {
    if (info.kind === "population" || info.kind === "ships" || info.kind === "limits") continue;
    const field = info.id as SimpleRoundField;
    yield* valueAttempts(config, round.id, info, (doc, value, shared) =>
      setRule(doc, round.id, field, value as never, shared),
    );
  }
  yield* emptyName(round);
  yield* swaps(round);
  yield* ranges(config, round);
  yield* limits(config, round);
  yield* ships(config, round);
  yield* settingHere(round);
  yield* extraRules(config, round);
}

// ── One value ──

/** Values that a control can give to its setting, without the one that it has. */
function otherValues(config: Config, round: string | null, { id, kind }: FieldInfo): unknown[] {
  const now = valueOf(valueIn(config, round, id));
  const all = (): readonly unknown[] => {
    if (kind === "number") return typeof now === "number" ? [now + 1, -1, 0] : [7];
    if (kind === "switch") return [true, false];
    if (kind === "text") return ["Another name #2 // north"];
    if (id === "map_name") return ["Linburg", "RandomWaters"];
    if (id === "game_mode") return ["ArmySiege", "ArmyBattlefield"];
    if (id === "server_region") return ["usawest"];
    if (id === "network_broadcast_mode") return ["Competitive", "Standard"];
    // With the side of the other team, the two swap. That has attempts of its own.
    const other = id === "faction_attacking" ? "faction_defending" : "faction_attacking";
    const taken = valueOf(valueIn(config, round, other));
    return SIDES.map((side) => side.id).filter((side) => side !== taken);
  };
  return all().filter((value) => value !== now);
}

/** A setting that has one value on one line, in a round or for the whole server. */
export function* valueAttempts(
  config: Config,
  round: string | null,
  info: FieldInfo,
  set: (doc: Doc, value: unknown, shared?: SharedChoice) => EditResult,
): Generator<Attempt> {
  const { id: field, kind } = info;
  const about = { control: field, round, settings: [field], fields: [field] };
  const value = valueIn(config, round, field);
  const old = value.state === "set" ? value : undefined;
  if (old) yield { ...about, run: (doc) => set(doc, old.value), expects: "same" };

  const isName = kind === "choice" || kind === "switch";
  for (const next of otherValues(config, round, info)) {
    /** A name that nobody knows is as good as one that is spelled right. */
    const written = (raw: string, was: unknown, value: unknown) =>
      isName && raw !== String(was) ? inManner(raw, String(value)) : String(value);
    const now = old && written(old.raw, old.value, next);
    const hasWayBack = now !== undefined && written(now, next, old!.value) === old!.raw;
    const words = wordsFor(config, field, next);
    const where = (place: string) => (round === null ? "" : ` ${place}`);
    yield {
      ...about,
      run: (doc, shared) => set(doc, next, shared),
      expects: isLocked(value) ? "refused" : "done",
      asks: sharedIn(value),
      label: (place) =>
        words === "on" || words === "off"
          ? `turn ${words} ${nounOf(field)}${where(place)}`
          : `set ${nounOf(field)} to ${words}${where(place)}`,
      says: (done) => changeOf(done, round, field),
      check: ({ after, difference }) =>
        failing([
          ["reads back as the new value", valueOf(valueIn(after, round, field)) === next],
          [
            "changes only its own value",
            old
              ? isReplaced(difference, (raw) => written(raw, old.value, next))
              : isAdded(difference, [`${field} ${String(next)}`]),
          ],
        ]),
      ...(hasWayBack && { back: (doc, shared) => set(doc, old!.value, shared) }),
    };
  }
}

/** Without a text, the line of the name for players leaves. */
function* emptyName({ id, values }: Round): Generator<Attempt> {
  const field = "map_name_override";
  const value = values[field];
  yield {
    control: field,
    round: id,
    run: (doc, shared) => setRule(doc, id, field, " ", shared),
    expects: isLocked(value) ? "refused" : value.state === "set" ? "done" : "same",
    asks: sharedIn(value),
    settings: [field],
    fields: [field],
    label: (where) => `set name shown to players to not set ${where}`,
    says: (done) => changeOf(done, id, field),
    check: ({ after, difference: { gone, fresh } }) =>
      failing([
        ["is not set anymore", hasNoLine(after, id, field)],
        ["takes only its own line", gone.length === 1 && fresh.length === 0],
      ]),
  };
}

function* swaps({ id, values }: Round): Generator<Attempt> {
  const { faction_attacking: attackers, faction_defending: defenders } = values;
  const fields = ["faction_attacking", "faction_defending"] as const;
  const about = { control: "swap sides", round: id, settings: fields, fields };
  if (attackers.state !== "set" || defenders.state !== "set") {
    yield { ...about, run: (doc, shared) => swapSides(doc, id, shared), expects: "refused" };
    return;
  }
  const [attacker, defender] = [attackers.value, defenders.value];
  const isSame = attacker === defender;
  const written = (raw: string, was: string, value: string) =>
    raw === was ? value : inManner(raw, value);
  const comesBack = (raw: string, own: string, other: string) =>
    written(written(raw, own, other), other, own) === raw;
  const swap: Omit<Attempt, "run"> = {
    ...about,
    expects: isSame ? "same" : "done",
    asks:
      [...new Set([attackers.shared, defenders.shared])].filter((file) => file !== null).join() ||
      null,
    label: (where) => `swap sides ${where}`,
    says: () => `Sides swapped, so ${nameOf("side", defender)} attack`,
    check: ({ after }) => {
      const now = roundOf(after, id).values;
      return failing([
        ["swaps the attackers", valueOf(now.faction_attacking) === defender],
        ["swaps the defenders", valueOf(now.faction_defending) === attacker],
      ]);
    },
    ...(comesBack(attackers.raw, attacker, defender) &&
      comesBack(defenders.raw, defender, attacker) && {
        back: (doc, shared) => swapSides(doc, id, shared),
      }),
  };
  yield { ...swap, run: (doc, shared) => swapSides(doc, id, shared) };
  if (isSame) return;
  yield { ...swap, run: (doc, shared) => setRule(doc, id, fields[0], defender, shared) };
  yield { ...swap, run: (doc, shared) => setRule(doc, id, fields[1], attacker, shared) };
}

// ── Player ranges ──

const RANGES: Readonly<Record<PlayerRange, string>> = {
  verylow: "first",
  low: "second",
  medium: "third",
  high: "fourth",
};

function* ranges(config: Config, round: Round): Generator<Attempt> {
  const { id, imports, lines, values } = round;
  const now = valueOf(values.population) ?? {};
  const { entry, files } = config.doc.files;
  const names = files.map(({ name }) => name);
  const isMissing = imports.some((path) => fileFor(path, names) === undefined);

  for (const range of Object.keys(RANGES) as PlayerRange[]) {
    const setting = `population_${range}_playable`;
    const line = lines.find(
      ({ content }) => content.kind === "setting" && content.key.toLowerCase() === setting,
    );
    const isHidden = isMissing && now[range] === undefined;
    for (const isOn of [true, false]) {
      const next = { ...now, [range]: isOn };
      const written = (raw: string) => inManner(raw, String(isOn));
      const raw = line?.content.value ?? "";
      yield {
        control: setting,
        round: id,
        run: (doc, shared) => setRange(doc, id, range, isOn, shared),
        expects:
          isLocked(values.population) || isHidden
            ? "refused"
            : now[range] === isOn
              ? "same"
              : "done",
        asks: line && line.file !== entry ? line.file : null,
        settings: [setting],
        fields: ["population"],
        label: (where, who) => {
          const readers = config.rounds.filter(({ lines }) =>
            lines.some(({ file }) => file !== entry && file === line?.file),
          );
          const about = who.endsWith(" rounds") ? readers.map(({ values }) => values) : [values];
          const [players = "unknown", ...others] = new Set(
            about.map(({ population }) =>
              sayPlayers({ ...valueOf(population), [range]: isOn }, config),
            ),
          );
          if (players === "unknown" || others.length > 0) {
            return `turn ${isOn ? "on" : "off"} the ${RANGES[range]} player range ${where}`;
          }
          return players === "never"
            ? `run ${who} at no player count`
            : `run ${who} with ${players}`;
        },
        check: ({ after, how, label, difference }) => {
          const read = valueOf(roundOf(after, id).values.population) ?? {};
          const said = sayPlayers(next, after);
          const named = after.rounds.filter((other) =>
            how === "everywhere"
              ? other.lines.some(({ file }) => file === line?.file)
              : other.id === id,
          );
          return failing([
            [
              "reads back as the new value",
              (Object.keys(RANGES) as PlayerRange[]).every((each) => read[each] === next[each]),
            ],
            [
              "is true for every round that the label is about",
              !label.startsWith("run ") ||
                named.every(
                  ({ values }) => sayPlayers(valueOf(values.population) ?? {}, after) === said,
                ),
            ],
            [
              "changes only its own value",
              line ? isReplaced(difference, written) : isAdded(difference, [`${setting} ${isOn}`]),
            ],
          ]);
        },
        ...(inManner(written(raw), String(!isOn)) === raw && {
          back: (doc, shared) => setRange(doc, id, range, !isOn, shared),
        }),
      };
    }
  }
}

// ── Lists ──

/**
 * Whether a round reads the same file twice. Its own copy would have each entry of a list twice, so
 * the second ones leave with an edit, and other lines than the edited one are different.
 */
function readsTwice({ doc }: Config, { imports }: Round): boolean {
  const names = doc.files.files.map(({ name }) => name);
  return new Set(imports.map((path) => fileFor(path, names))).size < imports.length;
}

/** The place that a new line comes behind: if possible one in the main file. */
function lastOf(config: Config, places: readonly (Place | null)[]): Place | null {
  return (
    places.findLast((place) => place?.file === config.doc.files.entry) ?? places.at(-1) ?? null
  );
}

const sameText = <T>(one: readonly T[], other: readonly T[], textOf: (entry: T) => string) =>
  one.map(textOf).sort().join("\n") === other.map(textOf).sort().join("\n");

const limitText = ({ point, class: soldier, count }: ClassLimit) => `${point} ${soldier} ${count}`;

function* limits(config: Config, round: Round): Generator<Attempt> {
  const { id, values } = round;
  const isTwice = readsTwice(config, round);
  const now = valueOf(values.limits) ?? [];
  const read = (doc: Config) => valueOf(roundOf(doc, id).values.limits) ?? [];
  /** `places` are the lines that change, or the one that a new line comes behind. */
  const change = (
    next: readonly ClassLimit[],
    places: readonly (Place | null)[],
    more: Partial<Attempt> = {},
  ): Attempt => ({
    control: "spawn_override",
    round: id,
    settings: ["spawn_override"],
    fields: ["limits"],
    run: (doc, shared) => setLimits(doc, id, next, "change a limit", shared),
    expects: isLocked(values.limits) ? "refused" : "done",
    asks: sharedPlace(config, places),
    label: (where) => `change a limit ${where}`,
    ...more,
    ...(isTwice && { back: undefined }),
    check: (done) => [
      ...failing([["reads back as the new list", sameText(read(done.after), next, limitText)]]),
      ...(isTwice && done.how === "here" ? [] : (more.check?.(done) ?? [])),
    ],
  });

  for (const [at, limit] of now.entries()) {
    const { point, class: soldier, count, usedBy, place } = limit;
    const isPlain = values.limits.state === "set" && isLastWord(values.limits, at, String(count));
    yield change(now.with(at, { ...limit, count: count + 1 }), [place], {
      check: ({ difference }) =>
        failing([
          [
            "changes only the number on its line",
            isReplaced(difference, (raw) => raw.replace(/[^ \t]+$/, String(count + 1))),
          ],
        ]),
      ...(isPlain && {
        back: (doc, shared) => {
          const list = read(readConfig(doc));
          return setLimits(doc, id, list.with(at, { ...list[at]!, count }), "go back", shared);
        },
      }),
    });

    const other = soldier === "Hussar" ? "Dragoon" : "Hussar";
    yield change(now.with(at, { ...limit, class: other }), [place], {
      check: ({ difference: { gone, fresh } }) =>
        failing([["changes only its own line", gone.length === 1 && fresh.length === 1]]),
    });

    yield change(now.toSpliced(at, 1), [place], {
      check: ({ difference: { gone, fresh } }) => {
        const lines = gone.filter(({ text }) => !text.trim().startsWith("#"));
        return failing([["takes only its own line", lines.length === 1 && fresh.length === 0]]);
      },
    });

    const here = now.filter((each) => each.point === point);
    const added = { ...limit, class: "Carpenter", count: 3, place: null };
    const above = lastOf(
      config,
      here.map((each) => each.place),
    );
    yield change([...now, added], [above], {
      check: ({ difference }) =>
        failing([
          ["adds only its own line", isAdded(difference, [`spawn_override ${point} Carpenter 3`])],
        ]),
    });

    if (here[0] !== limit) continue;
    const user = usedBy === "attackers" ? "defenders" : "attackers";
    yield change(
      now.map((each) => (each.point === point ? { ...each, usedBy: user } : each)),
      [place],
      {
        // A person may have written the comment that says it, and then it stays.
        expects: isLocked(values.limits) ? "refused" : "done or refused",
        check: ({ after }) => {
          const users = read(after).filter((each) => each.point === point);
          return failing([
            ["reads back as the new user", users.every((each) => each.usedBy === user)],
          ]);
        },
      },
    );
  }

  const first = { point: "Q", class: "Guard", count: 5, usedBy: "attackers", place: null } as const;
  const last = lastOf(
    config,
    now.map(({ place }) => place),
  );
  yield change([...now, first], [last], {
    check: ({ after, difference }) =>
      failing([
        [
          "says who uses it",
          read(after).find(({ point }) => point === "Q")?.usedBy === "attackers",
        ],
        [
          "adds only its own lines",
          isAdded(difference, ["# Spawn Q: attackers", "spawn_override Q Guard 5"]),
        ],
      ]),
  });
}

/** Whether the number of an entry is written as the builder writes it, and not as `007`. */
function isLastWord(
  { raw }: Extract<Value<unknown>, { state: "set" }>,
  line: number,
  word: string,
) {
  const words = raw
    .split("\n")
    .at(line)
    ?.split(/[ \t]+/);
  return words?.at(-1) === word;
}

const shipText = ({ ship, count, side, color }: ShipLine) => `${ship} ${count} ${side} ${color}`;

function* ships(config: Config, round: Round): Generator<Attempt> {
  const { id, values } = round;
  const isTwice = readsTwice(config, round);
  const value = values.ships;
  const now = valueOf(value) ?? [];
  const change = (
    next: readonly ShipLine[],
    places: readonly (Place | null)[],
    more: Partial<Attempt> = {},
  ): Attempt => ({
    control: "ships_spawn",
    round: id,
    settings: ["ships_preset", "ships_spawn"],
    fields: ["ships"],
    run: (doc, shared) => setShips(doc, id, next, shared),
    expects: isLocked(value) ? "refused" : "done",
    asks: sharedPlace(config, places),
    ...more,
    ...(isTwice && { back: undefined }),
    check: (done) => {
      const read = valueOf(roundOf(done.after, id).values.ships) ?? [];
      return [
        ...failing([["reads back as the new list", sameText(read, next, shipText)]]),
        ...(isTwice && done.how === "here" ? [] : (more.check?.(done) ?? [])),
      ];
    },
  });
  const sayCount =
    ({ ship, side }: ShipLine, count: number) =>
    (where: string) =>
      `set ${count} ${nameOf("ship", ship)}${count === 1 ? "" : "s"} for ${nameOf("side", side)} ${where}`;

  for (const [at, ship] of now.entries()) {
    const { count, place } = ship;
    yield change(now.with(at, { ...ship, count: count + 1 }), [place], {
      label: sayCount(ship, count + 1),
      check: ({ difference }) =>
        failing([
          [
            "changes only the number on its line",
            isReplaced(difference, (raw) =>
              raw.replace(/^([^ \t]+[ \t]+)[^ \t]+/, `$1${count + 1}`),
            ),
          ],
        ]),
      back: (doc, shared) => {
        const list = valueOf(roundOf(readConfig(doc), id).values.ships) ?? [];
        return setShips(doc, id, list.with(at, { ...list[at]!, count }), shared);
      },
    });
    yield change(now.toSpliced(at, 1), [place], {
      label: (where) => `change the ships ${where}`,
      check: ({ after, difference: { gone, fresh } }) => {
        const lines = gone.filter(({ text }) => !/^[ \t]*ships_preset/i.test(text));
        const isEmpty = roundOf(after, id).values.ships.state === "unset";
        return failing([
          ["takes only its own line", lines.length === 1 && fresh.length === 0],
          [
            "takes the preset with the last ship",
            (gone.length > 1 || isEmpty) === (now.length === 1),
          ],
        ]);
      },
    });
  }

  const added = { ship: "Rocketboat", count: 1, side: "French", color: 4, place: null };
  const last = lastOf(config, value.state === "set" ? value.places : []);
  const line = "ships_spawn Rocketboat 1 French 4";
  yield change([...now, added], [last], {
    label: sayCount(added, 1),
    check: ({ difference }) =>
      failing([
        [
          "adds only its own lines",
          isAdded(difference, value.state === "set" ? [line] : ["ships_preset 37", line]),
        ],
      ]),
  });
}

// ── Rules that the round doesn't have ──

function* settingHere({ id, values }: Round): Generator<Attempt> {
  for (const { id: field, settings } of ROUND_FIELDS) {
    const value = values[field];
    yield {
      control: `set here: ${field}`,
      round: id,
      run: (doc) => setHere(doc, id, field),
      // Refused as well when the mode doesn't use it. Nobody can say which map a round starts with.
      expects: isLocked(value)
        ? "refused"
        : value.state === "set" || field === "map_name" || field === "game_mode"
          ? "same"
          : "done or refused",
      settings,
      fields: [field],
      check: ({ after, difference: { gone } }) =>
        failing([
          ["is set afterwards", roundOf(after, id).values[field].state === "set"],
          ["only adds lines", gone.length === 0],
        ]),
    };
  }
}

const EXTRA: Readonly<Record<ExtraRule, { name: string; fields: readonly RoundField[] }>> = {
  limits: { name: "", fields: ["limits"] },
  sappers: {
    name: "sapper supplies",
    fields: ["sappers_attacking_starting_materials", "sappers_defending_starting_materials"],
  },
  melee: { name: "melee only", fields: ["melee_weapons_only"] },
  label: { name: "a name for players", fields: ["map_name_override"] },
};

function* extraRules(config: Config, { id, values }: Round): Generator<Attempt> {
  for (const rule of ["limits", "sappers", "melee", "label"] as const) {
    const { name, fields } = EXTRA[rule];
    const states = fields.map((field) => values[field].state);
    const locked = fields.some((field) => isLocked(values[field]));
    const places = fields.flatMap((field) => {
      const value = values[field];
      return value.state === "set" ? value.places : [];
    });
    const about = { round: id, settings: settingsOf(fields), fields };
    // The name for players starts as the name of the map, so without a map there is none.
    const isRefused = locked || (rule === "label" && !valueOf(values.map_name));
    const isNew = !isRefused && states.every((state) => state === "unset");
    yield {
      ...about,
      control: `add rule: ${rule}`,
      run: (doc) => addRule(doc, id, rule),
      expects: rule === "limits" ? "same" : isRefused ? "refused" : isNew ? "done" : "done or same",
      label: (_, who) => `add ${name} to ${who}`,
      check: ({ after, difference: { gone } }) =>
        failing([
          [
            "is set afterwards",
            fields.every((field) => roundOf(after, id).values[field].state === "set"),
          ],
          ["only adds lines", gone.length === 0],
        ]),
      ...(isNew && { back: (doc) => removeRule(doc, id, rule) }),
    };
    yield {
      ...about,
      control: `remove rule: ${rule}`,
      run: (doc, shared) => removeRule(doc, id, rule, shared),
      expects: locked ? "refused" : places.length > 0 ? "done" : "same",
      asks: sharedPlace(config, places),
      label: (where) => `remove a rule ${where.replace("in ", "from ")}`,
      check: ({ after, difference: { fresh } }) =>
        failing([
          ["isn't set afterwards", fields.every((field) => hasNoLine(after, id, field))],
          ["only takes lines away", fresh.length === 0],
        ]),
    };
  }
}
