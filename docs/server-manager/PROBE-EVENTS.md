# Sonde native : couverture des events

Relevé sur le headless Linux 2.1.25 (build `e93d3144…`), d'après le `probe_hello` de la sonde. Table `defines.events` lue dans le jeu : 227 events (`on_*` et `script_raised_*`).

| Couverture | Events |
|---|---|
| Fonction `GameEvents::send*` | 68 |
| Hook spécifique, avec données | 16 |
| Point d'émission inliné, avec données | 103 |
| Point d'émission inliné, nom et tick seulement | 31 |
| `on_tick` : champ `tick` de chaque event | 1 |
| Non couverts | 9 |

Les `send*` comptent `custom_input` (raccourcis de mods, hors `defines.events`) ; `player_position` (déplacements) est un hook spécifique en plus. Le détail des données est dans [PROBE.md](PROBE.md).

## Prochaine étape

Les données des points d'émission sont tirées automatiquement du code qui construit la table Lua de l'event (`tools/probe/site_data.py`). Restent sans données : les objets Lua composés (inventaires, technologies, surfaces en objet, GUI), les zones de sélection (construites par `GameEvents::pushPlayerSelectedData`) et les 9 events non couverts ci-dessous. Les events des points d'émission n'ont été vérifiés que sans joueur connecté (actions de script).

## Avec données

**Par point d'émission** :

