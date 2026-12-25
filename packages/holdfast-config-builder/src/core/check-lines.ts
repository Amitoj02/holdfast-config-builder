/** Problems that lines have wherever they stand, also those without a control. */
import { isListed, shownAs } from "./data/game";
import type { ListedKind } from "./data/generated/names";
import type { Limits } from "./data/generated/settings";
import { keptGroupOf } from "./data/kept";
import { settingOf, type Setting } from "./data/settings";
import { controlOf, SERVER_FIELDS } from "./fields";
import { placeOf, withoutRepeats } from "./lines";
import { codeOf, homeOf, homeOfRound, placesOf, type Home } from "./places";
import { valueOf } from "./read";
import { COVER, isPlaceholder, secretIn, SECRET_SETTINGS, withoutNote } from "./secret-parts";
import type { Config, KeptLines, Line, Place, PlacedLine, Problem, Value } from "./types";
import { keptLinesOf, labelOf, list, serverKeptLinesOf } from "./words";

export function lineProblems(config: Config): readonly Problem[] {
  const kept = [
    ...config.rounds.flatMap((round) => keptLinesOf(round, config)),
    ...serverKeptLinesOf(config),
  ];
  const lines = [...config.lines].flatMap(([file, own]) =>
    own.map((content, line): PlacedLine => ({ file, line, content })),
  );
  return [
    ...openPlaceholders(config, lines),
    ...markersWithNote(config, lines),
    ...unknownLines(config, kept),
    ...misplacedLines(config, kept),
    ...unlistedNames(config, lines, kept),
    ...emptyValues(config, lines, kept),
    ...wrongValues(config, lines),
    ...repeatedSettings(config),
    ...missingMods(config),
    ...leftovers(config, lines),
  ];
}

type Said = Pick<Problem, "level" | "title" | "why" | "help" | "field">;

/** One problem for all of these lines that a round, a shared file or the rest of the main file has. */
function inEachHome<T extends Place>(
  config: Config,
  id: string,
  places: readonly T[],
  say: (places: readonly T[]) => Said,
): readonly Problem[] {
  const homes = new Map<string, { readonly home: Home; readonly places: T[] }>();
  for (const place of withoutRepeats(places)) {
    const home = homeOf(config, place);
    const known = homes.get(home.id);
    if (known) known.places.push(place);
    else homes.set(home.id, { home, places: [place] });
  }
  return [...homes.values()].map(({ home, places }) =>
    problemAt(config, id, home, places, say(places)),
  );
}

function problemAt(
  config: Config,
  id: string,
  home: Home,
  places: readonly Place[],
  said: Said,
): Problem {
  return {
    ...said,
    id: `${id}:${home.id}`,
    title: `${home.title}: ${said.title}`,
    code: codeOf(config, places),
    round: home.round,
    places: places.map(placeOf),
  };
}

const keyOf = ({ file, line }: Place) => `${line} ${file}`;

/** The editor shows a shared file only as text, so that is where its lines are found. */
const isShared = ({ doc }: Config, places: readonly Place[]) =>
  places.some(({ file }) => file !== doc.files.entry);

/** The control that has these lines. Lines of several are found in the text. */
function fieldOf(
  config: Config,
  lines: readonly PlacedLine[],
  kept: readonly KeptLines[],
): Problem["field"] {
  if (isShared(config, lines)) return undefined;
  const keptPlaces = new Set(kept.flatMap(({ places }) => places).map(keyOf));
  const [field, ...others] = new Set(
    lines.map((line) => (keptPlaces.has(keyOf(line)) ? "kept" : controlOf(line.content.key))),
  );
  return others.length > 0 ? undefined : field;
}

/** For naming a piece of some lines. It can be a part of a password that is covered in the line. */
function shownIn(config: Config, places: readonly Place[]): (piece: string) => string {
  const code = codeOf(config, places).join("\n");
  return (piece) => (code.includes(piece) ? piece : COVER);
}

