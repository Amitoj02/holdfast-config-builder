/**
 * Writes what the core knows about the game into `src/core/data/generated`:
 *
 *     node scripts/generate-data.ts <folder>
 *
 * The folder holds a private knowledge base with `directive-registry.json`, `enum-registry.json` and
 * `compatibility.md`. Only facts are taken from it: names, scopes, limits, short lists of words, and
 * the modes of each map. Its texts and sources stay out, because they are not ours to publish. The
 * written files are part of the repository, so nobody needs the folder to build the package.
 *
 * Every run gives the same bytes for the same folder.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface Directive {
  exact_spelling: string;
  status: string;
  scope: string;
  value_type: string;
  argument_grammar: string;
  allowed_values: string | string[] | null;
  repeatable: string;
  minimum: string | number | null;
  maximum: string | number | null;
  confidence: string;
}

interface EnumValue {
  value: string | null;
  display_name: string | null;
  status: string;
  ruleset: string;
  valid_with?: { game_modes_official_maps_page?: string[] };
}

interface Knowledge {
  knowledge_base_version: string;
  game_version_basis: string;
}

const MODES: Record<string, string> = {
  AA: "ArmyAssault",
  AB: "ArmyBattlefield",
  AC: "ArmyConquest",
  AD: "ArmyDeathmatch",
  AS: "ArmySiege",
  CS: "CoastalSiege",
  Inv: "Invasion",
  MA: "MeleeArena",
  NA: "NavalAssault",
  NB: "NavalBattlefield",
  Off: "Offensive",
};
const KINDS = {
  mode: "game_mode",
  side: "faction",
  class: "class",
  ship: "ship_type",
  region: "server_region",
  artillery: "artillery_type",
};
/** The kind of a name by what the registry calls its list. The maps are in more than one. */
const KIND_OF: Record<string, string> = {
  map_name: "map",
  ...Object.fromEntries(Object.entries(KINDS).map(([kind, category]) => [category, kind])),
};
const NOTICE = "// Written by scripts/generate-data.ts. Change that file, not this one.\n";

const source = process.argv[2];
if (source === undefined) throw new Error("Name the folder that holds the registries.");
const { directives, ...knowledge } = readJson<Knowledge & { directives: Directive[] }>(
  "directive-registry.json",
);
const { categories } = readJson<{ categories: Record<string, { values: EnumValue[] | null }> }>(
  "enum-registry.json",
);

const target = new URL(
  "../packages/holdfast-config-builder/src/core/data/generated/",
  import.meta.url,
);
mkdirSync(target, { recursive: true });
writeFileSync(new URL("settings.ts", target), settingsFile());
writeFileSync(new URL("names.ts", target), namesFile());
writeFileSync(new URL("maps.ts", target), mapsFile());

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(join(source!, name), "utf8")) as T;
}

function rows(items: readonly object[]): string {
  return items.map((item) => `  ${JSON.stringify(item)},\n`).join("");
}

