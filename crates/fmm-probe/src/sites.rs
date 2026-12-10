//! Points d'émission inlinés : la plupart des events n'ont pas de fonction `GameEvents::send*`,
//! leur code d'envoi est recopié dans la fonction qui les déclenche. Chacun commence pareil :
//! l'id de l'event est rangé dans la pile (`mov dword [rbp-d], ID`), puis le moteur lit le script
//! de la carte (`[… + 0x490]`) pour savoir qui est abonné. On repère ce motif dans le code du jeu
//! et on y pose un hook au milieu de la fonction (voir `hook::install_site`).

use crate::hook;
use iced_x86::{Decoder, DecoderOptions, FlowControl, Mnemonic, OpKind, Register};
use std::ops::Range;

/// `defines.events` du jeu 2.1.25, sans le préfixe `on_` (id = indice).
#[rustfmt::skip]
pub const EVENT_NAMES: [&str; 227] = [
    "tick", "gui_click", "gui_text_changed", "gui_checked_state_changed", "entity_died", "picked_up_item",
    "built_entity", "sector_scanned", "player_mined_item", "pre_build", "cargo_pod_started_ascending",
    "cargo_pod_finished_ascending", "cargo_pod_finished_descending", "cargo_pod_delivered_cargo",
    "rocket_launched", "pre_player_mined_item", "chunk_generated", "player_crafted_item",
    "robot_built_entity", "robot_pre_mined", "robot_mined", "research_started", "research_finished",
    "research_reversed", "research_cancelled", "research_queued", "player_rotated_entity",
    "player_flipped_entity", "marked_for_deconstruction", "cancelled_deconstruction",
    "trigger_created_entity", "train_changed_state", "player_created", "resource_depleted",
    "player_driving_changed_state", "force_created", "forces_merging", "player_cursor_stack_changed",
    "pre_entity_settings_pasted", "entity_settings_pasted", "blueprint_settings_pasted",
    "player_main_inventory_changed", "cutscene_waypoint_reached", "lua_shortcut",
    "player_armor_inventory_changed", "player_ammo_inventory_changed", "player_gun_inventory_changed",
    "player_placed_equipment", "player_removed_equipment", "pre_player_died", "player_died",
    "player_respawned", "player_joined_game", "player_left_game", "player_built_tile", "player_mined_tile",
    "robot_built_tile", "robot_mined_tile", "player_selected_area", "player_alt_selected_area",
    "player_super_forced_selected_area", "player_changed_surface", "player_controller_changed",
    "selected_entity_changed", "market_item_purchased", "player_dropped_item",
    "player_dropped_item_into_entity", "biter_base_built", "player_changed_force", "entity_renamed",
    "gui_selection_state_changed", "runtime_mod_setting_changed", "surface_created", "surface_deleted",
    "pre_surface_deleted", "robot_mined_entity", "player_mined_entity", "space_platform_mined_entity",
    "space_platform_pre_mined", "space_platform_mined_item", "space_platform_built_entity",
    "space_platform_built_tile", "space_platform_mined_tile", "train_created", "gui_elem_changed",
    "player_setup_blueprint", "player_deconstructed_area", "player_configured_blueprint", "console_chat",
    "console_command", "player_removed", "player_used_capsule", "player_promoted", "player_demoted",
    "script_raised_built", "script_raised_destroy", "script_raised_revive", "script_raised_teleported",
    "script_raised_set_tiles", "script_raised_destroy_segmented_unit", "combat_robot_expired",
    "worker_robot_expired", "player_changed_position", "mod_item_opened", "gui_opened", "gui_closed",
    "gui_value_changed", "player_muted", "player_unmuted", "player_cheat_mode_enabled",
    "player_cheat_mode_disabled", "character_corpse_expired", "pre_ghost_deconstructed", "pre_ghost_upgraded",
    "player_pipette", "player_display_resolution_changed", "player_display_scale_changed",
    "player_display_density_scale_changed", "pre_player_crafted_item", "player_cancelled_crafting",
    "entity_damaged", "chunk_charted", "technology_effects_reset", "force_reset", "land_mine_armed",
    "forces_merged", "player_trash_inventory_changed", "pre_player_left_game", "surface_cleared",
    "pre_surface_cleared", "chunk_deleted", "train_schedule_changed", "player_banned", "player_kicked",
    "player_unbanned", "rocket_launch_ordered", "script_path_request_finished", "ai_command_completed",
    "marked_for_upgrade", "cancelled_upgrade", "player_toggled_map_editor", "entity_cloned", "area_cloned",
    "brush_cloned", "game_created_from_scenario", "singleplayer_init", "multiplayer_init", "surface_imported",
    "surface_renamed", "player_toggled_alt_mode", "player_repaired_entity", "player_fast_transferred",
    "pre_chunk_deleted", "pre_robot_exploded_cliff", "robot_exploded_cliff", "post_entity_died",
    "entity_spawned", "segment_entity_created", "pre_player_removed", "unit_group_created",
    "unit_added_to_group", "unit_removed_from_group", "unit_group_finished_gathering", "build_base_arrived",
    "trigger_fired_artillery", "chart_tag_added", "chart_tag_modified", "chart_tag_removed", "gui_confirmed",
    "gui_location_changed", "gui_selected_tab_changed", "gui_switch_state_changed", "gui_inventory_action",
    "force_friends_changed", "force_cease_fire_changed", "string_translated", "script_trigger_effect",
    "player_set_quick_bar_slot", "pre_player_toggled_map_editor", "pre_script_inventory_resized",
    "script_inventory_resized", "object_destroyed", "player_clicked_gps_tag", "player_flushed_fluid",
    "permission_group_edited", "pre_permission_string_imported", "permission_string_imported",
    "pre_permission_group_deleted", "permission_group_deleted", "permission_group_added",
    "cutscene_cancelled", "player_used_spidertron_remote", "spider_command_completed",
    "entity_logistic_slot_changed", "undo_applied", "redo_applied", "equipment_inserted", "equipment_removed",
    "space_platform_changed_state", "player_reverse_selected_area", "player_alt_reverse_selected_area",
    "gui_hover", "gui_leave", "entity_color_changed", "player_color_changed", "cutscene_started",
    "cutscene_finished", "player_input_method_changed", "achievement_gained", "player_locale_changed",
    "research_moved", "pre_scenario_finished", "udp_packet_received", "tower_planted_seed",
    "tower_pre_mined_plant", "tower_mined_plant", "segmented_unit_died", "post_segmented_unit_died",
    "segmented_unit_damaged", "segmented_unit_created", "territory_created", "territory_destroyed",
    "player_music_changed", "next_day_started", "player_start_selected_area", "player_change_selected_area",
    "player_cancel_selected_area",
];

