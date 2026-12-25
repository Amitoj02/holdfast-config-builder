/** Another map or mode for a round, with everything that has to change along with it. */
import { keptGroupOf, KEPT_GROUPS, sayKept } from "../data/kept";
import { MODE_RULES, type ModeRule } from "../fields";
import { readConfig, valueOf } from "../read";
import { coverOf } from "../secrets";
import type { Config, Doc, EditResult, Round, RoundField, SharedChoice, Value } from "../types";
import {
  capital,
  coveredName,
  labelOf,
  list,
  nameOf,
  plural,
  say,
  sayPlayers,
  sideDoes,
} from "../words";
import { changeRounds, remember } from "./change-lines";
import { goalOf, isAbout, startsToUse, workOut, type Goal, type Work } from "./change-work";
import { whyLocked } from "./locked";
import { BROKEN, resultOf, sharedOr } from "./text";
import { refused, roundOf, SAME } from "./work";

/** What another map or mode does to a round. */
export interface ChangePlan {
  /** Name, before and after: `["Mode", "Army Siege", "Army Battlefield"]`. */
  readonly changes: readonly (readonly [string, string, string])[];
  readonly keeps: readonly string[];
  /** Rules that are set aside and come back with the old mode. */
  readonly aside: readonly string[];
  /** How long they are kept, as a sentence. Empty when nothing is set aside. */
  readonly comesBack: string;
  /** Something to look at afterwards. */
  readonly notes: readonly string[];
  readonly mode: string;
}

export function planChange(doc: Doc, id: string, to: { map?: string; mode?: string }): ChangePlan {
  const config = readConfig(doc);
  const work = workOut(config, roundOf(config, id), to);
  const { round, values, leaving, mode } = work;
  const aside = MODE_RULES.filter(({ fields }) => fields.some((field) => leaving.includes(field)));
  const named = values.map(([field, after]) => {
    return [
      labelOf(field),
      sayValue(field, round.values[field], config),
      say(field, after, config),
    ] as const;
  });
  const coming = MODE_RULES.filter((rule) => isComing(rule, work));
  return {
    changes: [...named, ...coming.map(({ label }) => [label, "not used", "added"] as const)],
    keeps: keepsOf(config, work),
    aside: aside.map(({ label }) => label),
    comesBack: sayComesBack(aside),
    notes: notesOn(work),
    mode: mode ?? "",
  };
}

export function applyChange(
  doc: Doc,
  id: string,
  to: { map?: string; mode?: string },
  shared?: SharedChoice,
): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const round = roundOf(config, id);
  const { values } = workOut(config, round, to);
  if (values.length === 0) return SAME;
  for (const [field] of values) {
    const why = whyLocked(config, field, round.values[field]);
    if (why !== null) return refused(why);
  }

  const files = values.flatMap(([field]) => placesOf(round.values[field]).map(({ file }) => file));
  const isShared = files.some((file) => file !== doc.files.entry);
  const { map_name: map, game_mode: mode = "" } = Object.fromEntries(values);
  const cover = coverOf(config);
  const label = (where: string) =>
    map === undefined
      ? `set mode to ${coveredName("mode", mode, cover)} ${where}`
      : `change ${titleOf(config, round)} to ${coveredName("map", map, cover)}${isShared ? ` ${where}` : ""}`;
  return sharedOr(doc, id, files, shared, (doc, where) => {
    const config = readConfig(doc);
    const works = allWork(config, roundOf(config, id), to);
    const result = resultOf(doc, changeRounds(doc, id, works), label(where), [id]);
    return result.kind === "done"
      ? { ...result, doc: remember(config, works, result.doc) }
      : result;
  });
}

/** A value as a plan shows it, also when the round doesn't have one that is clear. */
export function sayValue(field: RoundField, value: Value<unknown>, config: Config): string {
  if (value.state === "set") return say(field, value.value as never, config);
  return value.state === "unset" ? "not set" : "unknown";
}

/** What a round is called in the name of an edit. */
export function titleOf(config: Config, { number, values }: Round): string {
  const map = valueOf(values.map_name);
  return map === undefined ? `round ${number}` : coveredName("map", map, coverOf(config));
}

