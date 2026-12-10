//! Table des hooks : nom de l'event émis, symbole (mangled) de la fonction du jeu, données lues.
//! Le nom est celui de l'event Lua sans `on_` (d'après l'id que la fonction émet), sauf
//! `custom_input` (raccourcis définis par les mods, ids hors de `defines.events`).
//!
//! Générée depuis la table des symboles de Factorio 2.1.25 (`GameEvents::send*`, appelées par le
//! moteur à chaque event, avant le test « un script est-il abonné ? »). `sendPlayerColorChanged`
//! est exclue : elle reçoit des `Color` par valeur dans les registres flottants, que le détour
//! générique ne préserve pas.

/// Ce que le détour lit dans les arguments (convention SysV : `a0` = `this`).
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Arg {
    /// Nom de l'event seulement.
    None,
    /// `a1` = `Player*`.
    Player,
    /// `a1` = `Player*` (null pour la console serveur), `a2` = `const std::string&`.
    Chat,
}

pub const EVENTS: &[(&str, &str, Arg)] = &[
    ("ai_command_completed", "_ZN10GameEvents22sendAICommandCompletedERKN14GameActionData22AICommandCompletedDataE", Arg::None),
    ("biter_base_built", "_ZN10GameEvents18sendBiterBaseBuiltEP6EntityPKNS_18ScriptRaiseContextE", Arg::None),
    ("blueprint_settings_pasted", "_ZN10GameEvents27sendBlueprintSettingsPastedERKN14GameActionData27BlueprintSettingsPastedDataE", Arg::None),
    ("built_entity", "_ZN10GameEvents21sendPlayerBuiltEntityERKN14GameActionData21PlayerBuiltEntityDataE", Arg::None),
    ("chart_tag_modified", "_ZN10GameEvents20sendChartTagModifiedERKN14GameActionData20ChartTagModifiedDataE", Arg::None),
    ("chunk_charted", "_ZN10GameEvents16sendChunkChartedERKN14GameActionData16ChunkChartedDataE", Arg::None),
    ("chunk_generated", "_ZN10GameEvents18sendChunkGeneratedEP5Chunk", Arg::None),
    ("console_chat", "_ZN10GameEvents15sendConsoleChatEP6PlayerRKNSt7__cxx1112basic_stringIcSt11char_traitsIcESaIcEEEPKNS_18ScriptRaiseContextE", Arg::Chat),
    ("custom_input", "_ZN10GameEvents15sendCustomInputEP6PlayerRK20CustomInputPrototypeRKN10ActionData15CustomInputDataE", Arg::Player),
    ("entity_cloned", "_ZN10GameEvents16sendEntityClonedERKN14GameActionData10EntityPairE", Arg::None),
    ("entity_color_changed", "_ZN10GameEvents22sendEntityColorChangedEP6Entity", Arg::None),
    ("entity_damaged", "_ZN10GameEvents17sendEntityDamagedERKN14GameActionData17EntityDamagedDataE", Arg::None),
    ("entity_logistic_slot_changed", "_ZN10GameEvents29sendEntityLogisticSlotChangedERKN14GameActionData29EntityLogisticSlotChangedDataE", Arg::None),
    ("entity_renamed", "_ZN10GameEvents17sendEntityRenamedERKN14GameActionData17EntityRenamedDataE", Arg::None),
    ("force_created", "_ZN10GameEvents16sendForceCreatedE7ForceID", Arg::None),
    ("gui_opened", "_ZN10GameEvents13sendGuiOpenedERKN14GameActionData19GuiOpenedClosedDataE", Arg::None),
    ("market_item_purchased", "_ZN10GameEvents24sendMarketOfferPurchasedERKN14GameActionData29PlayerPurchasedMarketItemDataEPKNS_18ScriptRaiseContextE", Arg::None),
    ("mod_item_opened", "_ZN10GameEvents17sendModItemOpenedEP6Player13IDWithQualityI2IDI13ItemPrototypetEE", Arg::Player),
    ("object_destroyed", "_ZN10GameEvents19sendObjectDestroyedEm22RegistrationTargetTypem", Arg::None),
    ("permission_group_edited", "_ZN10GameEvents25sendPermissionGroupEditedERKN14GameActionData23EditPermissionGroupDataE", Arg::None),
    ("player_built_tile", "_ZN10GameEvents19sendPlayerBuiltTileERKN14GameActionData8TileDataE", Arg::None),
    ("player_changed_position", "_ZN10GameEvents25sendPlayerChangedPositionEP6Player", Arg::Player),
    ("player_cheat_mode_disabled", "_ZN10GameEvents27sendPlayerCheatModeDisabledEP6Player", Arg::Player),
    ("player_cheat_mode_enabled", "_ZN10GameEvents26sendPlayerCheatModeEnabledEP6Player", Arg::Player),
    ("player_crafted_item", "_ZN10GameEvents21sendPlayerCraftedItemERKN14GameActionData21PlayerCraftedItemDataEPKNS_18ScriptRaiseContextE", Arg::None),
    ("player_deconstructed_area", "_ZN10GameEvents35sendDeconstructionPlannerSelectAreaERKN14GameActionData22PlayerSelectedAreaDataE13SelectionMode", Arg::None),
    ("player_demoted", "_ZN10GameEvents17sendPlayerDemotedEP6Player", Arg::Player),
    ("player_driving_changed_state", "_ZN10GameEvents29sendPlayerDrivingChangedStateERKN14GameActionData16PlayerEntityPairE", Arg::None),
    ("player_fast_transferred", "_ZN10GameEvents31sendPlayerFastEntityTransferredERKN14GameActionData25PlayerFastTransferredDataEPKNS_18ScriptRaiseContextE", Arg::None),
    ("player_flushed_fluid", "_ZN10GameEvents22sendPlayerFlushedFluidERKN14GameActionData22PlayerFlushedFluidDataE", Arg::None),
    ("player_left_game", "_ZN10GameEvents18sendPlayerLeftGameERKN14GameActionData18PlayerLeftGameDataE", Arg::None),
    ("player_mined_item", "_ZN10GameEvents19sendPlayerMinedItemERKN14GameActionData19PlayerMinedItemDataE", Arg::None),
    ("player_mined_tile", "_ZN10GameEvents19sendPlayerMinedTileERKN14GameActionData8TileDataE", Arg::None),
    ("player_promoted", "_ZN10GameEvents18sendPlayerPromotedEP6Player", Arg::Player),
    ("player_rotated_entity", "_ZN10GameEvents23sendPlayerRotatedEntityEP6PlayerP6Entity9Direction9NamedBoolI12MirroringTagE", Arg::Player),
    ("player_set_quick_bar_slot", "_ZN10GameEvents25sendPlayerQuickBarChangedEP6Player", Arg::Player),
    ("player_setup_blueprint", "_ZN10GameEvents23sendBlueprintSelectAreaERKN14GameActionData23BlueprintSelectAreaDataE", Arg::None),
    ("player_unmuted", "_ZN10GameEvents17sendPlayerUnmutedEP6Player", Arg::Player),
    ("post_entity_died", "_ZN10GameEvents18sendPostEntityDiedERKN14GameActionData18PostEntityDiedDataE", Arg::None),
    ("pre_ghost_deconstructed", "_ZN10GameEvents25sendPreGhostDeconstructedERKN14GameActionData16PlayerEntityPairE", Arg::None),
    ("pre_player_left_game", "_ZN10GameEvents21sendPrePlayerLeftGameERKN14GameActionData18PlayerLeftGameDataE", Arg::None),
    ("resource_depleted", "_ZN10GameEvents20sendResourceDepletedEP14ResourceEntity", Arg::None),
    ("robot_built_entity", "_ZN10GameEvents20sendRobotBuiltEntityERKN14GameActionData20RobotBuildEntityDataE", Arg::None),
    ("robot_built_tile", "_ZN10GameEvents18sendRobotBuiltTileERKN14GameActionData8TileDataE", Arg::None),
    ("robot_mined", "_ZN10GameEvents18sendRobotMinedItemERKN14GameActionData18RobotMinedItemDataE", Arg::None),
    ("robot_mined_tile", "_ZN10GameEvents18sendRobotMinedTileERKN14GameActionData8TileDataE", Arg::None),
    ("robot_pre_mined", "_ZN10GameEvents23sendPreRobotMinedEntityERKN14GameActionData15RobotEntityPairE", Arg::None),
    ("runtime_mod_setting_changed", "_ZN10GameEvents28sendRuntimeModSettingChangedEP6Player2IDI19ModSettingPrototypetE", Arg::Player),
    ("script_raised_built", "_ZN10GameEvents21sendScriptBuiltEntityEP6EntityPKNS_18ScriptRaiseContextE", Arg::None),
    ("script_raised_destroy", "_ZN10GameEvents25sendScriptDestroyedEntityEP6EntityPKNS_18ScriptRaiseContextE", Arg::None),
    ("script_raised_destroy_segmented_unit", "_ZN10GameEvents32sendScriptDestroyedSegmentedUnitEP23SegmentedUnitControllerPKNS_18ScriptRaiseContextE", Arg::None),
    ("script_raised_revive", "_ZN10GameEvents23sendScriptRevivedEntityERKN14GameActionData14EntityTagsPairEPKNS_18ScriptRaiseContextE", Arg::None),
    ("script_raised_set_tiles", "_ZN10GameEvents18sendScriptSetTilesERKN14GameActionData18ScriptSetTilesDataEPKNS_18ScriptRaiseContextE", Arg::None),
    ("script_raised_teleported", "_ZN10GameEvents26sendScriptTeleportedEntityERKN14GameActionData26ScriptTeleportedEntityDataEPKNS_18ScriptRaiseContextE", Arg::None),
    ("segment_entity_created", "_ZN10GameEvents24sendSegmentEntityCreatedEP7Segment", Arg::None),
    ("segmented_unit_created", "_ZN10GameEvents24sendSegmentedUnitCreatedERKN14GameActionData24SegmentedUnitCreatedDataE", Arg::None),
    ("selected_entity_changed", "_ZN10GameEvents25sendSelectedEntityChangedERKN14GameActionData16PlayerEntityPairE", Arg::None),
    ("space_platform_built_entity", "_ZN10GameEvents23sendPlatformBuiltEntityERKN14GameActionData23PlatformBuildEntityDataE", Arg::None),
    ("space_platform_built_tile", "_ZN10GameEvents21sendPlatformBuiltTileERKN14GameActionData8TileDataE", Arg::None),
    ("space_platform_changed_state", "_ZN10GameEvents29sendSpacePlatformChangedStateEP13SpacePlatform18SpacePlatformState", Arg::None),
    ("surface_created", "_ZN10GameEvents18sendSurfaceCreatedE12SurfaceIndex", Arg::None),
    ("technology_effects_reset", "_ZN10GameEvents26sendTechnologyEffectsResetE7ForceID", Arg::None),
    ("territory_created", "_ZN10GameEvents20sendTerritoryCreatedERKN14GameActionData20TerritoryCreatedDataE", Arg::None),
    ("train_changed_state", "_ZN10GameEvents21sendTrainChangedStateEP5TrainN13LuaTrainState4EnumE", Arg::None),
    ("train_created", "_ZN10GameEvents16sendTrainCreatedERKN14GameActionData16TrainCreatedDataE", Arg::None),
    ("trigger_created_entity", "_ZN10GameEvents24sendTriggerCreatedEntityEP6EntityS1_", Arg::None),
    ("unit_group_created", "_ZN10GameEvents20sendUnitGroupCreatedEP9UnitGroup", Arg::None),
    ("unit_group_finished_gathering", "_ZN10GameEvents30sendUnitGroupFinishedGatheringEP9UnitGroup", Arg::None),
];