function byText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function settingsFile(): string {
  const game = /\d+\.\d+/.exec(knowledge.game_version_basis)?.[0];
  if (game === undefined) throw new Error("The registry doesn't name the version of the game.");
  const settings = directives
    // The markers around a round are not settings.
    .filter(({ exact_spelling }) => !exact_spelling.startsWith("!"))
    .map((directive) => ({
      name: directive.exact_spelling,
      scope: directive.scope,
      status: directive.status,
      repeats: repeats(directive.repeatable),
      kind: kindOf(directive.value_type),
      ...(typeof directive.minimum === "number" && { min: directive.minimum }),
      ...(typeof directive.maximum === "number" && { max: directive.maximum }),
      ...wordsIn(directive),
      ...partsIn(directive),
      ...namesIn(directive),
    }))
    .sort((a, b) => byText(a.name, b.name));
  return `${NOTICE}
import type { ListedKind } from "./names";

/** Limits, where they are documented. */
export interface Limits {
  readonly min?: number;
  readonly max?: number;
}

export interface SettingFacts extends Limits {
  readonly name: string;
  readonly scope: "global" | "rotation" | "both" | "unknown";
  readonly status: "verified" | "example-only" | "deprecated" | "conflicting";
  /** Whether it can stand in a round more than once. Null when nobody knows. */
  readonly repeats: boolean | null;
  /**
   * \`text\` goes on to the end of its line. \`number\` is a whole one, and \`decimal\` can have a
   * fraction. \`other\` is a word, a list, or something with several parts.
   */
  readonly kind: "text" | "secret" | "switch" | "number" | "decimal" | "other";
  /** All that it takes, where that is a short list. */
  readonly words?: readonly string[];
  /** Limits of the word at a place from 0 on, in every line or in those that start with \`after\`. */
  readonly parts?: readonly (Limits & { readonly at: number; readonly after?: string })[];
  /** What it names: with all of its value, with each word, or with the word at a place from 0 on. */
  readonly names?: readonly { readonly kind: ListedKind; readonly at: "all" | "each" | number }[];
}

export const KNOWLEDGE = ${JSON.stringify({ version: knowledge.knowledge_base_version, game })};

export const SETTINGS: readonly SettingFacts[] = [
${rows(settings)}];
`;
}

function repeats(text: string): boolean | null {
  if (/^yes\b/.test(text)) return true;
  if (/^no\b/.test(text)) return false;
  if (/^unknown\b/.test(text)) return null;
  throw new Error(`Nothing says how often this can stand in a file: ${text}`);
}

function kindOf(type: string): "text" | "secret" | "switch" | "number" | "decimal" | "other" {
  if (type.includes("SECRET")) return "secret";
  if (type.includes("rest-of-line") || type.startsWith("RCON")) return "text";
  if (type.startsWith("bool")) return "switch";
  if (/^int(eger)?\b(?! or)/.test(type)) return "number";
  return /^(float|number)\b/.test(type) ? "decimal" : "other";
}

/** The words of a short list. The registry doesn't stand by one that it has little confidence in. */
function wordsIn({ allowed_values, value_type, confidence }: Directive) {
  if (value_type !== "enum" || !Array.isArray(allowed_values) || confidence === "low") return {};
  // Remarks stand in brackets.
  return { words: allowed_values.map((word) => word.replace(/ \(.*\)$/, "")) };
}

/** Limits for single words. Their texts name them as the grammar does: `255 for <Ammo Given>`. */
function partsIn({ argument_grammar, minimum, maximum }: Directive) {
  const limits = [minimum, maximum].map((limit) => (typeof limit === "string" ? limit : ""));
  const [min, max] = limits.map((limit) => limit.match(/\d+/)?.map(Number)[0]);
  const said = limits.join(" ");
  const parts = argument_grammar.split("\n").flatMap((line) => {
    const words = (line.match(/<[^>]+>|\S+/g) ?? []).slice(1);
    const after = words[0]?.startsWith("<") ? undefined : words[0];
    let next = 0;
    return words.flatMap((word) => {
      const at = next;
      // A position or a rotation is three numbers.
      next += /(?:Position|Rotation)>$/.test(word) ? 3 : 1;
      const isNamed =
        word.startsWith("<") && (said.includes(word) || said.startsWith(`${word.slice(1, -1)} `));
      return isNamed ? [{ after, at, min, max }] : [];
    });
  });
  return parts.length > 0 && { parts };
}

/** Which words of a value have to stand in a list of the enum registry. */
function namesIn({ allowed_values, value_type }: Directive) {
  const names = [allowed_values ?? []].flat().flatMap((allowed) => {
    const [, place, list = ""] = /^(?:arg(\d) <\w+>: )?enum:(\w+)/.exec(allowed) ?? [];
    const kind = KIND_OF[list];
    if (kind === undefined) return [];
    const whole = value_type.includes("list") ? "each" : "all";
    return [{ kind, at: place === undefined ? whole : Number(place) - 1 }];
  });
  return names.length > 0 && { names };
}

