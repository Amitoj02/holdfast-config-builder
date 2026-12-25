/** One file that a test picks on this device. */
export interface PickedFile {
  readonly name: string;
  readonly text: string;
}

const SERVER = `
population_low_min_players 30
population_medium_min_players 50
population_high_min_players 100
artillery_fieldgun_respawn_timer 120
artillery_rocketlauncher_respawn_timer 120
map_rotation_start_randomise false
map_voting_enabled false
`.trim();

/** A file with comments, a shared file, webhooks, a retired value and a line that nobody knows. */
export const COMMUNITY_NIGHT: PickedFile = {
  name: "community-night.txt",
  text: `# Community night. Ask the events team before you change the order.

server_name Community Night (sample)
server_region europe
server_admin_password not-a-real-password-1
discord_webhook_warning_id not-a-real-id-1
discord_webhook_warning_token not-a-real-token-1
server_welcome_message Welcome to community night!
network_broadcast_mode LowBandwidth
${SERVER}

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
`,
};

/** The file that three rounds of {@link COMMUNITY_NIGHT} read. */
export const EVENT_RULES: PickedFile = {
  name: "event-rules.txt",
  text: `# Shared by every event round. Change with care.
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
`,
};

/** A round that sets little more than its map. The other rules are up to the server. */
export const SHORT_FILE: PickedFile = {
  name: "short.txt",
  text: `server_name Short (sample)
${SERVER}

!map_rotation start
map_name ArendanRiver
game_mode ArmyConquest
round_time_minutes 25
faction_attacking Prussian
faction_defending French
!map_rotation end
`,
};

/** So much in it is odd that what the editor says about it doesn't fit on a screen. */
export const ODD_FILE: PickedFile = {
  name: "odd-lines.txt",
  text: `# Written by hand over the years.
server_name Odd lines (sample)
server_admin_password not-a-real-password-1
discord_webhook_warning_id not-a-real-id-1
discord_webhook_warning_token not-a-real-token-1
network_broadcast_mode LowBandwidth
server_platform Steam
made_up_setting 1
admin_steam_id 1
faction_attacking French
rc set drawFPS true
#map_voting_enabled true

!map_rotation start
map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
ships_spawn 1
all_charge_time_trigger 60
regiment_halftime_marker x
server_name Wrong place
faction_attacking French
faction_defending British
!map_rotation end
`,
};
