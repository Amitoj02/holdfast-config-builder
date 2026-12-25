/** Works out what another map or mode does to a round, before anything is changed. */
import { mapOf, modeOf, sideOf } from "../data/game";
import { MODE_RULES, NAMED_FIELDS, ROUND_FIELDS, type ModeRule } from "../fields";
import { readLines } from "../lines";
import { valueOf } from "../read";
import type {
  AsideLine,
  Config,
  Round,
  RoundField,
  RoundMeta,
  SwappedValue,
  Value,
} from "../types";
import { choiceOf } from "../values";
import { isUsed } from "../words";

/** Another map, another mode or both. */
export interface Goal {
  readonly map?: string | undefined;
  readonly mode?: string | undefined;
}

type NamedField = (typeof NAMED_FIELDS)[number];
type SideField = "faction_attacking" | "faction_defending";

/** What has to be done to one round. */
export interface Work {
  readonly round: Round;
  readonly meta: RoundMeta;
  readonly mode: string | undefined;
  readonly hasNewMode: boolean;
  readonly values: readonly (readonly [NamedField, string])[];
  /** Settings of the round that the new mode doesn't use, also those in a shared file. */
  readonly leaving: readonly RoundField[];
  readonly returning: readonly AsideLine[];
  readonly added: readonly ModeRule[];
}

export function workOut(config: Config, round: Round, to: Goal): Work {
  const meta = config.doc.rounds[round.number - 1]!;
  const { map, mode } = goalOf(round, meta, to);
  const old = valueOf(round.values.game_mode);
  const hasNewMode = mode !== old;
  const sides = hasNewMode && sidesFor(round, meta, mode);
  const wanted = { map_name: map, game_mode: mode, ...sides };
  const values = NAMED_FIELDS.flatMap((field) => {
    const value = wanted[field];
    const isNew = value !== undefined && value !== valueOf(round.values[field]);
    return isNew ? [[field, value] as const] : [];
  });
  const work = { round, meta, mode, hasNewMode, values };
  if (!hasNewMode) return { ...work, leaving: [], returning: [], added: [] };

  /** Whether the round goes on with a setting, if it has it. */
  const keeps = (field: RoundField) =>
    canUse(round, mode, field) && !wentWithout(meta, mode, field);
  const leaving = MODE_RULES.flatMap(({ fields }) => fields).filter(
    (field) =>
      round.values[field].state === "set" &&
      canUse(round, old, field) &&
      !keeps(field) &&
      !hadUnused(meta, mode, field),
  );
  const returning = (meta.aside ?? []).filter(({ raw }) => {
    const field = fieldOn(raw);
    // What somebody has written since then counts.
    const isThere = round.lines.some(({ content }) => settingOn(content.text) === settingOn(raw));
    return field !== undefined && keeps(field) && !isThere;
  });
  const added = MODE_RULES.filter((rule) => {
    const isUnset = rule.fields.every((field) => round.values[field].state === "unset");
    const isBack = returning.some(({ raw }) => isAbout(rule, raw));
    return (
      rule.isNeeded &&
      isUnset &&
      !isBack &&
      startsToUse(round, mode, rule) &&
      rule.fields.every(keeps)
    );
  });
  return { ...work, leaving, returning, added };
}

/** The map and the mode that a round has afterwards. */
export function goalOf({ values }: Round, meta: RoundMeta, to: Goal): Goal {
  const before = { map: valueOf(values.map_name), mode: valueOf(values.game_mode) };
  const map = to.map === undefined ? before.map : nameIn("map_name", to.map);
  if (to.mode !== undefined) return { map, mode: nameIn("game_mode", to.mode) };
  if (map === undefined || map === before.map) return { map, mode: before.mode };

  // Back on the old map the old mode counts, unless somebody has chosen another one since.
  const old = swapOf(meta, "map_name", values.map_name);
  const isBack = old?.mode !== undefined && nameIn("map_name", old.was) === map;
  const isKept = [old?.mode, modeOn(before.map, old?.mode)].includes(before.mode);
  return { map, mode: isBack && isKept ? old.mode : modeOn(map, before.mode) };
}

