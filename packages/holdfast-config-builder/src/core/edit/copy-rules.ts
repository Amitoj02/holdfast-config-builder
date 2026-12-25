/** Copies rules from one round to others. */
import { modeOf, sideOf } from "../data/game";
import { playableIn, PLAYER_RANGES } from "../fields";
import { isSetting } from "../lines";
import { readConfig, sharedFileOf, valueOf } from "../read";
import type {
  ClassLimit,
  Config,
  Doc,
  EditResult,
  PlayerRange,
  Round,
  RoundField,
  Value,
} from "../types";
import { isUsed, labelOf, list, nameOf, plural, sayNoShips, sideDoes } from "../words";
import { sayValue } from "./change";
import { canUse } from "./change-work";
import { newLimits, withLimits } from "./lists";
import { BROKEN, changeLines, newLines, resultOf, spelledLike, type LineChange } from "./text";
import { roundOf, setValue } from "./work";

export interface CopyableRule {
  readonly id: string;
  readonly label: string;
  readonly fields: readonly RoundField[];
}

const rule = (id: string, label: string, ...fields: RoundField[]): CopyableRule => ({
  id,
  label,
  fields,
});

/** The rules that can be copied to other rounds. One rule can be more than one setting. */
export const COPYABLE_RULES: readonly CopyableRule[] = [
  rule("time", "Round time", "round_time_minutes"),
  rule("sides", "Sides", "faction_attacking", "faction_defending"),
  rule(
    "friendly-fire",
    "Friendly fire",
    "friendly_fire",
    "damage_split",
    "friendly_fire_melee_bounce",
  ),
  rule("respawn", "Respawn", "wave_spawn_time_seconds", "wave_spawn_vehicle_time_seconds"),
  rule("reinforcements", "Reinforcements", "reinforcements_per_faction"),
  rule("population", "When it runs", "population"),
  rule("immunity", "Spawn protection", "spawn_immunity_timer"),
  rule("respawns", "Respawns per player", "max_player_respawns"),
  rule(
    "balance",
    "Keeping sides even",
    "faction_balancing",
    "faction_balancing_discrepancy_amount",
  ),
  rule("switching", "Changing sides", "allow_faction_switching"),
  rule("players", "Most players", "maximum_players"),
  rule(
    "tickets",
    "Tickets",
    "conquest_max_tickets",
    "conquest_tickets_per_capture",
    "conquest_tick_reward",
    "conquest_ticker_time_seconds",
    "conquest_territory_lock_time_seconds",
  ),
  rule("limits", "Class limits", "limits"),
];

/** What happens to one round when rules are copied to it. */
export interface CopyPlan {
  readonly round: string;
  /** Name, before and after as in a `ChangePlan`, or a sentence where that says more. */
  readonly changes: readonly (string | readonly [string, string, string])[];
  /**
   * Rules that stay as they are, one entry for each reason. `label` and `why` make a sentence:
   * `Respawn` and `left alone, because it comes from a shared file`.
   */
  readonly leftAlone: readonly { readonly label: string; readonly why: string }[];
}

/** What would change, for each of the rounds in the order of the rotation. */
export function planCopy(
  doc: Doc,
  from: string,
  rules: readonly string[],
  to: readonly string[],
): readonly CopyPlan[] {
  return readConfig(doc).broken ? [] : copy(doc, from, rules, to).plans;
}

export function copyRules(
  doc: Doc,
  from: string,
  rules: readonly string[],
  to: readonly string[],
): EditResult {
  if (readConfig(doc).broken) return BROKEN;
  const { doc: next, plans, fields } = copy(doc, from, rules, to);
  const touched = plans.filter(({ changes }) => changes.length > 0).map(({ round }) => round);
  // A rule that is left alone everywhere isn't copied.
  const copied = COPYABLE_RULES.filter(
    (rule) =>
      rules.includes(rule.id) &&
      touched.some((round) => rule.fields.some((field) => fields.get(round)?.includes(field))),
  );
  const label = `copy ${plural(copied.length, "rule")} to ${plural(touched.length, "round")}`;
  return resultOf(doc, next, label, touched);
}