| Event | Champs |
|---|---|
| `area_cloned` | `clear_destination_decoratives`, `clear_destination_entities`, `clone_decoratives`, `clone_entities`, `clone_tiles`, `destination_force` |
| `brush_cloned` | `clear_destination_decoratives`, `clear_destination_entities`, `clone_decoratives`, `clone_entities`, `clone_tiles`, `destination_force`, `destination_offset`, `source_offset`, `source_positions` |
| `cancelled_deconstruction` | `entity`, `player_index` |
| `cancelled_upgrade` | `entity`, `player_index`, `quality`, `target` |
| `cargo_pod_delivered_cargo` | `cargo_pod`, `spawned_container` |
| `cargo_pod_finished_ascending` | `cargo_pod`, `player_index` |
| `cargo_pod_finished_descending` | `cargo_pod`, `player_index` |
| `cargo_pod_started_ascending` | `cargo_pod`, `player_index` |
| `character_corpse_expired` | `corpse` |
| `chart_tag_added` | `force`, `player_index` |
| `chart_tag_removed` | `player_index` |
| `chunk_deleted` | `positions`, `surface_index` |
| `combat_robot_expired` | `owner`, `robot` |
| `console_command` | `command`, `parameters`, `player_index` |
| `cutscene_cancelled` | `player_index` |
| `cutscene_finished` | `player_index` |
| `cutscene_started` | `player_index` |
| `cutscene_waypoint_reached` | `player_index`, `waypoint_index` |
| `entity_settings_pasted` | `destination`, `player_index`, `source` |
| `entity_spawned` | `entity`, `spawner` |
| `equipment_inserted` | `player_index` |
| `equipment_removed` | `player_index` |
| `force_reset` | `force` |
| `forces_merged` | `destination`, `source_name` |
| `gui_click` | `button`, `player_index` |
| `gui_confirmed` | `player_index` |
| `gui_hover` | `player_index` |
| `gui_inventory_action` | `alt`, `control`, `item`, `player_index`, `quality`, `shift` |
| `gui_leave` | `player_index` |
| `gui_text_changed` | `player_index`, `text` |
| `land_mine_armed` | `mine` |
| `lua_shortcut` | `player_index`, `prototype_name` |
| `marked_for_deconstruction` | `entity`, `player_index` |
| `marked_for_upgrade` | `entity`, `player_index`, `previous_quality`, `previous_target`, `quality`, `target` |
| `permission_group_added` | `player_index` |
| `permission_group_deleted` | `group_name`, `id`, `player_index` |
| `picked_up_item` | `player_index` |
| `player_ammo_inventory_changed` | `player_index` |
| `player_armor_inventory_changed` | `player_index` |
| `player_cancelled_crafting` | `player_index` |
| `player_changed_surface` | `player_index`, `surface_index` |
| `player_clicked_gps_tag` | `player_index`, `position`, `surface` |
| `player_configured_blueprint` | `player_index` |
| `player_controller_changed` | `old_type`, `player_index` |
| `player_created` | `player_index` |
| `player_cursor_stack_changed` | `player_index` |
| `player_display_density_scale_changed` | `player_index` |
| `player_display_resolution_changed` | `player_index`, `width` |
| `player_display_scale_changed` | `player_index` |
| `player_dropped_item` | `entity`, `player_index` |
| `player_dropped_item_into_entity` | `entity`, `player_index` |
| `player_flipped_entity` | `entity`, `player_index` |
| `player_gun_inventory_changed` | `player_index` |
| `player_input_method_changed` | `player_index` |
| `player_locale_changed` | `old_locale`, `player_index` |
| `player_main_inventory_changed` | `player_index` |
| `player_mined_entity` | `entity`, `player_index` |
| `player_pipette` | `item`, `player_index`, `quality` |
| `player_placed_equipment` | `player_index` |
| `player_removed_equipment` | `count`, `player_index` |
| `player_toggled_alt_mode` | `player_index` |
| `player_toggled_map_editor` | `player_index` |
| `player_trash_inventory_changed` | `player_index` |
| `player_used_capsule` | `player_index` |
| `player_used_spidertron_remote` | `player_index` |
| `post_segmented_unit_died` | `damage_type`, `force`, `orientation`, `position`, `prototype`, `quality`, `surface_index` |
| `pre_build` | `build_mode`, `created_by_moving`, `direction`, `mirror`, `player_index`, `position` |
| `pre_chunk_deleted` | `positions`, `surface_index` |
| `pre_entity_settings_pasted` | `destination`, `player_index`, `source` |
| `pre_ghost_upgraded` | `ghost`, `player_index`, `quality`, `target` |
| `pre_permission_group_deleted` | `player_index` |
| `pre_player_crafted_item` | `player_index`, `queued_count` |
| `pre_player_died` | `cause`, `player_index` |
| `pre_player_mined_item` | `entity`, `player_index` |
| `pre_player_removed` | `player_index` |
| `pre_player_toggled_map_editor` | `player_index` |
| `pre_surface_cleared` | `surface_index` |
| `pre_surface_deleted` | `surface_index` |
| `redo_applied` | `player_index` |
| `research_moved` | `force`, `player_index` |
| `robot_mined_entity` | `entity`, `robot` |
| `rocket_launched` | `rocket`, `rocket_silo` |
| `segmented_unit_damaged` | `cause`, `damage_type`, `force`, `source` |
| `segmented_unit_died` | `cause`, `damage_type`, `force` |
| `space_platform_mined_entity` | `entity` |
| `space_platform_mined_item` | `surface_index` |
| `space_platform_mined_tile` | `surface_index` |
| `space_platform_pre_mined` | `entity` |
| `spider_command_completed` | `vehicle` |
| `string_translated` | `player_index`, `result` |
| `surface_cleared` | `surface_index` |
| `surface_deleted` | `surface_index` |
| `surface_renamed` | `new_name`, `old_name`, `surface_index` |
| `tower_mined_plant` | `plant`, `tower` |
| `tower_planted_seed` | `plant`, `tower` |
| `tower_pre_mined_plant` | `plant`, `tower` |
| `train_schedule_changed` | `player_index` |
| `trigger_fired_artillery` | `entity`, `source` |
| `udp_packet_received` | `payload`, `player_index` |
| `undo_applied` | `player_index` |
| `unit_added_to_group` | `unit` |
| `unit_removed_from_group` | `unit` |
| `worker_robot_expired` | `robot` |

