import type { ConfigFiles } from "./files";

// ── One line ──

export interface Line {
  /** `other` is a line that nobody can read, such as one that starts with a number. */
  readonly kind: "blank" | "comment" | "setting" | "start" | "end" | "import" | "other";
  /** The line as it is written, without its ending. */
  readonly text: string;
  readonly ending: "" | "\n" | "\r\n" | "\r";
  /** The name of the setting as the file spells it, also when a `#` switches it off. */
  readonly key: string;
  /** The value without the blanks around it and without `tail`. */
  readonly value: string;
  /** Where the value starts in `text`. */
  readonly valueAt: number;
  /** A `#` or `//` after the value with all that follows. Nobody knows whether the server reads it. */
  readonly tail: string;
  /** A comment that holds a known setting, such as `#server_password abc`. */
  readonly isOff: boolean;
}

/** Where a line is. Lines are counted from 0. */
export interface Place {
  readonly file: string;
  readonly line: number;
}

/** A line of a round or of the part for the whole server, with shared files put in their place. */
export interface PlacedLine extends Place {
  readonly content: Line;
}

// ── What a config says ──

export type PlayerRange = "verylow" | "low" | "medium" | "high";

/** A range that isn't set, or can't be told, is missing. */
export type PlayerRanges = Readonly<Partial<Record<PlayerRange, boolean>>>;

/** One `ships_spawn` line. */
export interface ShipLine {
  readonly ship: string;
  readonly count: number;
  readonly side: string;
  readonly color: number | null;
  /** The line that it stands on, or null for one that isn't written yet. */
  readonly place: Place | null;
}

/** One `spawn_override` line. */
export interface ClassLimit {
  readonly point: string;
  readonly class: string;
  readonly count: number;
  /** Who uses the spawn point. Only known when the comment above says so. */
  readonly usedBy: "attackers" | "defenders" | null;
  /** The line that it stands on, or null for one that isn't written yet. */
  readonly place: Place | null;
}

/**
 * The settings of a round that have a control, by their name in the file. `population` stands for
 * the four `population_*_playable` settings, `ships` for `ships_preset` with its `ships_spawn` lines
 * and `limits` for all `spawn_override` lines. Names of maps, modes and sides are the registry's
 * spelling when they are known in any spelling, and otherwise what the file says.
 */
export interface RoundValues {
  readonly map_name: string;
  readonly game_mode: string;
  readonly round_time_minutes: number;
  readonly faction_attacking: string;
  readonly faction_defending: string;
  readonly friendly_fire: boolean;
  readonly damage_split: number;
  readonly friendly_fire_melee_bounce: boolean;
  readonly wave_spawn_time_seconds: number;
  readonly reinforcements_per_faction: number;
  readonly population: PlayerRanges;
  readonly spawn_immunity_timer: number;
  readonly wave_spawn_vehicle_time_seconds: number;
  readonly max_player_respawns: number;
  readonly allow_midround_spawning: boolean;
  readonly faction_balancing: boolean;
  readonly faction_balancing_discrepancy_amount: number;
  readonly allow_faction_switching: boolean;
  readonly allow_spectating: boolean;
  readonly maximum_players: number;
  readonly minimum_players: number;
  readonly conquest_max_tickets: number;
  readonly conquest_tickets_per_capture: number;
  readonly conquest_tick_reward: number;
  readonly conquest_ticker_time_seconds: number;
  readonly conquest_territory_lock_time_seconds: number;
  readonly amount_of_rounds: number;
  readonly round_spawn_close_timer_seconds: number;
  readonly ships: readonly ShipLine[];
  readonly limits: readonly ClassLimit[];
  readonly sappers_attacking_starting_materials: number;
  readonly sappers_defending_starting_materials: number;
  readonly melee_weapons_only: boolean;
  readonly map_name_override: string;
}
export type RoundField = keyof RoundValues;