/** Placeholders where a password or a webhook belongs, except those that a control shows. */
function openPlaceholders(config: Config, lines: readonly PlacedLine[]): readonly Problem[] {
  const shown = new Set(
    SECRET_SETTINGS.map((setting) => config.server[setting])
      .filter((value) => valueOf(value) === "placeholder")
      .flatMap(placesOf)
      .map(keyOf),
  );
  const open = lines.filter((line) => {
    const secret = secretIn(line.content.text);
    if (secret === null || secret.setting === null || !secret.isOn) return false;
    return isPlaceholder(withoutNote(secret.value)) && !shown.has(keyOf(line));
  });
  return inEachHome(config, "placeholder", open, ({ length }) => ({
    level: "block",
    title:
      length === 1
        ? "a placeholder stands where a password or webhook belongs"
        : `${length} placeholders stand where passwords or webhooks belong`,
    why:
      length === 1
        ? "It only holds the place of the real value. Type that under Edit as text, or take the line out."
        : "They only hold the place of the real values. Type those under Edit as text, or take the lines out.",
    help: "edit-text",
  }));
}

function markersWithNote(config: Config, lines: readonly PlacedLine[]): readonly Problem[] {
  const noted = lines.filter(({ content: { kind, tail } }) => {
    return (kind === "start" || kind === "end") && tail !== "";
  });
  return inEachHome(config, "marker", noted, ({ length }) => ({
    level: "block",
    title: `${length === 1 ? "a note stands" : "notes stand"} behind the start or the end of the round`,
    why: "Whether the server still sees the round then is not documented. Put the note on a line of its own under Edit as text.",
    help: "edit-text",
  }));
}

function unknownLines(config: Config, kept: readonly KeptLines[]): readonly Problem[] {
  const unknown = kept.filter(({ isUnknown }) => isUnknown).flatMap(({ places }) => places);
  return inEachHome(config, "unknown", unknown, (lines) => ({
    level: "warn",
    title:
      lines.length === 1 ? "one line isn't recognised" : `${lines.length} lines aren't recognised`,
    why:
      lines.length === 1
        ? "It stays exactly as written, in the same place. The builder cannot tell whether the server accepts it."
        : "They stay exactly as written, in the same place. The builder cannot tell whether the server accepts them.",
    field: isShared(config, lines) ? undefined : "kept",
  }));
}

function misplacedLines(config: Config, kept: readonly KeptLines[]): readonly Problem[] {
  // A file without rounds is mostly a shared file that somebody opened by itself.
  if (config.rounds.length === 0) return [];
  const misplaced = kept.filter(({ isMisplaced }) => isMisplaced).flatMap(({ places }) => places);
  return inEachHome(config, "misplaced", misplaced, (lines) => ({
    level: "warn",
    title: `${lines.length === 1 ? "one line is" : `${lines.length} lines are`} in the wrong place`,
    why: "Settings for the whole server belong above the first round, and rules for a round belong inside it. What the server does with them anywhere else is not documented.",
    field: isShared(config, lines) ? undefined : "kept",
  }));
}

// ── Names ──

/** What one name of a kind is, and what several are. */
const LISTED: Readonly<Record<ListedKind, readonly [one: string, many: string]>> = {
  map: ["map", "maps"],
  mode: ["mode", "modes"],
  side: ["side", "sides"],
  class: ["class", "classes"],
  ship: ["ship", "ships"],
  region: ["region", "regions"],
  artillery: ["type of artillery", "types of artillery"],
};