function copy(
  doc: Doc,
  from: string,
  ids: readonly string[],
  to: readonly string[],
): {
  readonly doc: Doc;
  readonly plans: readonly CopyPlan[];
  /** What is copied to each round, also when it had the same already. */
  readonly fields: ReadonlyMap<string, readonly RoundField[]>;
} {
  const config = readConfig(doc);
  const source = roundOf(config, from);
  const rules = COPYABLE_RULES.filter(({ id }) => ids.includes(id));
  const targets = config.rounds.filter(({ id }) => id !== from && to.includes(id));
  const jobs = targets.map((target) => {
    const reasons = new Reasons();
    const fields = rules.flatMap((rule) => copyableFields(config, rule, source, target, reasons));
    return { target, reasons, fields };
  });

  let next = changeLines(
    doc,
    jobs.flatMap(({ target, fields }) =>
      fields.flatMap((field) => fieldChanges(config, source, target, field)),
    ),
  );
  const between = readConfig(next);
  const limits = valueOf(source.values.limits) ?? [];
  const lists = jobs.flatMap(({ target, fields }) => {
    if (!fields.includes("limits")) return [];
    const round = roundOf(between, target.id);
    return [newLimits(round, inPlaceOf(valueOf(round.values.limits) ?? [], limits))];
  });
  const { misread } = withLimits(next, lists);
  const copied = new Map<string, readonly RoundField[]>();
  for (const { target, reasons, fields } of jobs) {
    const isMisread = misread.has(target.id);
    if (isMisread) reasons.add(labelOf("limits"), COMMENTED);
    copied.set(target.id, isMisread ? fields.filter((field) => field !== "limits") : fields);
  }
  next = withLimits(
    next,
    lists.filter(({ round }) => !misread.has(round)),
  ).doc;

  const after = readConfig(next);
  const plans = jobs.map(({ target, reasons, fields }) => ({
    round: target.id,
    changes: sayChanges(fields, target, roundOf(after, target.id), after, source.number),
    leftAlone: reasons.all(),
  }));
  return { doc: next, plans, fields: copied };
}

// ── What can be copied ──

type Why = (isMany: boolean) => string;

const SHARED: Why = (isMany) =>
  `left alone, because ${isMany ? "they come" : "it comes"} from a shared file`;
const MISSING: Why = (isMany) =>
  `left alone, because a shared file that may set ${isMany ? "them" : "it"} is missing`;
const TWICE: Why = (isMany) => `left alone, because the file sets ${isMany ? "them" : "it"} twice`;
const UNCLEAR: Why = () => "left alone, because nobody can tell what the file says there";
const TOGETHER: Why = () => "left alone, because the two sides go together";
const COMMENTED: Why = () =>
  "left alone, because somebody wrote their own comment above a spawn point";

/** The reasons why rules are left alone, each of them once with all rules that it is about. */
class Reasons {
  readonly #labels = new Map<string, { readonly labels: string[]; readonly why: Why }>();

  add(label: string, why: Why): void {
    const reason = this.#labels.get(why(true));
    if (reason) reason.labels.push(label);
    else this.#labels.set(why(true), { labels: [label], why });
  }

  all(): CopyPlan["leftAlone"] {
    return [...this.#labels.values()].map(({ labels, why }) => ({
      label: list(labels),
      why: why(labels.length > 1),
    }));
  }
}

/** The settings of a rule that can be copied. Notes why others can't. */
function copyableFields(
  config: Config,
  { id, label, fields }: CopyableRule,
  source: Round,
  target: Round,
  reasons: Reasons,
): readonly RoundField[] {
  const wanted = fields.filter(
    (field) => source.values[field].state !== "unset" && isUsed(source, field),
  );
  if (wanted.length === 0) return [];
  const mode = valueOf(target.values.game_mode);
  const unused = wanted.filter((field) => !canUse(target, mode, field));
  const notUsed: Why = () => `not used in ${nameOf("mode", mode ?? "")}`;
  if (unused.length === wanted.length) {
    reasons.add(label, notUsed);
    return [];
  }
  for (const field of unused) reasons.add(labelOf(field), notUsed);

  const used = wanted.filter((field) => !unused.includes(field));
  const whys = new Map(used.map((field) => [field, whyNot(config, field, source, target)]));
  if (id === "sides") {
    const why = whyNoSides(source, target);
    if (why !== null) {
      reasons.add(label, why);
      return [];
    }
    // One new side next to an old one could make a nation fight itself.
    const isStuck = [...whys.values()].some((why) => why !== null);
    for (const [field, why] of whys) if (isStuck) whys.set(field, why ?? TOGETHER);
  }
  for (const [field, why] of whys) if (why !== null) reasons.add(labelOf(field), why);
  return used.filter((field) => whys.get(field) === null);
}