/// Déplacement de `LuaGameScript*` dans l'objet lu juste après l'id (vérifié sur 2.1.25).
const SCRIPT_FIELD: i64 = 0x490;
/// Nombre d'instructions après le `mov` où doit apparaître la lecture du script.
const LOOKAHEAD: usize = 4;

/// Un point d'émission trouvé.
pub struct Site {
    pub at: usize,
    pub event: &'static str,
}

/// Cherche les points d'émission dans `text` (code du jeu, déjà chargé à l'adresse `base`).
/// `funcs` : début et taille de chaque fonction, triés, pour vérifier qu'aucun saut ne tombe
/// dans les octets remplacés.
pub fn scan(text: &[u8], base: usize, funcs: &[(usize, usize)]) -> (Vec<Site>, usize) {
    let mut out = Vec::new();
    let mut refused = 0;
    let mut checked: Option<(Range<usize>, Vec<usize>)> = None;
    let mut i = 0;
    while i + 7 <= text.len() {
        // mov dword ptr [rbp + disp8], imm32 : c7 45 dd ii ii ii ii
        if !(text[i] == 0xc7 && text[i + 1] == 0x45 && text[i + 2] >= 0x80) {
            i += 1;
            continue;
        }
        let start = i;
        let at = base + start;
        let id = u32::from_le_bytes([text[i + 3], text[i + 4], text[i + 5], text[i + 6]]) as usize;
        i += 1;
        let Some(&event) = EVENT_NAMES.get(id) else { continue };
        let window = &text[start..(start + 64).min(text.len())];
        if !reads_script(window, at) {
            continue;
        }
        // Fonction englobante : le site doit être une frontière d'instruction et aucun saut
        // direct ne doit viser l'intérieur des octets remplacés.
        let Some(func) = containing(funcs, at) else {
            refused += 1;
            continue;
        };
        if checked.as_ref().is_none_or(|(r, _)| *r != func) {
            let code = &text[func.start - base..func.end - base];
            checked = Some((func.clone(), boundaries_and_targets(code, func.start)));
        }
        let (_, info) = checked.as_ref().unwrap();
        // Simple coïncidence d'octets (pas une instruction du code) : ignorée sans bruit.
        if info.binary_search(&(at << 1)).is_err() {
            continue;
        }
        match hook::site_patch_len(window, at) {
            Some(len) if safe(info, at, len) => out.push(Site { at, event }),
            _ => refused += 1,
        }
    }
    (out, refused)
}

/// Le motif : lecture de `[reg + 0x490]` dans les instructions qui suivent le `mov`.
fn reads_script(code: &[u8], ip: usize) -> bool {
    let mut d = Decoder::with_ip(64, code, ip as u64, DecoderOptions::NONE);
    let first = d.decode();
    if first.mnemonic() != Mnemonic::Mov || first.memory_base() != Register::RBP || first.len() != 7 {
        return false;
    }
    (0..LOOKAHEAD).any(|_| {
        let ins = d.decode();
        !ins.is_invalid()
            && ins.mnemonic() == Mnemonic::Mov
            && ins.op1_kind() == OpKind::Memory
            && ins.memory_displacement64() as i64 == SCRIPT_FIELD
    })
}

fn containing(funcs: &[(usize, usize)], at: usize) -> Option<Range<usize>> {
    let k = funcs.partition_point(|&(a, _)| a <= at).checked_sub(1)?;
    let (a, size) = funcs[k];
    (at < a + size).then_some(a..a + size)
}

/// Encodage : début de chaque instruction (valeur paire) et cible de chaque saut direct
/// (valeur impaire), triés.
fn boundaries_and_targets(code: &[u8], ip: usize) -> Vec<usize> {
    let mut v = Vec::new();
    let mut d = Decoder::with_ip(64, code, ip as u64, DecoderOptions::NONE);
    while d.can_decode() {
        let ins = d.decode();
        v.push((ins.ip() as usize) << 1);
        if matches!(
            ins.flow_control(),
            FlowControl::UnconditionalBranch | FlowControl::ConditionalBranch | FlowControl::Call
        ) && matches!(ins.op0_kind(), OpKind::NearBranch64)
        {
            v.push(((ins.near_branch_target() as usize) << 1) | 1);
        }
    }
    v.sort_unstable();
    v
}

fn safe(info: &[usize], at: usize, len: usize) -> bool {
    let lo = info.partition_point(|&x| x < ((at + 1) << 1));
    let hi = info.partition_point(|&x| x < ((at + len) << 1));
    !info[lo..hi].iter().any(|x| x & 1 == 1)
}
