import { playableIn, ROUND_FIELDS } from "../fields";
import { isSetting } from "../lines";
import { readConfig, sharedFileOf, valueOf } from "../read";
import type {
  Config,
  Doc,
  EditResult,
  Field,
  PlayerRange,
  PlayerRanges,
  Round,
  RoundField,
  RoundValues,
  SharedChoice,
} from "../types";
import { nameOf, nounOf, RANGE_NAMES, sayPlayers, whyUnused } from "../words";
import { completeRound, roundLines } from "../write";
import { replaceLimits } from "./lists";
import { mayBeIn, whyLocked } from "./locked";
import { BROKEN, newLines, spelledLike } from "./text";
import {
  changeRound,
  doing,
  refused,
  removeLines,
  roundOf,
  SAME,
  setValue,
  trimmed,
  whyNot,
} from "./work";

export { setLimits, setShips } from "./lists";
export { whyLocked } from "./locked";
export { setRangeStart, setSecret, setServer, type SimpleServerField } from "./server";

/** Round fields that hold one value on one line. */
export type SimpleRoundField = Exclude<RoundField, "population" | "ships" | "limits">;

const OTHER_SIDE: Partial<Record<Field, "faction_attacking" | "faction_defending">> = {
  faction_attacking: "faction_defending",
  faction_defending: "faction_attacking",
};

/** Changes one rule of a round. A side that the other team has swaps the two. */
export function setRule<F extends SimpleRoundField>(
  doc: Doc,
  id: string,
  field: F,
  value: RoundValues[F],
  shared?: SharedChoice,
): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const { values } = roundOf(config, id);
  const why = whyLocked(config, field, values[field]) ?? whyNot(value);
  if (why !== null) return refused(why);

  const other = OTHER_SIDE[field];
  const next = trimmed(value);
  if (other && valueOf(values[other]) === next && valueOf(values[field]) !== next) {
    return swapSides(doc, id, shared);
  }
  return changeRound(
    doc,
    id,
    shared,
    (round, config) => {
      const current = round.values[field];
      if (next !== "") return setValue(config, round, field, current, next);
      return current.state === "set" ? removeLines(current.places) : [];
    },
    (where) => `${doing(config, field, next)} ${where}`,
  );
}

export function swapSides(doc: Doc, id: string, shared?: SharedChoice): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const { faction_attacking: attacking, faction_defending: defending } = roundOf(config, id).values;
  const why =
    whyLocked(config, "faction_attacking", attacking) ??
    whyLocked(config, "faction_defending", defending);
  if (why !== null) return refused(why);
  if (attacking.state !== "set" || defending.state !== "set") {
    return refused("The sides can't be swapped, because this file doesn't set both of them.");
  }
  return changeRound(
    doc,
    id,
    shared,
    (round, config) => {
      const { faction_attacking, faction_defending } = round.values;
      return [
        ...setValue(config, round, "faction_attacking", faction_attacking, defending.value),
        ...setValue(config, round, "faction_defending", faction_defending, attacking.value),
      ];
    },
    (where) => `swap sides ${where}`,
  );
}

/** Turns one player range on or off and leaves the others as they are. */
export function setRange(
  doc: Doc,
  id: string,
  range: PlayerRange,
  isOn: boolean,
  shared?: SharedChoice,
): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const own = roundOf(config, id);
  const { values, imports } = own;
  const why = whyLocked(config, "population", values.population);
  if (why !== null) return refused(why);
  const ranges = valueOf(values.population) ?? {};
  const missing = imports.filter((path) => sharedFileOf(doc.files, path) === undefined);
  if (ranges[range] === undefined && missing.length > 0) return refused(mayBeIn(missing));

  const setting = playableIn(range);
  const lineIn = ({ lines }: Round) => lines.find(({ content }) => isSetting(content, setting));
  const file = lineIn(own)?.file;
  const isForAll = shared === "everywhere" && file !== doc.files.entry;
  const rounds = isForAll
    ? config.rounds.filter(({ lines }) => lines.some((line) => line.file === file))
    : [own];
  return changeRound(
    doc,
    id,
    shared,
    (round, config) => {
      if (ranges[range] === isOn) return [];
      const line = lineIn(round);
      return line === undefined
        ? [newLines(config, round, setting, [`${setting} ${isOn}`])]
        : [{ kind: "value", at: line, value: spelledLike(line.content.value, String(isOn)) }];
    },
    (where, who) => {
      const [then, ...others] = new Set(
        rounds.map(({ values }) =>
          sayRunning(who, { ...valueOf(values.population), [range]: isOn }, config),
        ),
      );
      // Rounds that read the same line can still run with other players, by ranges of their own.
      return then && others.length === 0
        ? then
        : `turn ${isOn ? "on" : "off"} the ${RANGE_NAMES[range]} player range ${where}`;
    },
  );
}