function whyNot(config: Config, field: RoundField, source: Round, target: Round): Why | null {
  if (source.values[field].state !== "set") {
    return () => `left alone, because nobody can tell what round ${source.number} has there`;
  }
  const value = target.values[field];
  switch (value.state) {
    case "unset":
      return null;
    case "unknown":
      return MISSING;
    case "unclear":
      return value.reason === "twice" ? TWICE : UNCLEAR;
    case "set":
      if (value.shared !== null) return SHARED;
      return field === "population" && hasHiddenRange(config, source, target) ? MISSING : null;
  }
}

/** Whether a range that would be written may be in a shared file that isn't there. */
function hasHiddenRange({ doc }: Config, source: Round, target: Round): boolean {
  const own = valueOf(target.values.population) ?? {};
  const isMissing = target.imports.some((path) => sharedFileOf(doc.files, path) === undefined);
  return (
    isMissing &&
    PLAYER_RANGES.some((range) => rangeOf(source, range) !== undefined && own[range] === undefined)
  );
}

function whyNoSides(source: Round, target: Round): Why | null {
  const { faction_attacking, faction_defending } = source.values;
  if (faction_attacking.state === "unset" || faction_defending.state === "unset") {
    return () => `left alone, because round ${source.number} doesn't set both of them`;
  }
  const isAtSea = modeOf(valueOf(target.values.game_mode) ?? "")?.isSea;
  const landed = [faction_attacking, faction_defending]
    .map((side) => valueOf(side))
    .find((side) => side !== undefined && sideOf(side)?.isSea === false);
  if (!isAtSea || landed === undefined) return null;
  return () => `left alone, because ${sayNoShips(landed)}`;
}

// ── Copying ──

function rangeOf(round: Round, range: PlayerRange): boolean | undefined {
  return valueOf(round.values.population)?.[range];
}

function fieldChanges(
  config: Config,
  source: Round,
  target: Round,
  field: RoundField,
): readonly LineChange[] {
  if (field === "limits" || field === "ships") return [];
  if (field === "population") {
    return PLAYER_RANGES.flatMap((range): readonly LineChange[] => {
      const isOn = rangeOf(source, range);
      if (isOn === undefined || rangeOf(target, range) === isOn) return [];
      const setting = playableIn(range);
      const line = target.lines.find(({ content }) => isSetting(content, setting));
      return line === undefined
        ? [newLines(config, target, setting, [`${setting} ${isOn}`])]
        : [{ kind: "value", at: line, value: spelledLike(line.content.value, String(isOn)) }];
    });
  }
  const value: Value<string | number | boolean> = source.values[field];
  return value.state === "set"
    ? setValue(config, target, field, target.values[field], value.value)
    : [];
}

/** Limits for another round, on the lines where it has the same class at the same spawn point. */
function inPlaceOf(
  old: readonly ClassLimit[],
  limits: readonly ClassLimit[],
): readonly ClassLimit[] {
  const free = [...old];
  return limits.map((limit) => {
    const at = free.findIndex(({ point, class: soldier }) => {
      return point === limit.point && soldier === limit.class;
    });
    const [same] = at < 0 ? [] : free.splice(at, 1);
    return { ...limit, place: same?.place ?? null };
  });
}

// ── In words ──

function sayChanges(
  fields: readonly RoundField[],
  before: Round,
  after: Round,
  config: Config,
  from: number,
): CopyPlan["changes"] {
  const [oldSides, newSides] = [sidesOf(before), sidesOf(after)];
  const isSwap =
    oldSides[0] === newSides[1] && oldSides[1] === newSides[0] && newSides[0] !== newSides[1];
  const swap = isSwap ? [`Sides swapped, so ${sideDoes(newSides[0] ?? "", "attack")}`] : [];
  const others = fields.flatMap((field): CopyPlan["changes"] => {
    const [old, next] = [before.values[field], after.values[field]];
    if (contentOf(old) === contentOf(next)) return [];
    if (isSwap && (field === "faction_attacking" || field === "faction_defending")) return [];
    const [was, now] = [sayValue(field, old, config), sayValue(field, next, config)];
    const label = labelOf(field);
    const isTold = was !== now && now !== "unknown";
    return [isTold ? [label, was, now] : `${label} as in round ${from}`];
  });
  return [...swap, ...others];
}

function sidesOf({ values }: Round): readonly (string | undefined)[] {
  return [valueOf(values.faction_attacking), valueOf(values.faction_defending)];
}

/** A value for comparing. Where its lines stand doesn't matter. */
function contentOf(value: Value<unknown>): string | undefined {
  return JSON.stringify(valueOf(value), (key, part) => (key === "place" ? undefined : part));
}
