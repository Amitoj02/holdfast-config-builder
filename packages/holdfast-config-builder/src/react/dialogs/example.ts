import type { ConfigFile, ConfigFiles } from "../../core/files";

const CONFIG = `# Community night. Ask the events team before you change the order.

server_name Community Night (sample)
server_region europe
#server_admin_password <ADMIN_PASSWORD>
discord_webhook_warning_id 100000000000000001
discord_webhook_warning_token made-up-for-this-sample
server_welcome_message Welcome to community night!
network_broadcast_mode LowBandwidth
frontlines_mode false

population_low_min_players 30
population_medium_min_players 50
population_high_min_players 100

artillery_fieldgun_respawn_timer 120
artillery_rocketlauncher_respawn_timer 120
map_rotation_start_randomise false
map_voting_enabled false

# Warm-up while people join
!map_rotation start
map_name Sharpton
game_mode ArmyBattlefield
round_time_minutes 15
import shared/event-rules.txt
faction_attacking French
faction_defending British
population_verylow_playable true
population_low_playable true
population_medium_playable true
population_high_playable true
!map_rotation end

# Main event, first half
!map_rotation start
map_name ArendanRiver
game_mode ArmyBattlefield
round_time_minutes 25
import shared/event-rules.txt
faction_attacking Prussian
faction_defending French
population_verylow_playable false
population_low_playable true
population_medium_playable true
population_high_playable true
!map_rotation end

# Second half: same map, sides swapped
!map_rotation start
map_name ArendanRiver
game_mode ArmyBattlefield
round_time_minutes 25
regiment_halftime_marker second-half
import shared/event-rules.txt
faction_attacking French
faction_defending Prussian
population_verylow_playable false
population_low_playable true
population_medium_playable true
population_high_playable true
!map_rotation end

# Last round before the restart
!map_rotation start
map_name FortPierre
game_mode ArmySiege
round_time_minutes 20
faction_attacking British
faction_defending French
reinforcements_per_faction 500
# Keep friendly fire off here, the breach gets crowded
wave_spawn_time_seconds 15
wave_spawn_vehicle_time_seconds 20
spawn_immunity_timer 5
max_player_respawns -1
allow_midround_spawning true
faction_balancing true
faction_balancing_discrepancy_amount 8
allow_faction_switching true
allow_spectating true
minimum_players -1
maximum_players 150
friendly_fire false
friendly_fire_melee_bounce false
population_verylow_playable false
population_low_playable false
population_medium_playable true
population_high_playable true
!map_rotation end
`;

const EVENT_RULES = `# Shared by every event round. Change with care.
reinforcements_per_faction 500
wave_spawn_time_seconds 15
wave_spawn_vehicle_time_seconds 20
spawn_immunity_timer 5
max_player_respawns -1
allow_midround_spawning true
faction_balancing true
faction_balancing_discrepancy_amount 5
allow_faction_switching false
allow_spectating true
minimum_players -1
maximum_players 150
friendly_fire true
damage_split 50
`;

/** A file with an oddity of every kind, and the shared file that is missing at first. */
export const EXAMPLE: {
  readonly about: string;
  readonly files: ConfigFiles;
  readonly spare: readonly ConfigFile[];
} = {
  about: "Has comments, a shared rules file and a custom line",
  files: {
    entry: "community-night.txt",
    files: [{ name: "community-night.txt", text: CONFIG }],
  },
  spare: [{ name: "shared/event-rules.txt", text: EVENT_RULES }],
};