/** The mode that a round gets on another map: its own, or the usual one if the map isn't for that. */
function modeOn(map: string | undefined, mode: string | undefined): string | undefined {
  const listed = mapOf(map ?? "")?.modes;
  // Nobody can say that a mode doesn't fit when the map or the mode is unknown.
  const isUnlisted = mode !== undefined && modeOf(mode) && listed && !listed.includes(mode);
  return isUnlisted ? listed[0] : mode;
}

/** Only Britain and France fight at sea. Back on land, the sides from before come back. */
function sidesFor(
  { values }: Round,
  meta: RoundMeta,
  mode: string | undefined,
): { readonly [F in SideField]: string | undefined } {
  const [wasSea, isSea] = [valueOf(values.game_mode), mode].map((id) => modeOf(id ?? "")?.isSea);
  const sideFor = (field: SideField, other: string | undefined) => {
    const now = valueOf(values[field]);
    const raw = wasSea ? swapOf(meta, field, values[field])?.was : undefined;
    const first = raw === undefined ? now : nameIn(field, raw);
    if (!isSea || !hasNoShips(first) || hadUnused(meta, mode, field)) return first;
    if (!hasNoShips(now)) return now;
    return other === "French" ? "British" : "French";
  };
  const attacking = sideFor("faction_attacking", valueOf(values.faction_defending));
  const defending = sideFor("faction_defending", attacking);
  return { faction_attacking: attacking, faction_defending: defending };
}

export function hasNoShips(side: string | undefined): boolean {
  return side !== undefined && sideOf(side)?.isSea === false;
}

/** The registry's spelling of a value, or the value as it is when the registry doesn't know it. */
export function nameIn(field: NamedField, raw: string): string {
  return choiceOf(field, raw) ?? raw;
}

/** How another map or mode changed a setting, unless somebody has edited it since. */
export function swapOf(
  { swapped }: RoundMeta,
  field: NamedField,
  value: Value<string>,
): SwappedValue | undefined {
  if (value.state !== "set") return undefined;
  return swapped?.find(({ key, now }) => key === field && now === value.raw);
}

// ── What a mode uses ──

const FIELDS = new Map(
  ROUND_FIELDS.flatMap(({ id, settings }) => settings.map((name) => [name, id])),
);

/** The name of the setting on a line, in small letters. */
export function settingOn(line: string): string | undefined {
  const [read] = readLines(line);
  return read?.kind === "setting" ? read.key.toLowerCase() : undefined;
}

function fieldOn(line: string): RoundField | undefined {
  return FIELDS.get(settingOn(line) ?? "");
}

export function isAbout({ fields }: ModeRule, line: string): boolean {
  return fields.some((field) => field === fieldOn(line));
}

const UNSET = { state: "unset" } as const;

function inMode(round: Round, mode: string | undefined): Round {
  const game_mode: Value<string> = mode === undefined ? UNSET : given(mode);
  return { ...round, values: { ...round.values, game_mode } };
}

function given<T>(value: T): Value<T> {
  return { state: "set", value, raw: "", places: [], shared: null };
}

/** Whether a mode uses a setting when a round has it. An unknown mode may use everything. */
export function canUse(round: Round, mode: string | undefined, field: RoundField): boolean {
  const { values } = inMode(round, mode);
  // Damage sent back depends on friendly fire as well, but that isn't about the mode.
  const others = { friendly_fire: UNSET, faction_balancing: UNSET };
  return isUsed({ ...round, values: { ...values, ...others, [field]: given(null) } }, field);
}

/** Whether a rule doesn't count in the old mode and does in the new one. */
export function startsToUse(round: Round, mode: string | undefined, { fields }: ModeRule): boolean {
  return fields.some((field) => !isUsed(round, field) && isUsed(inMode(round, mode), field));
}

function hadUnused({ unused }: RoundMeta, mode: string | undefined, field: RoundField): boolean {
  return unused?.some((rule) => rule.mode === mode && rule.field === field) ?? false;
}

function wentWithout({ without }: RoundMeta, mode: string | undefined, field: RoundField): boolean {
  const isSameRule = (other: RoundField) =>
    MODE_RULES.some(({ fields }) => fields.includes(field) && fields.includes(other));
  return without?.some((gap) => gap.mode === mode && isSameRule(gap.field)) ?? false;
}
