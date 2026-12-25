import type { Field, PlayerRange, RoundField, ServerField } from "./types";

export type RoundGroup =
  | "top"
  | "spawn"
  | "players"
  | "conquest"
  | "arena"
  | "ships"
  | "limits"
  | "sappers"
  | "melee"
  | "label";
type ServerGroup = "identity" | "ranges" | "next" | "webhooks" | "more";

type FieldKind =
  "number" | "switch" | "choice" | "text" | "secret" | "population" | "ships" | "limits";

export interface FieldInfo<F extends Field = Field> {
  readonly id: F;
  /** The names in the file. More than one for `population` and `ships`. */
  readonly settings: readonly string[];
  readonly kind: FieldKind;
  readonly group: RoundGroup | ServerGroup;
  /** A setting that a round only has after somebody added it. */
  readonly isOptional?: boolean;
}

const info = <F extends Field>(
  id: F,
  kind: FieldKind,
  group: FieldInfo["group"],
  more: { settings?: readonly string[]; isOptional?: boolean } = {},
): FieldInfo<F> => ({ id, kind, group, settings: [id], ...more });

export const PLAYER_RANGES: readonly PlayerRange[] = ["verylow", "low", "medium", "high"];

/** The setting that turns a player range on for a round. */
export function playableIn(range: PlayerRange): string {
  return `population_${range}_playable`;
}

/** The settings of a round that have a control, in the order in which a new round writes them. */
export const ROUND_FIELDS: readonly FieldInfo<RoundField>[] = [
  info("map_name", "choice", "top"),
  info("map_name_override", "text", "label", { isOptional: true }),
  info("game_mode", "choice", "top"),
  info("round_time_minutes", "number", "top"),
  info("faction_attacking", "choice", "top"),
  info("faction_defending", "choice", "top"),
  info("reinforcements_per_faction", "number", "top"),
  info("wave_spawn_time_seconds", "number", "top"),
  info("wave_spawn_vehicle_time_seconds", "number", "spawn"),
  info("spawn_immunity_timer", "number", "spawn"),
  info("max_player_respawns", "number", "spawn"),
  info("allow_midround_spawning", "switch", "spawn"),
  info("faction_balancing", "switch", "players"),
  info("faction_balancing_discrepancy_amount", "number", "players"),
  info("allow_faction_switching", "switch", "players"),
  info("allow_spectating", "switch", "players"),
  info("minimum_players", "number", "players"),
  info("maximum_players", "number", "players"),
  info("friendly_fire", "switch", "top"),
  info("damage_split", "number", "top"),
  info("friendly_fire_melee_bounce", "switch", "top"),
  info("melee_weapons_only", "switch", "melee", { isOptional: true }),
  info("conquest_tick_reward", "number", "conquest"),
  info("conquest_max_tickets", "number", "conquest"),
  info("conquest_ticker_time_seconds", "number", "conquest"),
  info("conquest_tickets_per_capture", "number", "conquest"),
  info("conquest_territory_lock_time_seconds", "number", "conquest"),
  info("amount_of_rounds", "number", "arena"),
  info("round_spawn_close_timer_seconds", "number", "arena"),
  info("ships", "ships", "ships", { settings: ["ships_preset", "ships_spawn"] }),
  info("sappers_attacking_starting_materials", "number", "sappers", { isOptional: true }),
  info("sappers_defending_starting_materials", "number", "sappers", { isOptional: true }),
  info("limits", "limits", "limits", { settings: ["spawn_override"], isOptional: true }),
  info("population", "population", "top", { settings: PLAYER_RANGES.map(playableIn) }),
];

/** A rule that only some modes use. */
export interface ModeRule {
  readonly label: string;
  readonly fields: readonly RoundField[];
  /** Whether a round gets it when its new mode uses it. */
  readonly isNeeded: boolean;
}

const fieldsIn = (group: RoundGroup): readonly RoundField[] =>
  ROUND_FIELDS.filter((field) => field.group === group).map(({ id }) => id);

export const MODE_RULES: readonly ModeRule[] = [
  { label: "Ticket rules", fields: fieldsIn("conquest"), isNeeded: true },
  { label: "Ships", fields: fieldsIn("ships"), isNeeded: true },
  { label: "Arena rounds", fields: fieldsIn("arena"), isNeeded: true },
  { label: "Reinforcements", fields: ["reinforcements_per_faction"], isNeeded: false },
  { label: "Cavalry respawn", fields: ["wave_spawn_vehicle_time_seconds"], isNeeded: false },
  { label: "Sapper supplies", fields: fieldsIn("sappers"), isNeeded: false },
];