/** A line in a shared file that changes for one round changes for the others that read it as well. */
function allWork(config: Config, own: Round, to: Goal): readonly Work[] {
  const { map, mode } = goalOf(own, config.doc.rounds[own.number - 1]!, to);
  return config.rounds.flatMap((round) => {
    if (round.id === own.id) return [workOut(config, round, to)];
    const goal: Goal = {
      map: isSameLine(round.values.map_name, own.values.map_name) ? map : undefined,
      mode: isSameLine(round.values.game_mode, own.values.game_mode) ? mode : undefined,
    };
    const hasGoal = goal.map !== undefined || goal.mode !== undefined;
    return hasGoal ? [workOut(config, round, goal)] : [];
  });
}

function placesOf(value: Value<string>) {
  return value.state === "set" ? value.places : [];
}

function isSameLine(one: Value<string>, other: Value<string>): boolean {
  const [a, b] = [placesOf(one)[0], placesOf(other)[0]];
  return a !== undefined && a.file === b?.file && a.line === b.line;
}

// ── In words ──

/** Whether a rule starts to count, because it is added, comes back or was there all along. */
function isComing(rule: ModeRule, { round, mode, hasNewMode, returning, added }: Work): boolean {
  if (added.includes(rule)) return true;
  if (returning.some(({ raw }) => isAbout(rule, raw))) return true;
  const isSet = rule.fields.some((field) => round.values[field].state === "set");
  return hasNewMode && isSet && startsToUse(round, mode, rule);
}

/** The lines wait in the memory of the editor. A file has no place for them. */
function sayComesBack(aside: readonly ModeRule[]): string {
  if (aside.length === 0) return "";
  const isOne = aside.length === 1 && !aside[0]!.label.endsWith("s");
  return `${isOne ? "It comes" : "They come"} back if you change back while this config is open.`;
}

function keepsOf(config: Config, { round, values: changes }: Work): readonly string[] {
  const { values } = round;
  const keeps: string[] = [];
  const time = valueOf(values.round_time_minutes);
  if (time !== undefined) keeps.push(capital(say("round_time_minutes", time, config)));

  const attacking = valueOf(values.faction_attacking);
  const defending = valueOf(values.faction_defending);
  const hasNewSides = changes.some(([field]) => field.startsWith("faction_"));
  if (attacking !== undefined && defending !== undefined && !hasNewSides) {
    keeps.push(`${sideDoes(attacking, "attack")}, ${sideDoes(defending, "defend")}`);
  }

  const isOn = valueOf(values.friendly_fire);
  if (isOn !== undefined) keeps.push(`Friendly fire ${say("friendly_fire", isOn, config)}`);
  const respawn = valueOf(values.wave_spawn_time_seconds);
  if (respawn !== undefined) {
    keeps.push(`Respawn ${say("wave_spawn_time_seconds", respawn, config)}`);
  }

  const players = sayPlayers(valueOf(values.population) ?? {}, config);
  if (players !== "unknown") {
    keeps.push(players === "never" ? "Never runs" : `Runs with ${players}`);
  }
  const limits = valueOf(values.limits)?.length ?? 0;
  if (limits > 0) keeps.push(plural(limits, "class limit"));
  return keeps;
}

/** Lines that say where something stands on a map. */
const PLACED = KEPT_GROUPS.filter(({ id }) =>
  ["spawn-areas", "objects", "capture-points", "artillery-places"].includes(id),
);

function notesOn({ round, values, added }: Work): readonly string[] {
  const notes = added.map(
    ({ label }) => `${label} start with the usual numbers. Check them in the round.`,
  );
  if (!values.some(([field]) => field === "map_name")) return notes;

  const { limits, map_name } = round.values;
  if (limits.state === "unclear" || valueOf(limits)?.length) {
    notes.push(
      "Spawn letters differ from map to map. Check your class limits against the spawn menu in the game.",
    );
  }

  const groups = round.lines
    .filter(({ content }) => content.kind === "setting")
    .map(({ content }) => keptGroupOf(content.key, content.value));
  const placed = PLACED.map((group) => ({
    group,
    count: groups.filter((other) => other === group).length,
  })).filter(({ count }) => count > 0);
  const [first] = placed;
  if (first !== undefined) {
    const what = list(placed.map(({ group, count }) => sayKept(group, count)));
    const map = valueOf(map_name);
    const where = map === undefined ? "another map" : nameOf("map", map);
    notes.push(
      placed.length === 1 && first.count === 1
        ? `${what} stays. It was placed for ${where}, so check it in the game.`
        : `${what} stay. They were placed for ${where}, so check them in the game.`,
    );
  }
  return notes;
}