/** `run round 2 with 50 or more players`, or null while some ranges can't be told. */
function sayRunning(who: string, ranges: PlayerRanges, config: Config): string | null {
  const players = sayPlayers(ranges, config);
  if (players === "unknown") return null;
  return players === "never" ? `run ${who} at no player count` : `run ${who} with ${players}`;
}

/** Writes a rule that the file doesn't set, with the value that a new round would have. */
export function setHere(doc: Doc, id: string, field: RoundField): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const { values, number } = roundOf(config, id);
  const why = whyLocked(config, field, values[field]);
  if (why !== null) return refused(why);
  if (values[field].state === "set") return SAME;

  const value = startOf(field, values);
  if (value === undefined) return refused(`${whyUnused(field)}.`);
  const label =
    field === "population"
      ? sayRunning(`round ${number}`, value as PlayerRanges, config)
      : `${doing(config, field, value)} in round ${number}`;
  return changeRound(
    doc,
    id,
    undefined,
    (round, config) => {
      const [setting = field] = settingsOf(field);
      return [newLines(config, round, setting, roundLines(field, { [field]: value }))];
    },
    (where) => label ?? `set ${nounOf(field)} ${where}`,
  );
}

function settingsOf(field: RoundField): readonly string[] {
  return ROUND_FIELDS.find(({ id }) => id === field)?.settings ?? [];
}

/** What a rule starts with. Undefined when the mode or the other rules of the round don't use it. */
function startOf(field: RoundField, values: Round["values"]): RoundValues[RoundField] | undefined {
  const map = valueOf(values.map_name) ?? "";
  switch (field) {
    case "sappers_attacking_starting_materials":
    case "sappers_defending_starting_materials":
      return 70;
    case "melee_weapons_only":
      return true;
    case "map_name_override":
      return nameOf("map", map) || undefined;
    default:
      return completeRound({
        map_name: map,
        game_mode: valueOf(values.game_mode) ?? "",
        faction_attacking: valueOf(values.faction_attacking),
        faction_defending: valueOf(values.faction_defending),
        friendly_fire: valueOf(values.friendly_fire),
        faction_balancing: valueOf(values.faction_balancing),
      })[field];
  }
}

// ── Rules that people add ──

export type ExtraRule = "limits" | "sappers" | "melee" | "label";

const EXTRA_RULES: Readonly<
  Record<Exclude<ExtraRule, "limits">, { name: string; fields: readonly SimpleRoundField[] }>
> = {
  sappers: {
    name: "sapper supplies",
    fields: ["sappers_attacking_starting_materials", "sappers_defending_starting_materials"],
  },
  melee: { name: "melee only", fields: ["melee_weapons_only"] },
  label: { name: "a name for players", fields: ["map_name_override"] },
};

/**
 * Adds a rule with the value that it starts with. Class limits have no line until there is a first
 * one, so for them nothing changes here and {@link setLimits} writes it.
 */
export function addRule(doc: Doc, id: string, rule: ExtraRule): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  if (rule === "limits") return SAME;
  const { values } = roundOf(config, id);
  const { name, fields } = EXTRA_RULES[rule];
  const why = fields.map((field) => whyLocked(config, field, values[field])).find(Boolean);
  if (why) return refused(why);
  // The name starts as that of the map.
  if (rule === "label" && !valueOf(values.map_name)) return refused("Choose a map first.");
  return changeRound(
    doc,
    id,
    undefined,
    (round, config) =>
      fields.flatMap((field) => {
        const start = startOf(field, round.values);
        return round.values[field].state === "set" || start === undefined
          ? []
          : [newLines(config, round, field, roundLines(field, { [field]: start }))];
      }),
    (_, who) => `add ${name} to ${who}`,
  );
}

export function removeRule(
  doc: Doc,
  id: string,
  rule: ExtraRule,
  shared?: SharedChoice,
): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const { values } = roundOf(config, id);
  const fields: readonly RoundField[] = rule === "limits" ? [rule] : EXTRA_RULES[rule].fields;
  const why = fields.map((field) => whyLocked(config, field, values[field])).find(Boolean);
  if (why) return refused(why);
  const label = (where: string) => `remove a rule ${where.replace("in", "from")}`;
  if (rule === "limits") return replaceLimits(doc, id, [], shared, label);
  return changeRound(
    doc,
    id,
    shared,
    (round) =>
      fields.flatMap((field) => {
        const value = round.values[field];
        return value.state === "set" ? removeLines(value.places) : [];
      }),
    label,
  );
}
