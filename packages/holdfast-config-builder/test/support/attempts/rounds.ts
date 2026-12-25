/** Edits of whole rounds: another map or mode, the order of the rotation, and copied rules. */
import { MAP_KINDS, mapOf, MAPS, MODES } from "../../../src/core/data/game";
import {
  addRounds,
  applyChange,
  COPYABLE_RULES,
  copyRules,
  duplicateRound,
  moveRound,
  planChange,
  planCopy,
  removeRound,
} from "../../../src/core/edit/rounds";
import { MODE_RULES, NAMED_FIELDS } from "../../../src/core/fields";
import { valueOf } from "../../../src/core/read";
import type { Config, PlayerRange, Round, RoundField, Value } from "../../../src/core/types";
import { isUsed, labelOf, nameOf, plural } from "../../../src/core/words";
import {
  contentOf,
  failing,
  isLocked,
  roundOf,
  settingsOf,
  sharedIn,
  wordsFor,
  type Attempt,
} from "./attempt";

export function* roundAttempts(config: Config, round: Round): Generator<Attempt> {
  yield* otherMapsAndModes(config, round);
  yield* moves(config, round);
  yield* duplicate(config, round);
  yield* remove(config, round);
  yield* copies(config, round);
}

const titleOf = ({ number, values }: Round) => {
  const map = valueOf(values.map_name);
  return map === undefined ? `round ${number}` : nameOf("map", map);
};

// ── Another map or mode ──

/** One map of each kind, and one that nobody knows. */
const SOME_MAPS = [
  ...Object.keys(MAP_KINDS).map((kind) => MAPS.find((map) => map.kind === kind)!.id),
  "SomeModMap",
];
const MODE_FIELDS = [...NAMED_FIELDS, ...MODE_RULES.flatMap(({ fields }) => fields)];
const MODE_SETTINGS = settingsOf(MODE_FIELDS);

function* otherMapsAndModes(config: Config, round: Round): Generator<Attempt> {
  const { map_name, game_mode } = round.values;
  const [map, mode] = [valueOf(map_name), valueOf(game_mode)];
  const modes = mapOf(map ?? "")?.modes ?? MODES.map(({ id }) => id);
  yield { ...otherMode(config, round, { map, mode }), expects: "same" };
  for (const next of modes) if (next !== mode) yield otherMode(config, round, { mode: next });
  for (const next of SOME_MAPS) if (next !== map) yield otherMode(config, round, { map: next });
}

function otherMode(
  config: Config,
  round: Round,
  to: { map?: string | undefined; mode?: string | undefined },
): Attempt {
  const { id, values } = round;
  const goal = {
    ...(to.map !== undefined && { map: to.map }),
    ...(to.mode !== undefined && { mode: to.mode }),
  };
  const plan = planChange(config.doc, id, goal);
  const changed = NAMED_FIELDS.filter((field) =>
    plan.changes.some(([name]) => name === labelOf(field)),
  );
  const files = changed.map((field) => sharedIn(values[field])).filter((file) => file !== null);
  const asks = files.length > 0 ? [...new Set(files)].join() : null;
  const [map, mode] = [valueOf(values.map_name), valueOf(values.game_mode)];
  return {
    control: to.map === undefined || to.mode !== undefined ? "another mode" : "another map",
    round: id,
    run: (doc, shared) => applyChange(doc, id, goal, shared),
    expects: changed.some((field) => isLocked(values[field])) ? "refused" : "done",
    asks,
    settings: MODE_SETTINGS,
    fields: MODE_FIELDS,
    label: (where) =>
      to.map === undefined
        ? `set mode to ${nameOf("mode", to.mode!)} ${where}`
        : `change ${titleOf(round)} to ${nameOf("map", to.map)}${asks ? ` ${where}` : ""}`,
    check: ({ before, after }) => {
      const now = roundOf(after, id).values;
      const said = (which: Config, field: RoundField, value: Value<unknown>) =>
        value.state === "set" ? wordsFor(which, field, value.value) : "not set";
      const named = new Map(plan.changes.map(([name, ...rest]) => [name, rest]));
      const own = after.lines.get(after.doc.files.entry)!;
      const { start, end } = roundOf(after, id);
      const settings = new Set(
        own.slice(start, end).map(({ kind, key }) => kind === "setting" && key.toLowerCase()),
      );
      return failing([
        ["has the new map", to.map === undefined || valueOf(now.map_name) === to.map],
        ["has the mode of the plan", (valueOf(now.game_mode) ?? "") === plan.mode],
        [
          "does what the plan says and nothing else",
          NAMED_FIELDS.every((field) => {
            const [from, now] = named.get(labelOf(field)) ?? [];
            const [old, next] = [before, after].map((which) =>
              said(which, field, roundOf(which, id).values[field]),
            );
            return from === undefined ? old === next : from === old && now === next;
          }),
        ],
        [
          "adds the rules of the plan",
          MODE_RULES.every(
            ({ label, fields }) =>
              !named.has(label) || fields.some((field) => now[field].state === "set"),
          ),
        ],
        [
          "sets aside the rules of the plan",
          MODE_RULES.every(
            ({ label, fields }) =>
              !plan.aside.includes(label) ||
              settingsOf(fields.filter((field) => sharedIn(values[field]) === null)).every(
                (setting) => !settings.has(setting),
              ),
          ),
        ],
      ]);
    },
    // The old map brings its mode with it.
    ...(map !== undefined &&
      mode !== undefined && {
        back: (doc, shared) =>
          applyChange(doc, id, to.mode === undefined ? { map } : { map, mode }, shared),
      }),
  };
}

