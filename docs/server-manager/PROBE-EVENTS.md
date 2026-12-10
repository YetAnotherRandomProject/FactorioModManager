# Sonde native : état des lieux des events

Relevé sur le headless Linux 2.1.25 (build `e93d3144…`). Table `defines.events` lue dans le jeu ; pour chaque event, la fonction qui l'émet a été retrouvée en suivant les appels à `LuaGameScript::pushEventHandler(LuaEventType)` dans le binaire.

**227 events** au total (`on_*` et `script_raised_*`) :

| État | Nombre |
|---|---|
| Couverts par `GameEvents::send*` | 67 |
| Couverts par un hook spécifique (premier lot) | 17 |
| A. Fonction émettrice dédiée : un hook à l'entrée suffit | 73 |
| B. Émis dans une boucle de mise à jour ou une fonction à plusieurs events : hook au milieu de la fonction | 29 |
| C. Fonction émettrice non retrouvée automatiquement | 11 |
| D. Inutiles sans mod (GUI de mods, appels Lua, cinématiques, init de scénario) | 30 |

En plus : `player_position` (déplacements, `Character::onChangePosition`), hors table des events Lua. Le détail des données de chaque event est dans [PROBE.md](PROBE.md).

## Données

Hooker une fonction donne l'instant de l'event ; le contenu utile demande des offsets lus au désassemblage. Relevés (build 2.1.25) : `Player` (index, nom, force), `Entity` (nom du prototype, position), `Technology` (nom, force), tables de prototypes (technologies, succès), tick de `Map`. Manquent encore, entre autres : `unit_number` (appel virtuel), nom d'une force d'après son id, surface.

Un hook d'entrée signale aussi un appel de la fonction, pas forcément l'event : chaque fonction doit être vérifiée (retours anticipés, conditions) avant d'être ajoutée.

## Couverts par `GameEvents::send*`

`on_built_entity`, `on_player_mined_item`, `on_chunk_generated`, `on_player_crafted_item`, `on_robot_built_entity`, `on_robot_pre_mined`, `on_robot_mined`, `on_player_rotated_entity`, `on_trigger_created_entity`, `on_train_changed_state`, `on_resource_depleted`, `on_player_driving_changed_state`, `on_force_created`, `on_blueprint_settings_pasted`, `on_player_left_game`, `on_player_built_tile`, `on_player_mined_tile`, `on_robot_built_tile`, `on_robot_mined_tile`, `on_selected_entity_changed`, `on_market_item_purchased`, `on_biter_base_built`, `on_entity_renamed`, `on_runtime_mod_setting_changed`, `on_surface_created`, `on_space_platform_built_entity`, `on_space_platform_built_tile`, `on_train_created`, `on_player_setup_blueprint`, `on_player_deconstructed_area`, `on_console_chat`, `on_player_promoted`, `on_player_demoted`, `script_raised_built`, `script_raised_destroy`, `script_raised_revive`, `script_raised_teleported`, `script_raised_set_tiles`, `script_raised_destroy_segmented_unit`, `on_player_changed_position`, `on_mod_item_opened`, `on_gui_opened`, `on_player_unmuted`, `on_player_cheat_mode_enabled`, `on_player_cheat_mode_disabled`, `on_pre_ghost_deconstructed`, `on_entity_damaged`, `on_chunk_charted`, `on_technology_effects_reset`, `on_pre_player_left_game`, `on_ai_command_completed`, `on_entity_cloned`, `on_player_fast_transferred`, `on_post_entity_died`, `on_segment_entity_created`, `on_unit_group_created`, `on_unit_group_finished_gathering`, `on_chart_tag_modified`, `on_player_set_quick_bar_slot`, `on_object_destroyed`, `on_player_flushed_fluid`, `on_permission_group_edited`, `on_entity_logistic_slot_changed`, `on_space_platform_changed_state`, `on_entity_color_changed`, `on_segmented_unit_created`, `on_territory_created`

## Couverts par un hook spécifique

