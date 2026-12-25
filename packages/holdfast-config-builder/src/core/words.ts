import { classOf, isKnownName, knownAs, modeOf, sideOf, type NameKind } from "./data/game";
import { keptGroupOf, KEPT_GROUPS, sayKept } from "./data/kept";
import { settingOf } from "./data/settings";
import { ROUND_FIELDS, SERVER_FIELDS } from "./fields";
import { valueOf } from "./read";
import { coverOf, SECRET_SETTINGS } from "./secrets";
import type {
  Config,
  Field,
  KeptLines,
  PlacedLine,
  PlayerRange,
  PlayerRanges,
  Round,
  RoundField,
  RoundValues,
  SecretState,
  ServerField,
  ServerValues,
} from "./types";
import { pointIn, votingModes } from "./write";

/** `1 round`, `2 rounds`. */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** `a, b and c`. */
export function list(words: readonly string[]): string {
  return words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** The same words with a capital letter at the start. */
export function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** `France attacks`, `Allied Powers attack`. */
export function sideDoes(side: string, verb: string, cover?: Cover): string {
  const name = cover ? coveredName("side", side, cover) : nameOf("side", side);
  return `${name} ${sideOf(side)?.isPlural ? verb : `${verb}s`}`;
}

/** `Prussia has no ships`, `Allied Powers have no ships`. */
export function sayNoShips(side: string): string {
  return `${nameOf("side", side)} ${sideOf(side)?.isPlural ? "have" : "has"} no ships`;
}

// ── Fields ──

interface FieldWords<T> {
  readonly label: string;
  /** Inside a sentence, where the label in small letters doesn't read well. */
  readonly noun?: string;
  readonly search?: string;
  readonly say: (value: T, config: Config) => string;
  /** Null when the round doesn't tell. */
  readonly isUsed?: (round: Round) => boolean | null;
  readonly whyUnused?: string;
}

const seconds = (count: number) => plural(count, "second");
const players = (count: number) => plural(count, "player");
const onOff = (isOn: boolean) => (isOn ? "on" : "off");
const allowed = (isAllowed: boolean) => (isAllowed ? "allowed" : "not allowed");
const quoted = (text: string) => (text ? `“${text}”` : "not set");

const modeIs =
  (test: (mode: NonNullable<ReturnType<typeof modeOf>>) => boolean) => (round: Round) => {
    const mode = modeOf(valueOf(round.values.game_mode) ?? "");
    return mode === undefined ? null : test(mode);
  };
const isSea = modeIs((mode) => mode.isSea);
const isLand = modeIs((mode) => !mode.isSea);

const tickets = {
  isUsed: modeIs((mode) => mode.hasTickets),
  whyUnused: "Only used in Army Conquest and Offensive",
};
const arena = { isUsed: modeIs((mode) => mode.isArena), whyUnused: "Only used in Melee Arena" };
/** A rule that people add: a round uses it when it has it. */
const added = { isUsed: () => null, whyUnused: "Add it under Add a rule" };
const addedOnLand = {
  ...added,
  isUsed: (round: Round) => (isLand(round) === false ? false : null),
};
const votes = { search: "map voting", whyUnused: "Only used while voting is on" };

const ROUND_WORDS: { readonly [F in RoundField]: FieldWords<RoundValues[F]> } = {
  map_name: { label: "Map", say: (map) => nameOf("map", map) },
  game_mode: {
    label: "Mode",
    say: (mode) => nameOf("mode", mode),
    search: "game type battlefield siege conquest",
  },
  round_time_minutes: {
    label: "Round time",
    say: (minutes) => (minutes === -1 ? "no time limit" : plural(minutes, "minute")),
    search: "length duration timer minutes",
  },
  faction_attacking: {
    label: "Attackers",
    say: (side) => nameOf("side", side),
    search: "side team faction swap nation",
  },
  faction_defending: {
    label: "Defenders",
    say: (side) => nameOf("side", side),
    search: "side team faction swap nation",
  },
  friendly_fire: {
    label: "Friendly fire",
    say: onOff,
    search: "teammates damage team kill",
  },
  damage_split: {
    label: "Damage sent back",
    say: (percent) => (percent ? `${percent}% goes back to the attacker` : "none"),
    search: "reflect friendly fire percent",
    isUsed: (round) => valueOf(round.values.friendly_fire) ?? null,
    whyUnused: "Only used while friendly fire is on",
  },
  friendly_fire_melee_bounce: {
    label: "Blades bounce off teammates",
    noun: "blade bounce",
    say: onOff,
    search: "melee friendly fire",
    isUsed: (round) => {
      const isOn = valueOf(round.values.friendly_fire);
      return isOn === undefined ? null : !isOn;
    },
    whyUnused: "Only used while friendly fire is off",
  },
  wave_spawn_time_seconds: {
    label: "Respawn",
    say: (count) => `every ${seconds(count)}`,
    search: "wave spawn timer",
  },
  reinforcements_per_faction: {
    label: "Reinforcements",
    say: (count) => `${count} per side`,
    search: "tickets lives pool",
    isUsed: (round) => modeOf(valueOf(round.values.game_mode) ?? "")?.id !== "ArmyConquest",
    whyUnused: "Conquest rounds use tickets instead",
  },
  population: {
    label: "Runs with",
    say: (ranges, config) => sayPlayers(ranges, config),
    search: "players population low medium high verylow playable count",
  },
  spawn_immunity_timer: {
    label: "Spawn protection",
    say: seconds,
    search: "immunity invulnerable",
  },
  wave_spawn_vehicle_time_seconds: {
    label: "Cavalry respawn",
    say: (count) => `every ${seconds(count)}`,
    search: "horse vehicle wave",
    isUsed: (round) => isLand(round) !== false,
    whyUnused: "Not used in sea battles",
  },
  max_player_respawns: {
    label: "Respawns per player",
    say: (count) => (count === -1 ? "unlimited" : String(count)),
    search: "lives maximum",
  },
  allow_midround_spawning: {
    label: "Join after the start",
    noun: "joining after the start",
    say: onOff,
    search: "midround late",
  },
  faction_balancing: {
    label: "Keep sides even",
    noun: "keeping sides even",
    say: onOff,
    search: "balance autobalance teams",
  },
  faction_balancing_discrepancy_amount: {
    label: "Allowed difference",
    say: players,
    search: "balance discrepancy",
    isUsed: (round) => valueOf(round.values.faction_balancing) ?? null,
    whyUnused: "Only used while sides are kept even",
  },
  allow_faction_switching: {
    label: "Changing sides",
    say: allowed,
    search: "switch faction team",
  },
  allow_spectating: { label: "Spectators", say: allowed, search: "watch" },
  maximum_players: { label: "Most players", say: players, search: "maximum limit slots cap" },
  minimum_players: {
    label: "Fewest players",
    say: (count) => (count === -1 ? "no minimum" : players(count)),
    search: "minimum",
  },
  conquest_max_tickets: {
    label: "Ticket limit",
    say: (count) => plural(count, "ticket"),
    search: "score",
    ...tickets,
  },
  conquest_tickets_per_capture: {
    label: "Tickets per capture",
    say: String,
    search: "flag point",
    ...tickets,
  },
  conquest_tick_reward: {
    label: "Tickets per tick",
    say: String,
    search: "hold point",
    ...tickets,
  },
  conquest_ticker_time_seconds: {
    label: "Time between ticks",
    say: seconds,
    search: "interval",
    ...tickets,
  },
  conquest_territory_lock_time_seconds: {
    label: "Lock after a capture",
    say: seconds,
    search: "territory",
    ...tickets,
  },
  amount_of_rounds: { label: "Rounds to win", say: String, search: "best of", ...arena },
  round_spawn_close_timer_seconds: {
    label: "Time to join the first round",
    say: seconds,
    search: "spawn close grace",
    ...arena,
  },
  ships: {
    label: "Ships",
    say: (ships) =>
      ships.length
        ? plural(
            ships.reduce((total, { count }) => total + count, 0),
            "ship",
          )
        : "the map's own ships",
    search: "frigate schooner gunboat ships_preset fleet",
    isUsed: isSea,
    whyUnused: "Only used in sea battles",
  },
  limits: {
    label: "Class limits",
    say: (limits) => (limits.length ? plural(limits.length, "limit") : "none"),
    search: "rifleman surgeon officer spawn point",
    ...added,
  },
  sappers_attacking_starting_materials: {
    label: "Supplies for attacking sappers",
    say: String,
    search: "build materials engineer",
    ...addedOnLand,
  },
  sappers_defending_starting_materials: {
    label: "Supplies for defending sappers",
    say: String,
    search: "build materials engineer",
    ...addedOnLand,
  },
  melee_weapons_only: {
    label: "Melee weapons only",
    say: onOff,
    search: "no shooting swords",
    ...added,
  },
  map_name_override: {
    label: "Name shown to players",
    say: quoted,
    search: "rename map title",
    ...added,
  },
};

const secret =
  (words: { set: string; none: string }) =>
  (state: SecretState): string => {
    switch (state) {
      case "typed":
      case "held":
        return words.set;
      case "placeholder":
        return "a placeholder";
      case "off":
        return words.none;
      case "empty":
        return "empty";
    }
  };
const webhook = {
  say: secret({ set: "set", none: "not set" }),
  search: "discord log channel messages",
};

const SERVER_WORDS: { readonly [F in ServerField]: FieldWords<ServerValues[F]> } = {
  server_name: { label: "Server name", say: quoted },
  server_region: {
    label: "Region",
    say: (region) => nameOf("region", region),
    search: "location europe usa",
  },
  server_password: {
    label: "Join password",
    say: secret({ set: "set", none: "none" }),
    search: "private lock",
  },
  server_admin_password: {
    label: "Admin password",
    say: secret({ set: "your own", none: "not set" }),
    search: "rcon login",
  },
  discord_webhook_warning_id: {
    label: "Warning webhook ID",
    noun: "warning webhook ID",
    ...webhook,
  },
  discord_webhook_warning_token: { label: "Warning webhook token", ...webhook },
  discord_webhook_banmute_id: {
    label: "Ban and mute webhook ID",
    noun: "ban and mute webhook ID",
    ...webhook,
  },
  discord_webhook_banmute_token: { label: "Ban and mute webhook token", ...webhook },
  server_welcome_message: { label: "Welcome message", say: quoted, search: "motd greeting" },
  population_low_min_players: {
    label: "Second range starts at",
    say: players,
    search: "population low threshold bracket",
  },
  population_medium_min_players: {
    label: "Third range starts at",
    say: players,
    search: "population medium threshold bracket",
  },
  population_high_min_players: {
    label: "Fourth range starts at",
    say: players,
    search: "population high threshold bracket",
  },
  map_voting_enabled: {
    label: "Players vote for the next round",
    noun: "voting for the next round",
    say: onOff,
    search: "map voting",
  },
  map_voting_duration: { label: "Voting time", say: seconds, ...votes },
  map_voting_max_choices: {
    label: "Choices per vote",
    say: String,
    ...votes,
    search: "map voting options",
  },
  map_voting_history_count: {
    label: "Recent maps left out",
    say: String,
    ...votes,
    search: "map voting history",
  },
  map_voting_allow_same_map: {
    label: "Allow the same map again",
    noun: "repeats in the vote",
    say: onOff,
    ...votes,
    search: "map voting repeat",
  },
  map_rotation_start_randomise: {
    label: "Shuffle when the server starts",
    noun: "shuffling",
    say: onOff,
    search: "random order randomise",
  },
  network_broadcast_mode: {
    label: "Network mode",
    say: String,
    search: "bandwidth competitive",
  },
  artillery_fieldgun_respawn_timer: {
    label: "Field guns return after",
    say: seconds,
    search: "artillery cannon",
  },
  artillery_rocketlauncher_respawn_timer: {
    label: "Rocket launchers return after",
    say: seconds,
    search: "artillery",
  },
  frontlines_mode: {
    label: "Era",
    say: (isOn) => (isOn ? "Frontlines" : "Nations at War"),
    search: "frontlines ww1 napoleonic",
  },
};

const WORDS: { readonly [F in Field]: Omit<FieldWords<never>, "say"> } = {
  ...ROUND_WORDS,
  ...SERVER_WORDS,
};

/** The name of the control: `Friendly fire`. */
export function labelOf(field: Field): string {
  return WORDS[field].label;
}

/** The control inside a sentence: `keeping sides even`. */
export function nounOf(field: Field): string {
  return WORDS[field].noun ?? WORDS[field].label.toLowerCase();
}

/** Other words that people search for. */
export function searchWordsOf(field: Field): string {
  return WORDS[field].search ?? "";
}

/** A value in words: `every 10 seconds`. Player ranges need the config, for its numbers. */
export function say<F extends RoundField>(field: F, value: RoundValues[F], config: Config): string;
export function say<F extends ServerField>(
  field: F,
  value: ServerValues[F],
  config: Config,
): string;
export function say(field: Field, value: unknown, config: Config): string {
  const words = { ...ROUND_WORDS, ...SERVER_WORDS }[field] as FieldWords<unknown>;
  return words.say(value, config);
}

/** Hides the secrets of a config in a piece of text. */
export type Cover = (text: string) => string;

/**
 * The same for a text that is kept or sent somewhere else. Only what the file says in it is covered,
 * because a gap in the place of a word that is always there would tell the password.
 */
export function sayCovered(field: Field, value: unknown, config: Config, cover: Cover): string {
  const words = (value: unknown) => say(field as RoundField, value as never, config);
  // What is known about a secret, such as `placeholder`, isn't text of the file.
  if (SECRETS.has(field)) return words(value);
  if (typeof value === "string") {
    const isName = !TEXTS.has(field) && isKnownName(value);
    return words(isName ? value : cover(value));
  }
  return words(value).replace(/\d+/g, (digits) => cover(digits));
}

const TEXTS: ReadonlySet<Field> = new Set(
  [...ROUND_FIELDS, ...SERVER_FIELDS].filter(({ kind }) => kind === "text").map(({ id }) => id),
);

/**
 * Whether the mode and the other rules of a round use a setting at all. When they don't tell, because
 * the mode is unknown or a rule isn't clear, a setting counts as used if the round has it.
 */
export function isUsed(round: Round, field: RoundField): boolean {
  const { isUsed: test } = ROUND_WORDS[field];
  if (test === undefined) return true;
  const { state } = round.values[field];
  return test(round) ?? (state === "set" || state === "unclear");
}

/** Why a round doesn't use a setting: `Only used while friendly fire is on`. */
export function whyUnused(field: Field): string {
  return WORDS[field].whyUnused ?? "";
}

// ── Players ──

export const RANGE_NAMES: Readonly<Record<PlayerRange, string>> = {
  verylow: "first",
  low: "second",
  medium: "third",
  high: "fourth",
};

/** Where the ranges start as long as a config doesn't say. */
const RANGE_STARTS = {
  population_low_min_players: 30,
  population_medium_min_players: 50,
  population_high_min_players: 100,
};

function startsOf({ server }: Config): readonly [low: number, medium: number, high: number] {
  const start = (field: keyof typeof RANGE_STARTS) => valueOf(server[field]) ?? RANGE_STARTS[field];
  return [
    start("population_low_min_players"),
    start("population_medium_min_players"),
    start("population_high_min_players"),
  ];
}

/**
 * The four player ranges with their numbers, from what the config says or the game's own numbers.
 * Where nobody can tell the numbers, the label is a name.
 */
export function rangesOf(
  config: Config,
): readonly { id: PlayerRange; from: number; to: number; label: string }[] {
  const [low, medium, high] = startsOf(config);
  const isClear = hasClearRanges(config);
  const range = (id: PlayerRange, from: number, to: number) => {
    const numbers = to === Infinity ? `${from}+` : `${from}–${to}`;
    return { id, from, to, label: isClear ? numbers : `${capital(RANGE_NAMES[id])} range` };
  };
  return [
    range("verylow", 0, low - 1),
    range("low", low, medium - 1),
    range("medium", medium, high - 1),
    range("high", high, Infinity),
  ];
}

/** Whether the numbers of the ranges are the ones that the server uses, as far as anyone can tell. */
export function hasClearRanges(config: Config): boolean {
  const [low, medium, high] = startsOf(config);
  // Nobody has documented what the server makes of numbers that don't climb.
  if (low < 1 || medium <= low || high <= medium) return false;
  return (Object.keys(RANGE_STARTS) as (keyof typeof RANGE_STARTS)[]).every((field) => {
    const { state } = config.server[field];
    return state === "set" || state === "unset";
  });
}

/** The numbers of players that a round runs with, or null when nobody can tell. */
export function spansOf(
  ranges: PlayerRanges,
  config: Config,
): readonly { from: number; to: number }[] | null {
  const all = rangesOf(config);
  if (all.some(({ id }) => ranges[id] === undefined)) return null;
  const on = all.filter(({ id }) => ranges[id]);
  if (on.length > 0 && on.length < all.length && !hasClearRanges(config)) return null;

  const spans: { from: number; to: number }[] = [];
  for (const { from, to } of on) {
    const last = spans[spans.length - 1];
    if (last && from <= last.to + 1) last.to = Math.max(last.to, to);
    else spans.push({ from, to });
  }
  return spans;
}

/** `50 or more players`, `any number of players`, `never`, or `unknown`. */
export function sayPlayers(
  ranges: PlayerRanges,
  config: Config,
  style: "long" | "short" = "long",
): string {
  const isLong = style === "long";
  const spans = spansOf(ranges, config);
  if (spans === null) return "unknown";
  if (spans.length === 0) return isLong ? "never" : "Never runs";
  return spans.map((span) => saySpan(span, isLong)).join(isLong ? ", or " : ", ");
}

function saySpan({ from, to }: { from: number; to: number }, isLong: boolean): string {
  if (from === 0 && to === Infinity) return isLong ? "any number of players" : "";
  if (to === Infinity) return isLong ? `${from} or more players` : `${from}+ players`;
  if (from === 0) return isLong ? `fewer than ${to + 1} players` : `Under ${to + 1} players`;
  return `${from}–${to} players`;
}

/** Whether a round runs with a number of players. */
export function runsWith(round: Round, count: number, config: Config): "yes" | "no" | "unknown" {
  const ranges = valueOf(round.values.population);
  if (ranges === undefined) return "unknown";
  const all = rangesOf(config);
  const answers = hasClearRanges(config)
    ? all.filter(({ from, to }) => count >= from && count <= to)
    : all;
  const first = answers[0] && ranges[answers[0].id];
  if (first === undefined || answers.some(({ id }) => ranges[id] !== first)) return "unknown";
  return first ? "yes" : "no";
}

// ── Lines without a control ──

const settingsOf = (fields: readonly { settings: readonly string[] }[]): ReadonlySet<string> =>
  new Set(fields.flatMap(({ settings }) => settings));
const ROUND_SETTINGS = settingsOf(ROUND_FIELDS);
const SERVER_SETTINGS = settingsOf(SERVER_FIELDS);
const SECRETS: ReadonlySet<string> = new Set(SECRET_SETTINGS);

interface Kind {
  readonly id: string;
  readonly one: string;
  readonly many?: string;
  readonly isMisplaced?: true;
}

const UNKNOWN: Kind = { id: "unknown", one: "line not recognised", many: "lines not recognised" };
const COMMENTS: Kind = { id: "comments", one: "comment", many: "comments" };
const OFF: Kind = { id: "off", one: "switched-off line", many: "switched-off lines" };
const IN_ROUND: Kind = {
  id: "server-settings",
  one: "setting for the whole server, inside this round",
  many: "settings for the whole server, inside this round",
  isMisplaced: true,
};
const OUTSIDE: Kind = {
  id: "round-settings",
  one: "round setting outside the rounds",
  many: "round settings outside the rounds",
  isMisplaced: true,
};
const LATE: Kind = {
  id: "late-settings",
  one: "setting for the whole server, after the first round",
  many: "settings for the whole server, after the first round",
  isMisplaced: true,
};
const LATE_IMPORT: Kind = {
  id: "late-imports",
  one: "shared file outside the rounds",
  many: "shared files outside the rounds",
  isMisplaced: true,
};

/** Few settings of a round can also stand above the first one, where they count for every round. */
const FOR_ALL: Kind = {
  id: "every-round",
  one: "rule for every round",
  many: "rules for every round",
};

/** The order in which they are shown. */
const KINDS: readonly Kind[] = [
  UNKNOWN,
  IN_ROUND,
  OUTSIDE,
  LATE,
  LATE_IMPORT,
  FOR_ALL,
  ...KEPT_GROUPS,
  OFF,
  COMMENTS,
];

/** The lines of a round that have no control, summed up in plain words. */
export function keptLinesOf(round: Pick<Round, "lines">, config: Config): readonly KeptLines[] {
  return sumUp(config, round.lines, ({ content }) => {
    // The class limits below such a comment show what it says.
    if (content.kind === "comment" && pointIn(content.text) !== undefined) return null;
    if (content.kind !== "setting") return kindOf(content);
    const setting = settingOf(content.key);
    if (setting?.scope === "global") return IN_ROUND;
    return ROUND_SETTINGS.has(setting?.name ?? "") ? null : kindOf(content);
  });
}

/** The lines for the whole server that have no control, summed up in plain words. */
export function serverKeptLinesOf(config: Config): readonly KeptLines[] {
  const { files, isNew } = config.doc;
  const late = new Set(linesBetweenRounds(config));
  const modes = config.rounds.map(({ values }) => valueOf(values.game_mode) ?? "");

  return sumUp(config, [...config.serverLines, ...late], (placed) => {
    const { file, line, content } = placed;
    const isLate = late.has(placed);
    if (content.kind === "import") return isLate ? LATE_IMPORT : null;
    const { name = "", scope } = settingOf(content.key) ?? {};
    if (content.kind === "comment") {
      // The control of a secret says when its line is switched off.
      if (content.isOff && !isLate && SECRETS.has(name)) return null;
      // A file that was made here starts with its name.
      return isNew && line === 0 && file === files.entry ? null : kindOf(content);
    }
    if (scope === "rotation") return OUTSIDE;
    if (scope === "global" && isLate) return LATE;
    if (SERVER_SETTINGS.has(name)) return null;
    if (ROUND_SETTINGS.has(name)) return isLate ? OUTSIDE : FOR_ALL;
    // The editor keeps this list in step with the rounds, as long as it is the list of their modes.
    if (name === "map_voting_gameplay_modes" && !isLate && content.value === votingModes(modes)) {
      return null;
    }
    return kindOf(content);
  });
}

function linesBetweenRounds({ doc, lines, rounds }: Config): readonly PlacedLine[] {
  const first = rounds[0];
  if (first === undefined) return [];
  const file = doc.files.entry;
  return (lines.get(file) ?? []).flatMap((content, line) =>
    line < first.from || rounds.some(({ from, end }) => line >= from && line <= end)
      ? []
      : [{ file, line, content }],
  );
}

/** What a line is, for one that has no control. Null for a line that says nothing. */
function kindOf({ kind, key, value, isOff }: PlacedLine["content"]): Kind | null {
  switch (kind) {
    case "setting":
      return keptGroupOf(key, value) ?? UNKNOWN;
    case "other":
      return UNKNOWN;
    case "comment":
      return isOff ? OFF : COMMENTS;
    default:
      return null;
  }
}

/** One entry for each kind of line, and one more for each shared file that has some. */
function sumUp(
  config: Config,
  lines: readonly PlacedLine[],
  kindOfLine: (line: PlacedLine) => Kind | null,
): readonly KeptLines[] {
  const { files } = config.doc;
  const entries = new Map<string, { kind: Kind; shared: string | null; lines: PlacedLine[] }>();
  for (const line of lines) {
    const kind = kindOfLine(line);
    if (kind === null) continue;
    const shared = line.file === files.entry ? null : line.file;
    const id = shared === null ? kind.id : `${kind.id} in ${shared}`;
    const entry = entries.get(id) ?? { kind, shared, lines: [] };
    entry.lines.push(line);
    entries.set(id, entry);
  }
  return [...entries]
    .sort(([, a], [, b]) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind))
    .map(([id, { kind, shared, lines: own }]) => ({
      id,
      kind: kind === OFF ? "off" : kind === COMMENTS ? "comment" : "rule",
      label: sayKept(kind, own.length),
      places: own.map(({ file, line }) => ({ file, line })),
      shared,
      isUnknown: kind === UNKNOWN,
      isMisplaced: kind.isMisplaced ?? false,
      code: coverOf(config)(own.map(({ content }) => content.text).join("\n")).split("\n"),
    }));
}

// ── Names ──

/** The name of a map, mode, side, class, ship or region, or the text itself when it isn't known. */
export function nameOf(kind: NameKind, id: string, style?: "many"): string {
  const many = style === "many" && kind === "class" ? classOf(id)?.many : undefined;
  return many ?? knownAs(kind, id)?.name ?? id;
}

/** The same without secrets. A name that the game has tells none, whatever somebody's password is. */
export function coveredName(kind: NameKind, id: string, cover: Cover, style?: "many"): string {
  return knownAs(kind, id) ? nameOf(kind, id, style) : cover(id);
}