/** Names that the registry doesn't have. Most of them are misspelled. */
function unlistedNames(
  config: Config,
  lines: readonly PlacedLine[],
  kept: readonly KeptLines[],
): readonly Problem[] {
  // A mod brings maps and modes of its own, and a missing file may be the one that loads it.
  const isModded =
    config.missing.length > 0 ||
    lines.some(({ content: { kind, key } }) => {
      return kind === "setting" && /^(?:mods_installed|load_mod)/i.test(key);
    });
  const unlisted = lines.flatMap((line) => {
    if (isLeftover(line.content)) return [];
    const names = unlistedIn(line.content).filter(
      ({ kind }) => !isModded || (kind !== "map" && kind !== "mode"),
    );
    return names.length > 0 ? [{ ...line, names }] : [];
  });

  return inEachHome(config, "unlisted", unlisted, (lines) => {
    const named = new Map(lines.flatMap(({ names }) => names).map((name) => [name.text, name]));
    const names = [...named.values()];
    const [kind, ...otherKinds] = new Set(names.map(({ kind }) => kind));
    const [one, many] = kind && otherKinds.length === 0 ? LISTED[kind] : ["name", "names"];
    const isOne = names.length === 1;
    const shown = shownIn(config, lines);
    return {
      level: "warn",
      title: `${list(names.map(({ text }) => shown(text)))} ${isOne ? `isn't a ${one}` : `aren't ${many}`} that Holdfast lists`,
      why: [
        ...names.flatMap(({ text, id }) =>
          id ? [`In config files, ${shown(text)} is ${id}.`] : [],
        ),
        `${lines.length === 1 ? "The line stays" : "The lines stay"} as written.`,
        `The server may not know ${isOne ? "this name, so its" : "these names, so their"} spelling is worth a look.`,
      ].join(" "),
      field: fieldOf(config, lines, kept),
    };
  });
}

/** The names in a line that the registry doesn't have. `id` is for one that people see in the game. */
function unlistedIn({ kind, key, value }: Line) {
  const { names = [] } = (kind === "setting" && settingOf(key)) || {};
  const words = value.split(/[ \t]+/);
  return names.flatMap(({ kind, at }) => {
    const texts = at === "all" ? [value] : at === "each" ? words : words.slice(at, at + 1);
    return texts.flatMap((text) => {
      if (text === "" || isListed(text)) return [];
      const id = kind === "artillery" ? undefined : shownAs(kind, text)?.id;
      // The round has a problem of its own then, with a button that writes the right name.
      return id && at === "all" ? [] : [{ kind, text, id }];
    });
  });
}

// ── Values ──

/** Nobody knows whether a note right behind the name is the value. */
const isEmpty = ({ value, tail }: Line) => value === "" && tail === "";

/** Settings without a value, except those where a control says by itself that it can't read them. */
function emptyValues(
  config: Config,
  lines: readonly PlacedLine[],
  kept: readonly KeptLines[],
): readonly Problem[] {
  const unclear = new Set(
    [config.server, ...config.rounds.map(({ values }) => values)]
      .flatMap((values): Value<unknown>[] => Object.values(values))
      .filter(({ state }) => state === "unclear")
      .flatMap(placesOf)
      .map(keyOf),
  );
  const empty = lines.filter((line) => {
    const { kind, key } = line.content;
    const isKnown = kind === "setting" && settingOf(key) !== undefined;
    return isKnown && isEmpty(line.content) && !unclear.has(keyOf(line));
  });
  return inEachHome(config, "novalue", empty, (lines) => ({
    level: "warn",
    title:
      lines.length === 1 ? "one setting has no value" : `${lines.length} settings have no value`,
    why:
      lines.length === 1
        ? "What the server does with it is not documented. Give it a value, or take the line out under Edit as text."
        : "What the server does with them is not documented. Give them values, or take the lines out under Edit as text.",
    help: "edit-text",
    field: fieldOf(config, lines, kept),
  }));
}