| Event Lua | Event de la sonde |
|---|---|
| `on_tick` | champ `tick` de chaque event (pas d'event émis) |
| `on_player_joined_game` | `player_joined_game` |
| `on_player_died` | `player_died` |
| `on_player_respawned` | `player_respawned` |
| `on_player_removed` | `player_removed` |
| `on_player_changed_force` | `player_changed_force` |
| `on_player_kicked` | `player_kicked` |
| `on_player_muted` | `player_muted` |
| `on_player_banned` | `player_banned` |
| `on_player_unbanned` | `player_unbanned` |
| `on_achievement_gained` | `achievement_gained` |
| `on_research_started` | `research_started` |
| `on_research_finished` | `research_finished` |
| `on_research_queued` | `research_queued` |
| `on_research_cancelled` | `research_cancelled` |
| `on_entity_died` | `entity_died` |
| `on_rocket_launch_ordered` | `rocket_launch_ordered` (`RocketSilo::launchRocket`) |

## A. Hook à l'entrée d'une fonction dédiée

| Event | Fonction émettrice |
|---|---|
| `on_area_cloned` | `Surface::cloneArea` |
| `on_brush_cloned` | `Surface::cloneBrush` |
| `on_build_base_arrived` | `BuildBaseBehavior::executeInternal` |
| `on_cancelled_deconstruction` | `Entity::cancelDeconstruction` |
| `on_cancelled_upgrade` | `EntityWithHealth::cancelUpgrade` |
| `on_cargo_pod_delivered_cargo` | `CargoUnit::finishDelivery` |
| `on_cargo_pod_finished_ascending` | `CargoPod::finishAscending` |
| `on_cargo_pod_finished_descending` | `CargoPod::finishDescending` |
| `on_chart_tag_added` | `TagManager::createTag` |
| `on_chart_tag_removed` | `TagManager::deleteTag` |
| `on_combat_robot_expired` | `CombatRobot::expire` |
| `on_console_command` | `CommandProcessor::process` |
| `on_entity_settings_pasted` | `GameStateManualBuilder::pasteEntitySettings` |
| `on_entity_spawned` | `EnemySpawner::spawnEntity` |
| `on_force_cease_fire_changed` | `ForceData::setCeaseFire` |
| `on_force_friends_changed` | `ForceData::setFriend` |
| `on_forces_merged` | `ForceManager::deleteForce` |
| `on_forces_merging` | `ForceManager::deleteForce` |
| `on_marked_for_deconstruction` | `Entity::orderDeconstruction` |
| `on_marked_for_upgrade` | `GameStateAdapter::upgrade` |
| `on_permission_group_added` | `PermissionGroups::createGroup` |
| `on_permission_group_deleted` | `PermissionGroups::deleteGroup` |
| `on_permission_string_imported` | `InputActionHandler::importPermissionsString` |
| `on_picked_up_item` | `GameStateManualBuilder::pickItems` |
| `on_player_alt_selected_area` | `InputActionHandler::selectArea` |
| `on_player_cancel_selected_area` | `InputActionHandler::cancelSelectArea` |
| `on_player_cancelled_crafting` | `CraftingQueue::cancelCrafting` |
| `on_player_change_selected_area` | `InputActionHandler::updateSelectArea` |
| `on_player_clicked_gps_tag` | `InputActionHandler::playerClickedGpsTag` |
| `on_player_color_changed` | `GameEvents::sendPlayerColorChanged` |
| `on_player_configured_blueprint` | `InputActionHandler::setupBlueprint` |
| `on_player_created` | `InputActionHandler::playerJoinGame` |
| `on_player_display_density_scale_changed` | `GameStateAdapter::setDisplayDensity` |
| `on_player_display_resolution_changed` | `GameStateAdapter::setDisplayResolution` |
| `on_player_display_scale_changed` | `GameStateAdapter::setDisplayScale` |
| `on_player_dropped_item_into_entity` | `DropItemLogic::dropItem` |
| `on_player_flipped_entity` | `GameStateManualBuilder::postFlipped` |
| `on_player_input_method_changed` | `InputActionHandler::playerInputMethodChanged` |
| `on_player_locale_changed` | `GameStateAdapter::setActiveLocale` |
| `on_player_music_changed` | `InputActionHandler::playerMusicChanged` |
| `on_player_pipette` | `PipetteLogic::execute` |
| `on_player_repaired_entity` | `ManualRepairer::performRepair` |
| `on_player_start_selected_area` | `InputActionHandler::startSelectArea` |
| `on_player_toggled_alt_mode` | `InputActionHandler::toggleShowEntityInfo` |
| `on_player_toggled_map_editor` | `ControllerManager::toggleEditorController` |
| `on_player_used_capsule` | `UseItemLogic::UseItemLogic` |
| `on_player_used_spidertron_remote` | `InputActionHandler::sendSpidertron` |
| `on_post_segmented_unit_died` | `SegmentedUnitController::die` |
| `on_pre_build` | `GameStateManualBuilder::sendPreBuildEvent` |
| `on_pre_entity_settings_pasted` | `GameStateManualBuilder::pasteEntitySettings` |
| `on_pre_permission_group_deleted` | `PermissionGroups::deleteGroup` |
| `on_pre_permission_string_imported` | `InputActionHandler::importPermissionsString` |
| `on_pre_player_crafted_item` | `CraftingQueue::enqueue` |
| `on_pre_player_died` | `Character::die` |
| `on_pre_player_mined_item` | `EntityMiningHandler::execute` |
| `on_pre_player_removed` | `Map::removePlayer` |
| `on_pre_player_toggled_map_editor` | `ControllerManager::toggleEditorController` |
| `on_pre_surface_cleared` | `Surface::processClearSurfaceRequest` |
| `on_pre_surface_deleted` | `Map::processSurfaceDeleteRequests` |
| `on_research_moved` | `InputActionHandler::moveResearch` |
| `on_segmented_unit_damaged` | `SegmentedUnitController::damage` |
| `on_segmented_unit_died` | `SegmentedUnitController::die` |
| `on_surface_cleared` | `Surface::processClearSurfaceRequest` |
| `on_surface_deleted` | `Map::processSurfaceDeleteRequests` |
| `on_surface_imported` | `Map::importSurfaces` |
| `on_territory_destroyed` | `TerritoryManager::deleteTerritory` |
| `on_tower_planted_seed` | `AgriculturalTower::plantSeed` |
| `on_tower_pre_mined_plant` | `AgriculturalTower::harvest` |
| `on_train_schedule_changed` | `TrainSchedulable::dispatchChangedEvent` |
| `on_trigger_fired_artillery` | `ArtilleryTriggerDelivery::apply` |
| `on_unit_added_to_group` | `GroupBehavior::activateInternal` |
| `on_unit_removed_from_group` | `GroupBehavior::deactivateInternal` |
| `on_worker_robot_expired` | `RobotWithLogisticInterface::expire` |

## B. Hook au milieu d'une fonction

| Event | Fonction émettrice |
|---|---|
| `on_cargo_pod_started_ascending` | `CargoPod::updateStandalone` |
| `on_character_corpse_expired` | `CharacterCorpse::update` |
| `on_chunk_deleted` | `Map::postUpdate` |
| `on_equipment_inserted` | `EquipmentEventProcessor::sendEvents` |
| `on_equipment_removed` | `EquipmentEventProcessor::sendEvents` |
| `on_gui_closed` | `GuiTargetData::clear` |
| `on_land_mine_armed` | `LandMine::update` |
| `on_next_day_started` | `Surface::update` |
| `on_player_ammo_inventory_changed` | `PlayerMonitor::update` |
| `on_player_armor_inventory_changed` | `PlayerMonitor::update` |
| `on_player_changed_surface` | `ControllerManager::sendEvents` |
| `on_player_controller_changed` | `ControllerManager::sendEvents` |
| `on_player_cursor_stack_changed` | `PlayerMonitor::update` |
| `on_player_gun_inventory_changed` | `PlayerMonitor::update` |
| `on_player_main_inventory_changed` | `PlayerMonitor::update` |
| `on_player_placed_equipment` | `EquipmentEventProcessor::sendEvents` |
| `on_player_removed_equipment` | `EquipmentEventProcessor::sendEvents` |
| `on_player_trash_inventory_changed` | `PlayerMonitor::update` |
| `on_pre_chunk_deleted` | `Map::postUpdate` |
| `on_pre_robot_exploded_cliff` | `ConstructionRobot::processQueue` |
| `on_robot_exploded_cliff` | `ConstructionRobot::processQueue` |
| `on_robot_mined_entity` | `Entity::dispatchMined` |
| `on_rocket_launched` | `RocketSiloRocket::update` |
| `on_sector_scanned` | `Radar::update` |
| `on_space_platform_mined_entity` | `Entity::dispatchMined` |
| `on_space_platform_mined_item` | `ConstructionManager::tryToDeconstructBySpaceHub` |
| `on_space_platform_mined_tile` | `ConstructionManager::tryToDeconstructBySpaceHub` |
| `on_space_platform_pre_mined` | `ConstructionManager::tryToDeconstructBySpaceHub` |
| `on_spider_command_completed` | `SpiderVehicle::update` |

## C. Émission à retrouver

| Event | Fonction émettrice |
|---|---|
| `on_player_alt_reverse_selected_area` | — |
| `on_player_dropped_item` | — |
| `on_player_mined_entity` | — |
| `on_player_reverse_selected_area` | — |
| `on_player_selected_area` | — |
| `on_player_super_forced_selected_area` | — |
| `on_pre_ghost_upgraded` | — |
| `on_redo_applied` | `std::_Function_handler<void ` |
| `on_research_reversed` | — |
| `on_tower_mined_plant` | — |
| `on_undo_applied` | `std::_Function_handler<void ` |

## D. Inutiles sans mod

| Event | Fonction émettrice |
|---|---|
| `on_cutscene_cancelled` | — |
| `on_cutscene_finished` | `ControllerManager::exitCutsceneController` |
| `on_cutscene_started` | `LuaPlayer::luaSetController` |
| `on_cutscene_waypoint_reached` | `CutsceneController::update` |
| `on_force_reset` | `LuaForce::luaResetForceData` |
| `on_game_created_from_scenario` | `InputActionHandler::gameCreatedFromScenario` |
| `on_gui_checked_state_changed` | `InputActionHandler::guiCheckedStateChanged` |
| `on_gui_click` | `Entity::dispatchMined`, `InputActionHandler::guiClick` |
| `on_gui_confirmed` | `InputActionHandler::guiConfirmed` |
| `on_gui_elem_changed` | `InputActionHandler::guiElemChanged` |
| `on_gui_hover` | `InputActionHandler::guiHover` |
| `on_gui_inventory_action` | `InputActionHandler::guiInventoryAction` |
| `on_gui_leave` | `InputActionHandler::guiLeave` |
| `on_gui_location_changed` | `InputActionHandler::guiLocationChanged` |
| `on_gui_selected_tab_changed` | `InputActionHandler::guiSelectedTabChanged` |
| `on_gui_selection_state_changed` | `InputActionHandler::guiSelectionStateChanged` |
| `on_gui_switch_state_changed` | `InputActionHandler::guiSwitchStateChanged` |
| `on_gui_text_changed` | `InputActionHandler::guiChangedText` |
| `on_gui_value_changed` | `InputActionHandler::guiValueChanged` |
| `on_lua_shortcut` | `InputActionHandler::luaShortcut` |
| `on_multiplayer_init` | `InputActionHandler::multiplayerInit` |
| `on_pre_scenario_finished` | `Scenario::updateStep` |
| `on_pre_script_inventory_resized` | `LuaInventory::luaResize` |
| `on_script_inventory_resized` | `LuaInventory::luaResize` |
| `on_script_path_request_finished` | `Surface::update` |
| `on_script_trigger_effect` | — |
| `on_singleplayer_init` | `InputActionHandler::singleplayerInit` |
| `on_string_translated` | `InputActionHandler::translateString` |
| `on_surface_renamed` | `LuaSurface::luaWriteName` |
| `on_udp_packet_received` | `InputActionHandler::udpPacketReceived` |