// ── The rotation ──

const textOf = ({ lines }: Round) =>
  lines.map(({ content: { text } }) => text.replace("\uFEFF", "")).join("\n");

function* moves(config: Config, round: Round): Generator<Attempt> {
  const { id, number } = round;
  const texts = config.rounds.map(textOf);
  for (let to = 1; to <= config.rounds.length; to++) {
    const order = texts.toSpliced(number - 1, 1).toSpliced(to - 1, 0, texts[number - 1]!);
    yield {
      control: "move",
      round: id,
      run: (doc) => moveRound(doc, id, to),
      expects: to === number ? "same" : "done",
      settings: [],
      fields: [],
      label: () => `move ${titleOf(round)} to position ${to}`,
      check: ({ after, touched }) =>
        failing([
          ["names the round as touched", touched.join() === id],
          ["has the new place", after.rounds[to - 1]?.id === id],
          ["keeps the others in order", after.rounds.map(textOf).join() === order.join()],
        ]),
      back: (doc) => moveRound(doc, id, number),
      isAboutRounds: true,
    };
  }
}

function* duplicate(config: Config, round: Round): Generator<Attempt> {
  const { id, number } = round;
  yield {
    control: "duplicate",
    round: id,
    run: (doc) => duplicateRound(doc, id),
    expects: "done",
    settings: [],
    fields: [],
    label: () => `duplicate ${titleOf(round)}`,
    says: () => `New. A copy of round ${number}`,
    check: ({ after, touched }) => {
      const texts = config.rounds.map(textOf);
      const now = after.rounds.map(textOf);
      return failing([
        ["names the copy as touched", touched.join() === after.rounds[number]?.id],
        ["comes right behind it", now.join() === texts.toSpliced(number, 0, textOf(round)).join()],
      ]);
    },
    back: (doc) => removeRound(doc, doc.rounds[number]!.id),
    isAboutRounds: true,
  };
}

function* remove(config: Config, round: Round): Generator<Attempt> {
  const { id, number, from, end } = round;
  const name = valueOf(round.values.map_name) === undefined ? "" : `, round ${number}`;
  yield {
    control: "remove",
    round: id,
    run: (doc) => removeRound(doc, id),
    expects: "done",
    settings: [],
    fields: [],
    label: () => `remove ${titleOf(round)}${name}`,
    check: ({ after, difference: { gone } }) => {
      const texts = config.rounds.map(textOf);
      const lines = gone.filter(({ text }) => text.trim() !== "").length;
      const own = config.lines.get(config.doc.files.entry)!.slice(from, end + 1);
      return failing([
        [
          "keeps the others",
          after.rounds.map(textOf).join() === texts.toSpliced(number - 1, 1).join(),
        ],
        ["takes only its own lines", lines <= own.filter(({ kind }) => kind !== "blank").length],
      ]);
    },
    isAboutRounds: true,
  };
}