/** Values outside a documented range, and those that a setting without a control can't have. */
function wrongValues(config: Config, lines: readonly PlacedLine[]): readonly Problem[] {
  const wrong = lines.flatMap((line) => {
    const { kind, key, value } = line.content;
    const setting = kind === "setting" ? settingOf(key) : undefined;
    if (setting === undefined || isEmpty(line.content)) return [];
    // Spawn protection is a problem of its own, with a button that sets it.
    if (setting.name === "spawn_immunity_timer") return [];
    const wrongs = isWrong(setting, value) ? [{ limits: setting }] : wrongWordsIn(setting, value);
    return wrongs.length > 0 ? [{ ...line, setting, wrongs }] : [];
  });
  return inEachHome(config, "value", wrong, (lines) => {
    const shown = shownIn(config, lines);
    const settings = [...new Set(lines.map(({ setting }) => setting))];
    const fields = settings.map(({ name }) => SERVER_FIELDS.find(({ id }) => id === name)?.id);
    const [field] = fields;
    const takes = lines.flatMap(({ setting, wrongs }) => {
      const own = fields[settings.indexOf(setting)];
      const name = own ? `“${labelOf(own)}”` : setting.name;
      return wrongs.map(({ word, limits }) => {
        const where = word === undefined ? "" : `Where ${shown(word)} stands, `;
        return `${where}${name} takes ${rangeOf(limits)}.`;
      });
    });
    return {
      level: "warn",
      title:
        lines.length === 1
          ? "one value doesn't fit its setting"
          : `${lines.length} values don't fit their settings`,
      why: `${[...new Set(takes)].join(" ")} What the server does with anything else is not documented.`,
      ...(fields.length === 1 && field !== undefined && { field }),
    };
  });
}

/** What is wrong in a line. Without a `word` it is the whole value. */
interface Wrong {
  readonly word?: string;
  readonly limits: Limits & Partial<Pick<Setting, "kind" | "words">>;
}

function isWrong({ name, kind, min, max, words }: Setting, value: string): boolean {
  const number = value === "" ? NaN : Number(value);
  if ((min !== undefined && number < min) || (max !== undefined && number > max)) return true;
  // A control says by itself when it can't read its value.
  if (keptGroupOf(name, value) === undefined) return false;
  if (words) return !words.some((word) => word.toLowerCase() === value.toLowerCase());
  if (kind === "switch") return !/^(?:true|false)$/i.test(value);
  if (kind === "decimal") return Number.isNaN(number);
  return kind === "number" && !/^-?\d+$/.test(value);
}

/** The words with limits of their own that are outside of them, or that are no number at all. */
function wrongWordsIn({ parts = [] }: Setting, value: string): readonly Wrong[] {
  const words = value.split(/[ \t]+/);
  return parts.flatMap((limits) => {
    const { after, at, min = -Infinity, max = Infinity } = limits;
    const word = words[at];
    if (!word || (after && after.toLowerCase() !== words[0]!.toLowerCase())) return [];
    return Number(word) >= min && Number(word) <= max ? [] : [{ word, limits }];
  });
}

function rangeOf({ kind, min, max, words }: Wrong["limits"]): string {
  if (min !== undefined && max !== undefined) return `a number from ${min} to ${max}`;
  if (min !== undefined) return `a number of ${min} or more`;
  if (words) return `one of these: ${list(words)}`;
  if (kind === "switch") return "true or false";
  return kind === "decimal" ? "a number" : "a whole number";
}

// ── Lines that belong together ──

/** For settings that can stand in a round more than once: how many words tell two of them apart. */
const KEY_WORDS: Readonly<Record<string, number>> = {
  spawn_override: 2,
  artillery_spawn_override: 1,
  capture_point_override: 1,
  sappers_buildlimit: 2,
  starting_weapons_selection_override: 2,
  firearm_ammo_override: 3,
  ships_health_detail_override: 2,
  ships_spawn_detail_override: 3,
  fol_default: 1,
  fol_class: 2,
};

/** Settings that stand twice in the same part with different values, unless a control says so. */
function repeatedSettings(config: Config): readonly Problem[] {
  const parts = [
    { home: { id: "server", title: "Whole server" }, lines: config.serverLines },
    ...config.rounds.map((round) => ({ home: homeOfRound(config, round), lines: round.lines })),
  ];
  return parts.flatMap(({ home, lines }) => {
    const places = repeatsIn(lines);
    const [first] = places;
    if (first === undefined) return [];
    const isInOneFile = places.every(({ file }) => file === first.file);
    const said: Said = {
      level: "warn",
      title: "a setting is there more than once",
      why: "The lines say different things, and which one counts is not documented. Keep the one that you want.",
      help: "edit-text",
    };
    return [problemAt(config, "twice", isInOneFile ? homeOf(config, first) : home, places, said)];
  });
}