/** The settings that change together with a map or a mode. */
export const NAMED_FIELDS = [
  "map_name",
  "game_mode",
  "faction_attacking",
  "faction_defending",
] as const satisfies readonly RoundField[];

/** The settings for the whole server that have a control, in the order in which a new file has them. */
export const SERVER_FIELDS: readonly FieldInfo<ServerField>[] = [
  info("server_name", "text", "identity"),
  info("server_region", "choice", "identity"),
  info("server_admin_password", "secret", "identity"),
  info("server_password", "secret", "identity"),
  info("server_welcome_message", "text", "identity"),
  info("discord_webhook_warning_id", "secret", "webhooks", { isOptional: true }),
  info("discord_webhook_warning_token", "secret", "webhooks", { isOptional: true }),
  info("discord_webhook_banmute_id", "secret", "webhooks", { isOptional: true }),
  info("discord_webhook_banmute_token", "secret", "webhooks", { isOptional: true }),
  info("network_broadcast_mode", "choice", "more"),
  info("frontlines_mode", "switch", "more"),
  info("population_low_min_players", "number", "ranges"),
  info("population_medium_min_players", "number", "ranges"),
  info("population_high_min_players", "number", "ranges"),
  info("artillery_fieldgun_respawn_timer", "number", "more"),
  info("artillery_rocketlauncher_respawn_timer", "number", "more"),
  info("map_rotation_start_randomise", "switch", "next"),
  info("map_voting_enabled", "switch", "next"),
  info("map_voting_duration", "number", "next"),
  info("map_voting_max_choices", "number", "next"),
  info("map_voting_history_count", "number", "next"),
  info("map_voting_allow_same_map", "switch", "next"),
];

const CONTROLS: ReadonlyMap<string, Field> = new Map([
  ...[...SERVER_FIELDS, ...ROUND_FIELDS].flatMap(({ id, settings }) =>
    settings.map((setting): [string, Field] => [setting, id]),
  ),
  // The editor writes this list together with the switch.
  ["map_voting_gameplay_modes", "map_voting_enabled"],
]);

/** The control for a setting, in any letter case. */
export function controlOf(setting: string): Field | undefined {
  return CONTROLS.get(setting.toLowerCase());
}

/** All fields in the order in which people see them in the editor. */
export const SHOWN: readonly Field[] = [
  "map_name",
  "game_mode",
  "round_time_minutes",
  "faction_attacking",
  "faction_defending",
  "friendly_fire",
  "damage_split",
  "friendly_fire_melee_bounce",
  "wave_spawn_time_seconds",
  "reinforcements_per_faction",
  "population",
  "spawn_immunity_timer",
  "wave_spawn_vehicle_time_seconds",
  "max_player_respawns",
  "allow_midround_spawning",
  "faction_balancing",
  "faction_balancing_discrepancy_amount",
  "allow_faction_switching",
  "allow_spectating",
  "maximum_players",
  "minimum_players",
  "conquest_max_tickets",
  "conquest_tickets_per_capture",
  "conquest_tick_reward",
  "conquest_ticker_time_seconds",
  "conquest_territory_lock_time_seconds",
  "amount_of_rounds",
  "round_spawn_close_timer_seconds",
  "ships",
  "limits",
  "sappers_attacking_starting_materials",
  "sappers_defending_starting_materials",
  "melee_weapons_only",
  "map_name_override",
  "server_name",
  "server_region",
  "server_password",
  "server_admin_password",
  "server_welcome_message",
  "discord_webhook_warning_id",
  "discord_webhook_warning_token",
  "discord_webhook_banmute_id",
  "discord_webhook_banmute_token",
  "population_low_min_players",
  "population_medium_min_players",
  "population_high_min_players",
  "map_voting_enabled",
  "map_voting_duration",
  "map_voting_max_choices",
  "map_voting_history_count",
  "map_voting_allow_same_map",
  "map_rotation_start_randomise",
  "network_broadcast_mode",
  "artillery_fieldgun_respawn_timer",
  "artillery_rocketlauncher_respawn_timer",
  "frontlines_mode",
];

function inShownOrder<F extends Field>(fields: readonly FieldInfo<F>[]): readonly FieldInfo<F>[] {
  return fields.toSorted((a, b) => SHOWN.indexOf(a.id) - SHOWN.indexOf(b.id));
}

export const SHOWN_ROUND_FIELDS = inShownOrder(ROUND_FIELDS);
export const SHOWN_SERVER_FIELDS = inShownOrder(SERVER_FIELDS);
