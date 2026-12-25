/** Plain words for the settings that have no control, for summing up their lines. */
import { settingOf } from "./settings";

interface KeptGroup {
  readonly id: string;
  readonly settings: readonly string[];
  /** What one line is, and what several are. Without `many` the words fit any number of lines. */
  readonly one: string;
  readonly many?: string;
  /** For a setting whose value says what the line is about. */
  readonly value?: RegExp;
}

/** The first group that fits a line counts. The order is the one in which they are shown. */
export const KEPT_GROUPS: readonly KeptGroup[] = [
  {
    id: "spawn-areas",
    settings: ["objects_override"],
    value: /^(?:ship)?spawnsection\b/i,
    one: "placed spawn area",
    many: "placed spawn areas",
  },
  { id: "objects", settings: ["objects_override"], one: "placed object", many: "placed objects" },
  {
    id: "capture-points",
    settings: ["capture_point_override"],
    one: "changed capture point",
    many: "changed capture points",
  },
  {
    id: "artillery-places",
    settings: ["artillery_spawn_override"],
    one: "changed place for artillery",
    many: "changed places for artillery",
  },
  {
    id: "timed-commands",
    settings: ["rc"],
    value: /^delayed\b/i,
    one: "timed command",
    many: "timed commands",
  },
  {
    id: "commands",
    settings: ["rc"],
    one: "command at the start of the round",
    many: "commands at the start of the round",
  },
  {
    id: "weather",
    settings: [
      "nature_preset",
      "weather_preset",
      "weather_dynamic",
      "time_hour",
      "time_dynamic",
      "wind_direction",
      "wind_strength",
    ],
    one: "weather and time of day",
  },
  {
    id: "weapons",
    settings: [
      "starting_weapons_selection_override",
      "starting_weapons_override",
      "starting_weapons_bayonet_enabled",
    ],
    one: "rule for starting weapons",
    many: "rules for starting weapons",
  },
  {
    id: "ammunition",
    settings: ["firearm_ammo_override", "weapon_class_ammo_override"],
    one: "rule for ammunition",
    many: "rules for ammunition",
  },
  {
    id: "grenades",
    settings: ["grenade_abilities_enabled", "grenades_damage_artillery"],
    one: "rules for grenades",
  },
  {
    id: "artillery",
    settings: [
      "artillery_spawn_sections_enabled",
      "arty_claiming_notifications",
      "arty_firing_start_time",
      "arty_on_arty_start_time",
    ],
    one: "rules for artillery",
  },
  {
    id: "build-limits",
    settings: ["sappers_buildlimit"],
    one: "build limit for sappers",
    many: "build limits for sappers",
  },
  {
    id: "all-charge",
    settings: [
      "all_charge_auto_trigger_mode",
      "all_charge_time_trigger",
      "all_charge_trigger_delay",
      "all_charge_percent_players_trigger",
      "all_charge_percent_trigger_min_players_needed",
      "all_charge_slow_cavalry",
      "all_charge_block_artillery_fire",
      "all_charge_block_pistol_fire",
    ],
    one: "rules for the all charge",
  },
  {
    id: "firing-in-line",
    settings: [
      "fol_enabled",
      "fol_default",
      "fol_class",
      "fol_fire_block_duration",
      "fol_ghost_duration",
      "fol_skirmish_distance_threshold",
      "fol_slap_damage",
    ],
    one: "rules for firing out of line",
  },
  {
    id: "orders",
    settings: [
      "class_system_orders",
      "class_system_orders_reinforce",
      "class_system_orders_reinforce_limit",
      "class_system_orders_reinforce_cooldown",
      "class_system_orders_breakrankandfollow_cooldown",
      "class_system_orders_ceasefire_cooldown",
      "class_system_orders_charge_cooldown",
      "class_system_orders_fireatwill_cooldown",
      "class_system_orders_fireorder_cooldown",
      "class_system_orders_formline_cooldown",
      "class_system_orders_makeready_cooldown",
      "class_system_orders_sergeantbreakrankandfollow_cooldown",
      "class_system_orders_sergeantceasefire_cooldown",
      "class_system_orders_sergeantfireatwill_cooldown",
      "class_system_orders_sergeantfireorder_cooldown",
      "class_system_orders_sergeantformline_cooldown",
      "class_system_orders_sergeantmakeready_cooldown",
      "class_system_orders_sergeantrally_cooldown",
      "order_cooldown_override",
    ],
    one: "rules for officer orders",
  },
  {
    id: "bonuses",
    settings: ["buff_property_override", "trait_property_override"],
    one: "rule for bonuses and traits",
    many: "rules for bonuses and traits",
  },
  {
    id: "ship-rules",
    settings: [
      "ships_health_detail_override",
      "ships_spawn_detail_override",
      "ships_respawn_timer",
      "ships_respawn_time_seconds",
      "ships_spacemode",
      "rowboat_cooldown_timer",
      "rowboat_cooldown_while_sinking_timer",
    ],
    one: "more rules for ships and boats",
  },
  {
    id: "winning",
    settings: [
      "deathmatch_max_kills",
      "max_tickets",
      "max_accumulated_faction_points",
      "frontline_offensive_domination_duration_seconds",
    ],
    one: "more rules for winning a round",
  },
  {
    id: "stealth-capture",
    settings: [
      "conquest_stealthcap_reqplayers_verylow",
      "conquest_stealthcap_reqplayers_low",
      "conquest_stealthcap_reqplayers_medium",
      "conquest_stealthcap_reqplayers_high",
    ],
    one: "rules for stealth captures",
  },
  {
    id: "spawning",
    settings: [
      "max_player_respawn",
      "wave_spawn_dynamic_time_seconds",
      "round_spawn_close_timer_seconds_between_rounds",
      "officers_spawn_mounted",
    ],
    one: "more rules for spawning",
  },
  {
    id: "sides",
    settings: [
      "faction_randomiser",
      "faction_balancing_discrepancy_amount_verylow",
      "faction_balancing_discrepancy_amount_low",
      "faction_balancing_discrepancy_amount_medium",
      "faction_balancing_discrepancy_amount_high",
    ],
    one: "more rules for the sides",
  },
  {
    id: "uniforms",
    settings: ["exclusive_modded_uniforms"],
    one: "a rule for modded uniforms",
  },
  {
    id: "officer-voice",
    settings: ["include_officer_only_chat", "include_sergeants_in_officer_chat"],
    one: "officer voice chat",
  },
  {
    id: "round-mods",
    settings: ["load_mod", "load_mod_client_only", "load_mod_server_only"],
    one: "mod for the round",
    many: "mods for the round",
  },
  {
    id: "installed-mods",
    settings: ["mods_installed", "mods_installed_server_only"],
    one: "installed mod",
    many: "installed mods",
  },
  {
    id: "mod-settings",
    settings: ["mod_variable", "mod_variable_local"],
    one: "setting for mods",
    many: "settings for mods",
  },
  {
    id: "listed-mode",
    settings: ["lobby_override_game_mode", "game_type"],
    one: "how the server list names the mode",
  },
  { id: "voting-modes", settings: ["map_voting_gameplay_modes"], one: "modes in the vote" },
  {
    id: "voting",
    settings: [
      "map_voting_include_random_choice",
      "map_voting_history_count_verylow",
      "map_voting_history_count_low",
      "map_voting_history_count_medium",
      "map_voting_history_count_high",
      "map_voting_log_file_path",
    ],
    one: "more rules for voting",
  },
  {
    id: "restart",
    settings: [
      "server_autorestart_interval_minutes",
      "server_autorestart_overtime_minutes",
      "server_autorestart_broadcasted_message",
      "server_autorestart_broadcasted_message_interval_minutes",
    ],
    one: "automatic restart",
  },
  {
    id: "shutdown",
    settings: [
      "server_autoshutdown_interval_minutes",
      "server_autoshutdown_overtime_minutes",
      "server_autoshutdown_broadcasted_message",
      "server_autoshutdown_broadcasted_message_interval_minutes",
    ],
    one: "automatic shutdown",
  },
  {
    id: "intro",
    settings: ["server_intro_title", "server_intro_body"],
    one: "the message that opens when players join",
  },
  {
    id: "discord-mentions",
    settings: ["discord_webhook_warning_tag_admin", "discord_webhook_banmute_tag_admin"],
    one: "who Discord messages mention",
  },
  { id: "queue", settings: ["maximum_queue_size"], one: "the queue for a full server" },
  {
    id: "ports",
    settings: ["server_port", "steam_query_port", "steam_communications_port"],
    one: "network ports",
  },
  { id: "platform", settings: ["server_platform"], one: "the platform for console players" },
  {
    id: "recruitment",
    settings: ["enforce_recruitment_chat", "recruitment_timeout_duration"],
    one: "rules for the recruitment chat",
  },
  { id: "griefing", settings: ["antigriefing_enabled"], one: "protection against griefing" },
  {
    id: "upkeep",
    settings: [
      "server_hibernation_enabled",
      "server_hibernation_fps",
      "show_serverperformance_warning",
    ],
    one: "hibernation and performance",
  },
];

const BY_SETTING = new Map<string, KeptGroup[]>();
for (const group of KEPT_GROUPS) {
  for (const name of group.settings) {
    BY_SETTING.set(name, [...(BY_SETTING.get(name) ?? []), group]);
  }
}

/** The group of a line. Undefined for a setting that has a control or that nobody has documented. */
export function keptGroupOf(key: string, value: string): KeptGroup | undefined {
  const name = settingOf(key)?.name;
  if (name === undefined) return undefined;
  return BY_SETTING.get(name)?.find((group) => group.value?.test(value) ?? true);
}

/** `1 placed object`, `120 placed objects`, `weather and time of day`. */
export function sayKept({ one, many }: Pick<KeptGroup, "one" | "many">, count: number): string {
  if (many === undefined) return one;
  return `${count} ${count === 1 ? one : many}`;
}
