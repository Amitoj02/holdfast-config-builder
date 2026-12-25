/** What the search finds: settings, rounds, maps and lines without a control. */
import { mapOf, MAPS } from "../../core/data/game";
import { SHOWN_ROUND_FIELDS, SHOWN_SERVER_FIELDS } from "../../core/fields";
import { valueOf } from "../../core/read";
import { coverOf, hasPlaceholder } from "../../core/secrets";
import type { Config, Field, KeptLines, Round, Value } from "../../core/types";
import {
  capital,
  coveredName,
  isUsed,
  keptLinesOf,
  labelOf,
  sayCovered,
  searchWordsOf,
  serverKeptLinesOf,
  whyUnused,
} from "../../core/words";
import { hasControl } from "../state/select";
import type { Target } from "../state/snapshot";
import { erasOf, isIn } from "./map-offer";

export interface FindOption {
  readonly id: string;
  readonly name: string;
  /** How the file writes it. */
  readonly code: string;
  /** Its value, or why it can't be changed now. */
  readonly about: string;
  readonly where: string;
  readonly isOff: boolean;
  readonly to:
    | { readonly kind: "control"; readonly target: Target; readonly round?: string }
    | { readonly kind: "round"; readonly round: string }
    | { readonly kind: "new-map"; readonly search: string };
}

type Scored = FindOption & { readonly score: number };

/** The best ones first. Without a text, every setting is there. */
export function findOptions(
  text: string,
  config: Config,
  selected: Round | undefined,
): readonly FindOption[] {
  const search = text.trim().toLowerCase();
  const all = [
    ...(selected ? roundSettings(search, config, selected) : []),
    ...serverSettings(search, config),
    ...(search
      ? [...rounds(search, config), ...kept(search, config), ...maps(search, config)]
      : []),
  ];
  return all
    .filter(({ score }) => score > 0)
    .toSorted((a, b) => b.score - a.score || Number(a.isOff) - Number(b.isOff))
    .slice(0, search ? 40 : 60);
}

/** How well something fits: its name first, then its name in the file, then other words for it. */
function scoreOf(search: string, name: string, key: string, words: string): number {
  if (!search) return 1;
  const [lowName, lowKey] = [name.toLowerCase(), key.toLowerCase()];
  if (lowName.startsWith(search) || lowKey === search) return 5;
  if (lowName.includes(search)) return 4;
  if (lowKey.includes(search.replaceAll(/\s+/g, "_"))) return 3;
  const all = `${lowName} ${lowKey} ${words.toLowerCase()}`;
  return search.split(/\s+/).every((word) => all.includes(word)) ? 2 : 0;
}

/** `settings`: more than one for the player ranges and the ships. */
function scoreOfField(search: string, field: Field, settings: readonly string[]): number {
  const [label, words] = [labelOf(field), searchWordsOf(field)];
  return Math.max(...settings.map((setting) => scoreOf(search, label, setting, words)));
}

function sayValue(field: Field, value: Value<unknown>, config: Config): string {
  if (value.state === "unset") return UNSET[field] ?? "Not set";
  if (value.state !== "set") return "Unknown";
  if (field === "server_admin_password" && hasPlaceholder(config, value)) return "A placeholder";
  return capital(sayCovered(field, value.value, config, coverOf(config)));
}

/** Settings that a file can leave out, and everybody knows what that means. */
const UNSET: Partial<Record<Field, string>> = {
  server_password: "None",
  frontlines_mode: "Nations at War",
};

function roundSettings(search: string, config: Config, round: Round): readonly Scored[] {
  return SHOWN_ROUND_FIELDS.map(({ id, settings }) => {
    const isOff = !isUsed(round, id);
    return {
      id,
      name: labelOf(id),
      code: codeFor(search, id, settings),
      about: isOff ? whyUnused(id) : sayValue(id, round.values[id], config),
      where: `Round ${round.number} only`,
      isOff,
      to: { kind: "control", target: id, round: round.id },
      score: scoreOfField(search, id, settings),
    };
  });
}

/** The name in the file that was searched for, or one that stands for all of them. */
function codeFor(search: string, field: Field, settings: readonly string[]): string {
  const [first, ...others] = settings.filter((setting) =>
    setting.includes(search.replaceAll(/\s+/g, "_")),
  );
  if (first !== undefined && others.length === 0) return first;
  return field === "population" ? "population_*_playable" : settings.at(-1)!;
}

function serverSettings(search: string, config: Config): readonly Scored[] {
  return SHOWN_SERVER_FIELDS.map(({ id, settings }) => {
    const isOff = !hasControl(id, config);
    return {
      id,
      name: labelOf(id),
      code: id,
      about: isOff ? whyUnused(id) : sayValue(id, config.server[id], config),
      where: "Whole server",
      isOff,
      to: { kind: "control", target: id },
      score: scoreOfField(search, id, settings),
    };
  });
}

function rounds(search: string, config: Config): readonly Scored[] {
  const cover = coverOf(config);
  return config.rounds.flatMap(({ id, number, values }) => {
    const [map, mode] = [valueOf(values.map_name), valueOf(values.game_mode)];
    const name = map === undefined ? `Round ${number}` : coveredName("map", map, cover);
    const code = map === undefined ? "" : mapOf(map) ? map : name;
    const about = mode === undefined ? "Unknown mode" : coveredName("mode", mode, cover);
    return {
      id: `round ${id}`,
      name,
      code,
      about,
      where: `Round ${number}`,
      isOff: false,
      to: { kind: "round", round: id },
      score: scoreOf(search, name, code, `round ${number} ${about}`),
    };
  });
}

/** Lines without a control come after everything that has one. */
function kept(search: string, config: Config): readonly Scored[] {
  const option = (lines: KeptLines, round?: Round): Scored => {
    const words = lines.label.toLowerCase();
    const code = lines.code.find((line) => line.toLowerCase().includes(search));
    return {
      id: `${lines.id} ${round?.id ?? ""}`,
      name: capital(lines.label),
      code: (code ?? lines.code[0] ?? "").trim(),
      about: "Kept as written",
      where: round ? `Round ${round.number} only` : "Whole server",
      isOff: false,
      to: { kind: "control", target: "kept", ...(round && { round: round.id }) },
      score: code !== undefined || words.includes(search) ? 1 : 0,
    };
  };
  return [
    ...config.rounds.flatMap((round) => keptLinesOf(round, config).map((l) => option(l, round))),
    ...serverKeptLinesOf(config).map((lines) => option(lines)),
  ];
}

/** Maps that no round has, for adding them. */
function maps(search: string, config: Config): readonly Scored[] {
  if (config.broken) return [];
  const used = new Set(config.rounds.map(({ values }) => valueOf(values.map_name)));
  return MAPS.filter((map) => isIn(erasOf(config))(map) && !used.has(map.id)).map(
    ({ id, name }) => ({
      id: `map ${id}`,
      name,
      code: id,
      about: "Not in the rotation",
      where: "Add this map",
      isOff: false,
      to: { kind: "new-map", search: name },
      score: Math.min(1, scoreOf(search, name, id, "")),
    }),
  );
}