/** The settings for the whole server that have a control, by their name in the file. */
export interface ServerValues {
  readonly server_name: string;
  readonly server_region: string;
  /** Secrets are told as what is there, never as their value. See {@link SecretState}. */
  readonly server_password: SecretState;
  readonly server_admin_password: SecretState;
  readonly discord_webhook_warning_id: SecretState;
  readonly discord_webhook_warning_token: SecretState;
  readonly discord_webhook_banmute_id: SecretState;
  readonly discord_webhook_banmute_token: SecretState;
  readonly server_welcome_message: string;
  readonly population_low_min_players: number;
  readonly population_medium_min_players: number;
  readonly population_high_min_players: number;
  readonly map_voting_enabled: boolean;
  readonly map_voting_duration: number;
  readonly map_voting_max_choices: number;
  readonly map_voting_history_count: number;
  readonly map_voting_allow_same_map: boolean;
  readonly map_rotation_start_randomise: boolean;
  readonly network_broadcast_mode: string;
  readonly artillery_fieldgun_respawn_timer: number;
  readonly artillery_rocketlauncher_respawn_timer: number;
  readonly frontlines_mode: boolean;
}
export type ServerField = keyof ServerValues;
export type Field = RoundField | ServerField;

/**
 * `typed`: a real value is in the file. `held`: the page kept it back and sent a mark instead.
 * `placeholder`: the line holds text such as `<ADMIN_PASSWORD>`. `off`: only a switched-off line.
 * `empty`: the line has no value.
 */
export type SecretState = "typed" | "held" | "placeholder" | "off" | "empty";

/** What a config says about one setting. */
export type Value<T> =
  | {
      readonly state: "set";
      readonly value: T;
      /** As the file spells it. Empty for a secret. */
      readonly raw: string;
      readonly places: readonly Place[];
      /** The shared file that sets it, or null when the main file does. */
      readonly shared: string | null;
    }
  | { readonly state: "unset" }
  /** A shared file that may set it is missing. */
  | { readonly state: "unknown"; readonly missing: readonly string[] }
  /** Nobody can say what the server makes of these lines, so they are shown and not edited. */
  | {
      readonly state: "unclear";
      readonly reason: "twice" | "tail" | "unreadable";
      /** What each line says, as written. Empty strings for a secret. */
      readonly raws: readonly string[];
      readonly places: readonly Place[];
    };

export type ValuesOf<T> = { readonly [F in keyof T]: Value<T[F]> };

export interface Round {
  /** Stays the same while the round is edited, moved or undone. */
  readonly id: string;
  /** Its place in the rotation, from 1. */
  readonly number: number;
  /** In the main file: the first comment directly above it, `!map_rotation start` and `end`. */
  readonly from: number;
  readonly start: number;
  readonly end: number;
  /** The files that it imports, as the lines name them. */
  readonly imports: readonly string[];
  /** Everything between the markers, with shared files put in their place. */
  readonly lines: readonly PlacedLine[];
  readonly values: ValuesOf<RoundValues>;
}

export interface StructureProblem {
  readonly reason:
    "unclosed" | "nested" | "stray-end" | "imports-itself" | "imports-another" | "round-in-shared";
  readonly place: Place;
}

/** A config as it can be shown: what every control says and which line says it. */
export interface Config {
  readonly doc: Doc;
  /** The lines of every file, by the file's name. */
  readonly lines: ReadonlyMap<string, readonly Line[]>;
  readonly rounds: readonly Round[];
  readonly server: ValuesOf<ServerValues>;
  /** Everything before the first round, with shared files put in their place. */
  readonly serverLines: readonly PlacedLine[];
  /** Shared files that are imported and not there. */
  readonly missing: readonly string[];
  /** Set when rounds can't be told apart. Then nothing can be edited except the text. */
  readonly broken: StructureProblem | null;
}

// ── What is edited ──

/** What belongs to a round and has no place in the file. */
export interface RoundMeta {
  readonly id: string;
  /** The round that it was copied from. */
  readonly copyOf?: string;
  /** Lines that its mode doesn't use, the newest first. They come back when the mode does. */
  readonly aside?: readonly AsideLine[];
  /** Values that another map or mode changed, so that they can go back to exactly what they were. */
  readonly swapped?: readonly SwappedValue[];
  /** Modes that it had without the rules that they use. Going back to one doesn't add them. */
  readonly without?: readonly { readonly mode: string; readonly field: RoundField }[];
  /** Modes that it had with rules or sides that they don't use. Going back to one leaves them there. */
  readonly unused?: readonly { readonly mode: string; readonly field: RoundField }[];
}