function namesFile(): string {
  const lists = Object.entries(KINDS).map(
    ([kind, category]) =>
      `  ${kind}: [\n${rows(named(category)).replace(/^/gm, "  ").trimEnd()}\n  ],\n`,
  );
  const kinds = Object.values(KIND_OF).map((kind) => `"${kind}"`);
  const without = Object.entries(categories)
    .filter(([category]) => category in KIND_OF || category.startsWith("map_name_"))
    .flatMap(([, { values }]) => values ?? [])
    .filter(({ value }) => value === null)
    // Remarks stand in brackets.
    .map(({ display_name }) => ({ name: display_name?.replace(/ \(.*\)$/, "") }));
  return `${NOTICE}
/** The maps are in a file of their own. */
export type ListedKind = ${kinds.join(" | ")};

export interface NameFacts {
  readonly id: string;
  /** What the game shows. Null when it isn't documented. */
  readonly name: string | null;
  readonly status: string;
  readonly ruleset: "NationsAtWar" | "Frontlines" | "AmericanRevolution" | "any" | "unknown";
}

export const NAMES: Readonly<Record<Exclude<ListedKind, "map">, readonly NameFacts[]>> = {
${lists.join("")}};

/** Maps and classes that the game has without anybody having published how config files name them. */
export const WITHOUT_ID: readonly { readonly name: string }[] = [
${rows(without)}];
`;
}

/** The values of a category that have an identifier. */
function named(category: string) {
  return (categories[category]?.values ?? []).flatMap(({ value, display_name, status, ruleset }) =>
    value === null ? [] : [{ id: value, name: display_name, status, ruleset }],
  );
}

function mapsFile(): string {
  const listed = modesOfMaps();
  const maps = Object.keys(categories)
    .filter((category) => category.startsWith("map_name_"))
    .flatMap((category) => {
      const pages = new Map(
        (categories[category]?.values ?? []).map(({ value, valid_with }) => [
          value,
          valid_with?.game_modes_official_maps_page ?? [],
        ]),
      );
      return named(category).map(({ id, name, status, ruleset }) => {
        const modes = [...(listed.get(id) ?? pages.get(id) ?? [])].sort(byText);
        return { id, name, group: category.slice("map_name_".length), status, ruleset, modes };
      });
    })
    .sort((a, b) => byText(a.id, b.id));
  for (const id of listed.keys()) {
    if (!maps.some((map) => map.id === id)) throw new Error(`${id} is not in the enum registry.`);
  }
  return `${NOTICE}
import type { NameFacts } from "./names";

export interface MapFacts extends NameFacts {
  /** The list that it is in. */
  readonly group: string;
  /** The modes that are documented for it. A mode that is missing here is unknown, not wrong. */
  readonly modes: readonly string[];
}

export const MAPS: readonly MapFacts[] = [
${rows(maps)}];
`;
}

/** The table of the official maps, which is the only list of their modes. */
function modesOfMaps(): Map<string, string[]> {
  const text = readFileSync(join(source!, "compatibility.md"), "utf8");
  const [, section = ""] = text.split(/^### 3\.2 .*$/m);
  const maps = new Map<string, string[]>();
  for (const line of section.split(/^### /m)[0]!.split("\n")) {
    const [, id, , , modes] = /^\| `(\w+)` \|([^|]*)\|([^|]*)\|([^|]*)\|/.exec(line) ?? [];
    if (id === undefined || modes === undefined) continue;
    maps.set(
      id,
      modes
        // Remarks stand in brackets.
        .replace(/\(.*\)/, "")
        .match(/\w+/g)
        ?.map((short) => {
          const mode = MODES[short];
          if (mode === undefined) throw new Error(`${id} has the unknown mode ${short}.`);
          return mode;
        }) ?? [],
    );
  }
  if (maps.size !== 93) throw new Error(`The table has ${maps.size} maps. It should have 93.`);
  return maps;
}