export function* newRoundAttempts(config: Config): Generator<Attempt> {
  const lists = [
    [{ map: "SpanishFarm", mode: "ArmyConquest" }],
    [
      { map: "Caribbean", mode: "NavalBattlefield" },
      { map: "SomeModMap", mode: "SomeMode" },
    ],
  ];
  const main = config.lines.get(config.doc.files.entry)!;
  const count = config.rounds.length;
  for (const list of lists) {
    yield {
      control: "add rounds",
      round: null,
      run: (doc) => addRounds(doc, list),
      expects: "done",
      settings: [],
      fields: [],
      label: () => `add ${list.length === 1 ? "Spanish Farm" : "2 maps"}`,
      check: ({ after, difference: { gone } }) =>
        failing([
          ["comes last", after.rounds.length === count + list.length],
          ["only adds lines", gone.length === 0],
          [
            "has the map and the mode",
            list.every(({ map, mode }, at) => {
              const { values } = after.rounds[count + at]!;
              return valueOf(values.map_name) === map && valueOf(values.game_mode) === mode;
            }),
          ],
        ]),
      // Removing takes a blank line at the end of the file along, which was there before.
      ...(main.at(-1)?.kind !== "blank" && {
        back: (doc) => {
          const [first, ...more] = doc.rounds.slice(count).toReversed();
          return more.reduce(
            (result, { id }) => {
              return result.kind === "done" ? removeRound(result.doc, id) : result;
            },
            removeRound(doc, first!.id),
          );
        },
      }),
      isAboutRounds: true,
    };
  }
  yield {
    control: "add rounds",
    round: null,
    run: (doc) => addRounds(doc, []),
    expects: "same",
    settings: [],
    fields: [],
  };
}

// ── Copied rules ──

const RANGES: readonly PlayerRange[] = ["verylow", "low", "medium", "high"];

/** What a round has after it got a rule from another one, without the lines that it stands on. */
function copied(field: RoundField, from: Value<unknown>, to: Value<unknown>): string {
  if (field !== "population" || from.state !== "set") return plainValue(field, from);
  const [mine, theirs] = [to, from].map((value) => (value.state === "set" ? value.value : {})) as [
    object,
    object,
  ];
  return plainValue(field, { ...from, value: { ...mine, ...theirs } });
}

function plainValue(field: RoundField, value: Value<unknown>): string {
  if (value.state !== "set") return value.state;
  if (field === "population") {
    const ranges = value.value as Partial<Record<PlayerRange, boolean>>;
    return RANGES.map((range) => String(ranges[range])).join();
  }
  if (field !== "limits") return String(value.value);
  const list = value.value as readonly { point: string; class: string; count: number }[];
  return list
    .map((limit) => `${limit.point} ${limit.class} ${limit.count}`)
    .sort()
    .join("\n");
}

function* copies(config: Config, source: Round): Generator<Attempt> {
  const others = config.rounds.map(({ id }) => id).filter((id) => id !== source.id);
  if (others.length === 0) return;
  for (const { id: rule, fields } of COPYABLE_RULES) {
    const plans = planCopy(config.doc, source.id, [rule], others);
    const changed = plans.filter(({ changes }) => changes.length > 0);
    yield {
      control: `copy: ${rule}`,
      round: null,
      run: (doc) => copyRules(doc, source.id, [rule], others),
      expects: changed.length > 0 ? "done" : "same",
      settings: settingsOf(fields),
      fields,
      label: () => `copy 1 rule to ${plural(changed.length, "round")}`,
      check: ({ before, after, touched }) => {
        const own = roundOf(before, source.id);
        return failing([
          [
            "names the changed rounds as touched",
            touched.join() === changed.map(({ round }) => round).join(),
          ],
          [
            "copies what the round has, or leaves the other round alone",
            plans.every(({ round, leftAlone }) =>
              fields.every((field) => {
                const [old, now] = [before, after].map(
                  (which) => roundOf(which, round).values[field],
                );
                const isCopied = plainValue(field, now!) === copied(field, own.values[field], old!);
                const isKept = contentOf(old!) === contentOf(now!);
                const hasRule = own.values[field].state !== "unset" && isUsed(own, field);
                const hasReason = leftAlone.length > 0 || !hasRule;
                return isCopied || (isKept && hasReason);
              }),
            ),
          ],
          [
            "says what changes",
            plans.every(({ round, changes }) =>
              changes.every((change) => {
                if (typeof change === "string") return true;
                const [label, was, now] = change;
                const field = fields.find((each) => labelOf(each) === label)!;
                return [before, after].every((which, at) => {
                  const value = roundOf(which, round).values[field];
                  const words =
                    value.state === "set" ? wordsFor(which, field, value.value) : "not set";
                  return words === [was, now][at];
                });
              }),
            ),
          ],
          [
            "leaves the round itself as it is",
            textOf(roundOf(before, source.id)) === textOf(roundOf(after, source.id)),
          ],
        ]);
      },
    };
  }
}