export interface AsideLine {
  /** The whole line, with its ending. */
  readonly raw: string;
  /** The lines of the round above it, as written, from the start marker on. */
  readonly above: readonly string[];
}

export interface SwappedValue {
  /** The name of the setting, in small letters. */
  readonly key: string;
  /** As written before and after. */
  readonly was: string;
  readonly now: string;
  /** For a map: the mode that the round had there. */
  readonly mode?: string | undefined;
}

/** The config that is being edited. It never changes; every edit returns a new one. */
export interface Doc {
  readonly name: string;
  /** Made here, so the file is called after the name. A file that was opened keeps its own. */
  readonly isNew: boolean;
  readonly files: ConfigFiles;
  /** One for each round of the main file, in the same order. */
  readonly rounds: readonly RoundMeta[];
  /**
   * The secrets of files that came from outside, and of the config whose place they took. They are
   * still in use there, so they stay hidden when an edit puts another value in their place.
   */
  readonly oldSecrets: ReadonlySet<string>;
}

/** For an edit that would change a shared file: everywhere it is read, or only in this round. */
export type SharedChoice = "everywhere" | "here";

export type EditResult =
  | {
      readonly kind: "done";
      readonly doc: Doc;
      /** What was done, for the undo button: `turn on friendly fire in round 2`. Never a secret. */
      readonly label: string;
      /** The rounds that were added or changed, by id. */
      readonly touched: readonly string[];
    }
  /** The edit is in shared files. Call the function again with a {@link SharedChoice}. */
  | {
      readonly kind: "ask";
      /** The files that it would change, mostly one. */
      readonly files: readonly string[];
      /** The numbers of the rounds that read one of them. Empty when the whole server does. */
      readonly rounds: readonly number[];
    }
  /** It can't be done. `why` is a sentence for people. */
  | { readonly kind: "refused"; readonly why: string }
  | { readonly kind: "same" };

// ── Problems and changes ──

export interface Problem {
  /** Stays the same while the problem is there, whatever else is edited. */
  readonly id: string;
  /** `block`: has to be fixed before the config leaves the editor. */
  readonly level: "block" | "warn";
  readonly title: string;
  readonly why: string;
  /** Lines from the file that it is about, without secrets. */
  readonly code?: readonly string[];
  readonly round?: string;
  /** The control that it is about. `kept`: lines without a control. `imports`: a shared file. */
  readonly field?: Field | "kept" | "imports";
  readonly places: readonly Place[];
  readonly fix?: {
    readonly label: string;
    readonly run: (doc: Doc, shared?: SharedChoice) => EditResult;
  };
  /** What helps: adding a map, adding the shared file, or editing the text. */
  readonly help?: "add-map" | "add-file" | "edit-text";
  /** The shared file that is missing, for `add-file`. */
  readonly file?: string;
}

export interface Change {
  readonly kind: "new" | "edit" | "gone";
  /** `Round 3, Fort Christina`, `Whole server` or the name of a shared file. */
  readonly title: string;
  readonly text: string;
  readonly round?: string;
  readonly field?: Field | "kept" | "imports";
}

/** A line for showing the file. Secrets are covered. */
export interface SourceLine {
  /** From 1. */
  readonly number: number;
  readonly kind: Line["kind"];
  readonly text: string;
  /** Where the value starts and ends in `text`, for coloring. Both 0 when there is none. */
  readonly valueAt: number;
  readonly valueEnd: number;
  readonly isChanged: boolean;
  readonly isSecret: boolean;
  /** The registry doesn't know this setting. */
  readonly isUnknown: boolean;
  readonly round?: string;
  /** The control that shows this line. */
  readonly field?: Field | "kept" | "imports";
}

/** Lines without a control, summed up: `120 placed objects`. */
export interface KeptLines {
  readonly id: string;
  /** Rules, rules that are switched off, or comments. */
  readonly kind: "rule" | "off" | "comment";
  readonly label: string;
  readonly places: readonly Place[];
  /** The shared file that they are in, or null. */
  readonly shared: string | null;
  /** The registry doesn't know the setting. `code` is what the lines say, without secrets. */
  readonly isUnknown: boolean;
  /** The lines belong into another part of the file: into a round, or above the first one. */
  readonly isMisplaced: boolean;
  readonly code: readonly string[];
}