function repeatsIn(lines: readonly PlacedLine[]): readonly PlacedLine[] {
  const byKey = new Map<string, PlacedLine[]>();
  for (const line of lines) {
    const { kind, key, value } = line.content;
    const setting = kind === "setting" ? settingOf(key) : undefined;
    if (setting === undefined) continue;
    const words = KEY_WORDS[setting.name];
    const isSingle = setting.repeats === false && keptGroupOf(key, value) !== undefined;
    if (words === undefined && !isSingle) continue;
    const said = value.toLowerCase().split(/[ \t]+/);
    const id = [setting.name, ...said.slice(0, words ?? 0)].join(" ");
    const same = byKey.get(id);
    if (same) same.push(line);
    else byKey.set(id, [line]);
  }
  const plain = ({ content }: PlacedLine) => content.value.toLowerCase().replace(/[ \t]+/g, " ");
  return withoutRepeats(
    [...byKey.values()].filter((same) => new Set(same.map(plain)).size > 1).flat(),
  );
}

/** Mods that a round loads and that the server isn't told to install. */
function missingMods(config: Config): readonly Problem[] {
  // The missing file may be the one that names them.
  if (config.missing.length > 0) return [];
  const wordsOf = (lines: readonly PlacedLine[], name: RegExp) =>
    lines
      .filter(({ content }) => content.kind === "setting" && name.test(content.key))
      .map((line) => ({ ...line, mods: line.content.value.split(/[ \t]+/) }));
  const installed = new Set(
    wordsOf(config.serverLines, /^mods_installed(?:_server_only)?$/i).flatMap(({ mods }) => mods),
  );
  const missing = config.rounds
    .flatMap(({ lines }) => wordsOf(lines, /^load_mod(?:_client_only|_server_only)?$/i))
    .map((line) => ({ ...line, mods: line.mods.filter((mod) => !installed.has(mod)) }))
    .filter(({ mods }) => mods.length > 0);
  return inEachHome(config, "mods", missing, (lines) => {
    const { size } = new Set(lines.flatMap(({ mods }) => mods));
    return {
      level: "warn",
      title: size === 1 ? "one mod isn't installed" : `${size} mods aren't installed`,
      why: "A round can only load a mod that the server installs. Name it in a mods_installed line above the first round.",
      help: "edit-text",
    };
  });
}

// ── Text that somebody was meant to replace ──

/** Markup such as `<b>` or `<BR>` is no placeholder, and `todo` or `example` is an ordinary word. */
const LEFTOVER = /<[A-Z][A-Z\d_]{2,}>|\(hidden\)|\b(?:TODO|FIXME|XXX|EXAMPLE|PLACEHOLDER)\b/;
const LEFTOVER_WORD = /\b(?:changeme|replaceme|yourvalue)\b/i;
/** Discord mentions are written as `<@!1>`, and a mod decides what its settings can hold. */
const HOLDS_ANYTHING: ReadonlySet<string> = new Set([
  "discord_webhook_banmute_tag_admin",
  "discord_webhook_warning_tag_admin",
  "mod_variable",
  "mod_variable_local",
]);

function isLeftover({ kind, key, value, text }: Line): boolean {
  if (kind !== "setting") return false;
  const { name = "", isText = true } = settingOf(key) ?? {};
  const hasMarkup = isText || HOLDS_ANYTHING.has(name);
  const isLeft =
    LEFTOVER.test(value) || LEFTOVER_WORD.test(value) || (!hasMarkup && /<[^<>]*>/.test(value));
  return isLeft && (secretIn(text)?.setting ?? null) === null;
}

function leftovers(config: Config, lines: readonly PlacedLine[]): readonly Problem[] {
  const left = lines.filter(({ content }) => isLeftover(content));
  return inEachHome(config, "leftover", left, ({ length }) => ({
    level: "warn",
    title: length === 1 ? "one line has a placeholder" : `${length} lines have a placeholder`,
    why:
      length === 1
        ? "The server takes it as it is written, and players may see it. Put the real text in its place."
        : "The server takes them as they are written, and players may see them. Put the real text in their place.",
    help: "edit-text",
  }));
}