**Hooks spécifiques** (détail dans [PROBE.md](PROBE.md)) : `research_started`, `research_finished`, `research_queued`, `research_cancelled`, `achievement_gained`, `player_joined_game`, `player_died`, `player_respawned`, `player_removed`, `player_changed_force`, `player_kicked`, `player_banned`, `player_unbanned`, `player_muted`, `entity_died`, `rocket_launch_ordered`, `player_position`.

**Par `send*`** : `console_chat` (`player`, `message`), `custom_input` (`player`), `mod_item_opened` (`player`), `player_changed_position` (`player`), `player_cheat_mode_disabled` (`player`), `player_cheat_mode_enabled` (`player`), `player_demoted` (`player`), `player_promoted` (`player`), `player_rotated_entity` (`player`), `player_set_quick_bar_slot` (`player`), `player_unmuted` (`player`), `runtime_mod_setting_changed` (`player`).

## Nom et tick seulement

**Par `send*`** : `ai_command_completed`, `biter_base_built`, `blueprint_settings_pasted`, `built_entity`, `chart_tag_modified`, `chunk_charted`, `chunk_generated`, `entity_cloned`, `entity_color_changed`, `entity_damaged`, `entity_logistic_slot_changed`, `entity_renamed`, `force_created`, `gui_opened`, `market_item_purchased`, `object_destroyed`, `permission_group_edited`, `player_built_tile`, `player_crafted_item`, `player_deconstructed_area`, `player_driving_changed_state`, `player_fast_transferred`, `player_flushed_fluid`, `player_left_game`, `player_mined_item`, `player_mined_tile`, `player_setup_blueprint`, `post_entity_died`, `pre_ghost_deconstructed`, `pre_player_left_game`, `resource_depleted`, `robot_built_entity`, `robot_built_tile`, `robot_mined`, `robot_mined_tile`, `robot_pre_mined`, `script_raised_built`, `script_raised_destroy`, `script_raised_destroy_segmented_unit`, `script_raised_revive`, `script_raised_set_tiles`, `script_raised_teleported`, `segment_entity_created`, `segmented_unit_created`, `selected_entity_changed`, `space_platform_built_entity`, `space_platform_built_tile`, `space_platform_changed_state`, `surface_created`, `technology_effects_reset`, `territory_created`, `train_changed_state`, `train_created`, `trigger_created_entity`, `unit_group_created`, `unit_group_finished_gathering`.

**Par point d'émission** : `build_base_arrived`, `force_cease_fire_changed`, `force_friends_changed`, `game_created_from_scenario`, `gui_checked_state_changed`, `gui_closed`, `gui_elem_changed`, `gui_location_changed`, `gui_selected_tab_changed`, `gui_selection_state_changed`, `gui_switch_state_changed`, `gui_value_changed`, `multiplayer_init`, `player_alt_reverse_selected_area`, `player_alt_selected_area`, `player_cancel_selected_area`, `player_change_selected_area`, `player_color_changed`, `player_music_changed`, `player_repaired_entity`, `player_reverse_selected_area`, `player_selected_area`, `player_start_selected_area`, `player_super_forced_selected_area`, `pre_scenario_finished`, `pre_script_inventory_resized`, `research_reversed`, `script_inventory_resized`, `sector_scanned`, `singleplayer_init`, `territory_destroyed`.

## Non couverts

Leur code d'envoi ne suit pas le motif cherché (id rangé autrement) : à traiter au cas par cas.

| Event | Fonction émettrice |
|---|---|
| `on_forces_merging` | `ForceManager::deleteForce` |
| `on_script_path_request_finished` | `Surface::update` (inutile sans mod) |
| `on_surface_imported` | `Map::importSurfaces` |
| `on_pre_robot_exploded_cliff` | `ConstructionRobot::processQueue` |
| `on_robot_exploded_cliff` | `ConstructionRobot::processQueue` |
| `on_script_trigger_effect` | — (inutile sans mod) |
| `on_pre_permission_string_imported` | `InputActionHandler::importPermissionsString` |
| `on_permission_string_imported` | `InputActionHandler::importPermissionsString` |
| `on_next_day_started` | `Surface::update` |
