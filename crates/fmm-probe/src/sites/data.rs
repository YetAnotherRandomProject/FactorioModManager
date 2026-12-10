//! Données des points d'émission, générées par tools/probe/site_data.py (voir PROBE.md).
//! Pour chaque point (adresse non relogée), les champs Lua de l'event et le chemin de leur
//! valeur depuis l'état au point d'émission. Fichier généré : ne pas modifier à la main.

use super::{Field, Kind, Op, Proto};

#[rustfmt::skip]
pub const SITE_DATA: &[(u64, &[Field])] = &[
    // entity_spawned
    (0x16f623b, &[
        Field { key: "spawner", kind: Kind::Entity("spawner_position"), value: &[Op::Reg(11)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Reg(1)], extra: &[] },
    ]),
    // pre_ghost_upgraded
    (0x171c165, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-408), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "ghost", kind: Kind::Entity("ghost_position"), value: &[Op::Addr(-400), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "target", kind: Kind::Proto(Proto::Entity), value: &[Op::Addr(-392), Op::Ld(0, 4, false)], extra: &[] },
        Field { key: "quality", kind: Kind::Proto(Proto::Quality), value: &[Op::Addr(-390), Op::Ld(0, 1, false)], extra: &[] },
    ]),
    // marked_for_upgrade
    (0x171c80a, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-120), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-112), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "target", kind: Kind::Proto(Proto::Entity), value: &[Op::Addr(-104), Op::Ld(0, 4, false)], extra: &[] },
        Field { key: "quality", kind: Kind::Proto(Proto::Quality), value: &[Op::Addr(-102), Op::Ld(0, 1, false)], extra: &[] },
        Field { key: "previous_target", kind: Kind::Proto(Proto::Entity), value: &[Op::Addr(-100), Op::Ld(0, 2, false)], extra: &[] },
        Field { key: "previous_quality", kind: Kind::Proto(Proto::Quality), value: &[Op::Addr(-98), Op::Ld(0, 1, false)], extra: &[] },
    ]),
    // player_display_resolution_changed
    (0x1720e78, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(14), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "width", kind: Kind::Int, value: &[Op::Reg(0)], extra: &[] },
    ]),
    // player_display_scale_changed
    (0x172198c, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_display_density_scale_changed
    (0x1722373, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_locale_changed
    (0x1722ec6, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-96), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "old_locale", kind: Kind::Str, value: &[Op::Addr(-152), Op::Ld(0, 8, false)], extra: &[Op::Addr(-144), Op::Ld(0, 8, false)] },
    ]),
    // entity_died
    (0x18f9b78, &[
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-304), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "cause", kind: Kind::Entity("cause_position"), value: &[Op::Addr(-296), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "force", kind: Kind::Force, value: &[Op::Addr(-280), Op::Ld(0, 1, false)], extra: &[] },
        Field { key: "damage_type", kind: Kind::Proto(Proto::Damage), value: &[Op::Addr(-279), Op::Ld(0, 1, false)], extra: &[] },
    ]),
    // marked_for_deconstruction
    (0x19018de, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-168), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-160), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // cancelled_upgrade
    (0x19024a0, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-120), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-112), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "target", kind: Kind::Proto(Proto::Entity), value: &[Op::Addr(-104), Op::Ld(0, 4, false)], extra: &[] },
        Field { key: "quality", kind: Kind::Proto(Proto::Quality), value: &[Op::Addr(-102), Op::Ld(0, 1, false)], extra: &[] },
    ]),
    // cancelled_deconstruction
    (0x193dddb, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-192), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-184), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // combat_robot_expired
    (0x19bf976, &[
        Field { key: "robot", kind: Kind::Entity("robot_position"), value: &[Op::Reg(11)], extra: &[] },
        Field { key: "owner", kind: Kind::Entity("owner_position"), value: &[Op::Reg(11), Op::Ld(448, 8, false)], extra: &[] },
    ]),
    // player_mined_entity
    (0x1fe6300, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-184), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-192), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // robot_mined_entity
    (0x1fe65a4, &[
        Field { key: "robot", kind: Kind::Entity("robot_position"), value: &[Op::Addr(-184), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-192), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // space_platform_mined_entity
    (0x1fe6fc3, &[
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-192), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // tower_mined_plant
    (0x1fe7980, &[
        Field { key: "tower", kind: Kind::Entity("tower_position"), value: &[Op::Reg(7)], extra: &[] },
        Field { key: "plant", kind: Kind::Entity("plant_position"), value: &[Op::Reg(11)], extra: &[] },
    ]),
    // pre_player_died
    (0x2023aec, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(7), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "cause", kind: Kind::Entity("cause_position"), value: &[Op::Reg(1)], extra: &[] },
    ]),
    // player_died
    (0x2025479, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-160), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "cause", kind: Kind::Entity("cause_position"), value: &[Op::Addr(-128), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // player_cancelled_crafting
    (0x2026f26, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(14), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // character_corpse_expired
    (0x202be60, &[
        Field { key: "corpse", kind: Kind::Entity("corpse_position"), value: &[Op::Reg(11)], extra: &[] },
    ]),
    // player_respawned
    (0x2041516, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(11), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // picked_up_item
    (0x22a9639, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // pre_player_mined_item
    (0x22b3715, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-184), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-176), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // player_changed_force
    (0x22c66c2, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(11), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "force", kind: Kind::Force, value: &[Op::Addr(-160), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // pre_player_removed
    (0x22da59b, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Add(1)], extra: &[] },
    ]),
    // player_removed
    (0x22db7f2, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Add(1)], extra: &[] },
    ]),
    // research_queued
    (0x23507eb, &[
        Field { key: "force", kind: Kind::Force, value: &[Op::Addr(-192), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(2), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // train_schedule_changed
    (0x241aac3, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-96), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_dropped_item
    (0x24274e6, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(2), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Reg(3)], extra: &[] },
    ]),
    // player_dropped_item_into_entity
    (0x2427e9c, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(14), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Reg(1)], extra: &[] },
    ]),
    // player_placed_equipment
    (0x242ebbc, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-272), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // equipment_inserted
    (0x242f52f, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-56), Op::Ld(0, 8, false), Op::Ld(40, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_removed_equipment
    (0x242ff98, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-360), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "count", kind: Kind::Int, value: &[Op::Addr(-364), Op::Ld(0, 4, false)], extra: &[] },
    ]),
    // equipment_removed
    (0x2430a3c, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-56), Op::Ld(0, 8, false), Op::Ld(40, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // pre_player_crafted_item
    (0x2435fd9, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(1), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "queued_count", kind: Kind::Int, value: &[Op::Addr(-240), Op::Ld(0, 4, false)], extra: &[] },
    ]),
    // player_flipped_entity
    (0x243b526, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-136), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-80), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // player_main_inventory_changed
    (0x244243e, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_cursor_stack_changed
    (0x2442c14, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_armor_inventory_changed
    (0x24433e4, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_gun_inventory_changed
    (0x2443bb4, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_ammo_inventory_changed
    (0x2444384, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_trash_inventory_changed
    (0x2444b54, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // spider_command_completed
    (0x24b0e2f, &[
        Field { key: "vehicle", kind: Kind::Entity("vehicle_position"), value: &[Op::Addr(-48), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // pre_build
    (0x24c38b4, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-216), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "position", kind: Kind::Pos(0.00390625), value: &[Op::Reg(3), Op::Ld(0, 4, false)], extra: &[Op::Reg(3), Op::Ld(4, 4, false)] },
        Field { key: "build_mode", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(24, 1, false)], extra: &[] },
        Field { key: "direction", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(8, 1, false)], extra: &[] },
        Field { key: "mirror", kind: Kind::Bool, value: &[Op::Reg(3), Op::Ld(28, 1, false)], extra: &[] },
        Field { key: "created_by_moving", kind: Kind::Bool, value: &[Op::Reg(3), Op::Ld(12, 1, false)], extra: &[] },
    ]),
    // cutscene_waypoint_reached
    (0x24d634c, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(8), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "waypoint_index", kind: Kind::Int, value: &[Op::Reg(11), Op::Add(1)], extra: &[] },
    ]),
    // cutscene_cancelled
    (0x24d75a3, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(0), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // cutscene_finished
    (0x24d7710, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(0), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // rocket_launched
    (0x24fbc70, &[
        Field { key: "rocket", kind: Kind::Entity("rocket_position"), value: &[Op::Reg(11)], extra: &[] },
        Field { key: "rocket_silo", kind: Kind::Entity("rocket_silo_position"), value: &[Op::Reg(8)], extra: &[] },
    ]),
    // unit_added_to_group
    (0x25414e4, &[
        Field { key: "unit", kind: Kind::Entity("unit_position"), value: &[Op::Reg(0)], extra: &[] },
    ]),
    // unit_removed_from_group
    (0x2541e94, &[
        Field { key: "unit", kind: Kind::Entity("unit_position"), value: &[Op::Reg(0)], extra: &[] },
    ]),
    // rocket_launch_ordered
    (0x259e7e4, &[
        Field { key: "rocket", kind: Kind::Entity("rocket_position"), value: &[Op::Reg(8)], extra: &[] },
        Field { key: "rocket_silo", kind: Kind::Entity("rocket_silo_position"), value: &[Op::Reg(11)], extra: &[] },
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(8), Op::Ld(344, 8, false), Op::Ld(536, 8, false), Op::Ld(1896, 8, false), Op::Ld(40, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // research_cancelled
    (0x25ec060, &[
        Field { key: "force", kind: Kind::Force, value: &[Op::Addr(-272), Op::Ld(0, 1, false)], extra: &[] },
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-264), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // pre_surface_cleared
    (0x2664909, &[
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Reg(11), Op::Add(1)], extra: &[] },
    ]),
    // surface_cleared
    (0x2665e84, &[
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Reg(1), Op::Add(1)], extra: &[] },
    ]),
    // pre_surface_deleted
    (0x266ad95, &[
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Reg(1), Op::Add(1)], extra: &[] },
    ]),
    // surface_deleted
    (0x266caa5, &[
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Reg(1), Op::Add(1)], extra: &[] },
    ]),
    // forces_merged
    (0x266fada, &[
        Field { key: "source_name", kind: Kind::Str, value: &[Op::Addr(-360), Op::Ld(0, 8, false)], extra: &[Op::Addr(-352), Op::Ld(0, 8, false)] },
        Field { key: "destination", kind: Kind::Force, value: &[Op::Addr(-327), Op::Ld(0, 1, false)], extra: &[] },
    ]),
    // pre_chunk_deleted
    (0x287659d, &[
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Reg(2), Op::Ld(40, 4, false), Op::Add(1)], extra: &[] },
        Field { key: "positions", kind: Kind::Pos(1.0), value: &[Op::Reg(2), Op::Ld(11952, 8, false), Op::Ld(32, 4, false)], extra: &[Op::Reg(2), Op::Ld(11952, 8, false), Op::Ld(36, 4, false)] },
    ]),
    // chunk_deleted
    (0x2878344, &[
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Reg(2), Op::Ld(40, 4, false), Op::Add(1)], extra: &[] },
        Field { key: "positions", kind: Kind::Pos(1.0), value: &[Op::Addr(-336), Op::Ld(0, 8, false), Op::Ld(32, 4, false)], extra: &[Op::Addr(-336), Op::Ld(0, 8, false), Op::Ld(36, 4, false)] },
    ]),
    // player_controller_changed
    (0x2887ef5, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(8), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "old_type", kind: Kind::Int, value: &[Op::Reg(0)], extra: &[] },
    ]),
    // player_changed_surface
    (0x28887dc, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(0), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 4, false), Op::Add(1)], extra: &[] },
    ]),
    // space_platform_pre_mined
    (0x28d2bed, &[
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-336), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // space_platform_mined_item
    (0x28d3c33, &[
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Addr(-424), Op::Ld(0, 8, false), Op::Ld(40, 4, false), Op::Add(1)], extra: &[] },
    ]),
    // space_platform_mined_tile
    (0x28d465c, &[
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Addr(-424), Op::Ld(0, 8, false), Op::Ld(40, 4, false), Op::Add(1)], extra: &[] },
    ]),
    // segmented_unit_died
    (0x28dfaed, &[
        Field { key: "cause", kind: Kind::Entity("cause_position"), value: &[Op::Addr(-272), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "force", kind: Kind::Force, value: &[Op::Addr(-264), Op::Ld(0, 1, false)], extra: &[] },
        Field { key: "damage_type", kind: Kind::Proto(Proto::Damage), value: &[Op::Addr(-263), Op::Ld(0, 1, false)], extra: &[] },
    ]),
    // post_segmented_unit_died
    (0x28e0515, &[
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Addr(-184), Op::Ld(0, 8, false), Op::Ld(40, 4, false), Op::Add(1)], extra: &[] },
        Field { key: "force", kind: Kind::Force, value: &[Op::Addr(-224), Op::Ld(0, 1, false)], extra: &[] },
        Field { key: "position", kind: Kind::Pos(0.00390625), value: &[Op::Addr(-216), Op::Ld(0, 8, false), Op::Ld(0, 4, false)], extra: &[Op::Addr(-216), Op::Ld(0, 8, false), Op::Ld(4, 4, false)] },
        Field { key: "orientation", kind: Kind::Num(2.3283064365386963e-10), value: &[Op::Addr(-216), Op::Ld(0, 8, false), Op::Ld(8, 4, false)], extra: &[] },
        Field { key: "prototype", kind: Kind::Proto(Proto::Entity), value: &[Op::Addr(-192), Op::Ld(0, 4, false)], extra: &[] },
        Field { key: "quality", kind: Kind::Proto(Proto::Quality), value: &[Op::Addr(-190), Op::Ld(0, 1, false)], extra: &[] },
        Field { key: "damage_type", kind: Kind::Proto(Proto::Damage), value: &[Op::Addr(-189), Op::Ld(0, 1, false)], extra: &[] },
    ]),
    // cargo_pod_started_ascending
    (0x28f97da, &[
        Field { key: "cargo_pod", kind: Kind::Entity("cargo_pod_position"), value: &[Op::Reg(11)], extra: &[] },
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(8), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // cargo_pod_finished_ascending
    (0x28fb343, &[
        Field { key: "cargo_pod", kind: Kind::Entity("cargo_pod_position"), value: &[Op::Addr(-48), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(2), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // cargo_pod_delivered_cargo
    (0x28fd17c, &[
        Field { key: "cargo_pod", kind: Kind::Entity("cargo_pod_position"), value: &[Op::Reg(14)], extra: &[] },
        Field { key: "spawned_container", kind: Kind::Entity("spawned_container_position"), value: &[Op::Reg(2)], extra: &[] },
    ]),
    // cargo_pod_finished_descending
    (0x28fddd4, &[
        Field { key: "cargo_pod", kind: Kind::Entity("cargo_pod_position"), value: &[Op::Reg(1)], extra: &[] },
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-88), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // land_mine_armed
    (0x290e513, &[
        Field { key: "mine", kind: Kind::Entity("mine_position"), value: &[Op::Reg(11)], extra: &[] },
    ]),
    // tower_planted_seed
    (0x2914ec7, &[
        Field { key: "tower", kind: Kind::Entity("tower_position"), value: &[Op::Reg(1)], extra: &[] },
        Field { key: "plant", kind: Kind::Entity("plant_position"), value: &[Op::Addr(-64), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // tower_pre_mined_plant
    (0x2915ea2, &[
        Field { key: "tower", kind: Kind::Entity("tower_position"), value: &[Op::Reg(11)], extra: &[] },
        Field { key: "plant", kind: Kind::Entity("plant_position"), value: &[Op::Reg(1)], extra: &[] },
    ]),
    // redo_applied
    (0x2950125, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(7), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // undo_applied
    (0x2950c65, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(7), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // trigger_fired_artillery
    (0x296bfea, &[
        Field { key: "entity", kind: Kind::Entity("entity_position"), value: &[Op::Addr(-88), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "source", kind: Kind::Entity("source_position"), value: &[Op::Reg(8)], extra: &[] },
    ]),
    // surface_renamed
    (0x2af6390, &[
        Field { key: "surface_index", kind: Kind::Int, value: &[Op::Addr(-224), Op::Ld(0, 8, false), Op::Ld(40, 4, false), Op::Add(1)], extra: &[] },
        Field { key: "old_name", kind: Kind::Str, value: &[Op::Addr(-216), Op::Ld(0, 8, false)], extra: &[Op::Addr(-208), Op::Ld(0, 8, false)] },
        Field { key: "new_name", kind: Kind::Str, value: &[Op::Addr(-184), Op::Ld(0, 8, false)], extra: &[Op::Addr(-176), Op::Ld(0, 8, false)] },
    ]),
    // brush_cloned
    (0x2b2e17b, &[
        Field { key: "source_offset", kind: Kind::Pos(1.0), value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(0, 8, false), Op::Ld(8, 4, false)], extra: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(0, 8, false), Op::Ld(12, 4, false)] },
        Field { key: "destination_offset", kind: Kind::Pos(1.0), value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(0, 8, false), Op::Ld(16, 4, false)], extra: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(0, 8, false), Op::Ld(20, 4, false)] },
        Field { key: "source_positions", kind: Kind::Pos(1.0), value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(0, 8, false), Op::Ld(48, 8, false), Op::Ld(32, 4, false)], extra: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(0, 8, false), Op::Ld(48, 8, false), Op::Ld(36, 4, false)] },
        Field { key: "destination_force", kind: Kind::Force, value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(8, 1, false)], extra: &[] },
        Field { key: "clone_tiles", kind: Kind::Bool, value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(48, 1, false)], extra: &[] },
        Field { key: "clone_entities", kind: Kind::Bool, value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(49, 1, false)], extra: &[] },
        Field { key: "clone_decoratives", kind: Kind::Bool, value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(50, 1, false)], extra: &[] },
        Field { key: "clear_destination_entities", kind: Kind::Bool, value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(51, 1, false)], extra: &[] },
        Field { key: "clear_destination_decoratives", kind: Kind::Bool, value: &[Op::Addr(-104), Op::Ld(0, 8, false), Op::Ld(52, 1, false)], extra: &[] },
    ]),
    // area_cloned
    (0x2b31d25, &[
        Field { key: "destination_force", kind: Kind::Force, value: &[Op::Addr(16), Op::Ld(48, 1, false)], extra: &[] },
        Field { key: "clone_tiles", kind: Kind::Bool, value: &[Op::Addr(16), Op::Ld(88, 1, false)], extra: &[] },
        Field { key: "clone_entities", kind: Kind::Bool, value: &[Op::Addr(16), Op::Ld(89, 1, false)], extra: &[] },
        Field { key: "clone_decoratives", kind: Kind::Bool, value: &[Op::Addr(16), Op::Ld(90, 1, false)], extra: &[] },
        Field { key: "clear_destination_entities", kind: Kind::Bool, value: &[Op::Addr(16), Op::Ld(91, 1, false)], extra: &[] },
        Field { key: "clear_destination_decoratives", kind: Kind::Bool, value: &[Op::Addr(16), Op::Ld(92, 1, false)], extra: &[] },
    ]),
    // segmented_unit_damaged
    (0x2b8e3a7, &[
        Field { key: "cause", kind: Kind::Entity("cause_position"), value: &[Op::Addr(-256), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "source", kind: Kind::Entity("source_position"), value: &[Op::Addr(-248), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "force", kind: Kind::Force, value: &[Op::Addr(-240), Op::Ld(0, 1, false)], extra: &[] },
        Field { key: "damage_type", kind: Kind::Proto(Proto::Damage), value: &[Op::Addr(-239), Op::Ld(0, 1, false)], extra: &[] },
    ]),
    // cutscene_started
    (0x2c56169, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(0), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // pre_player_toggled_map_editor
    (0x2c77ecc, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(8), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_toggled_map_editor
    (0x2c787cd, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_used_capsule
    (0x2e1e3ec, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(14), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_pipette
    (0x2e2e5c9, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-128), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "item", kind: Kind::Proto(Proto::Item), value: &[Op::Reg(1)], extra: &[] },
        Field { key: "quality", kind: Kind::Proto(Proto::Quality), value: &[Op::Addr(-64), Op::Ld(0, 1, false)], extra: &[] },
    ]),
    // permission_group_added
    (0x2e5710b, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-152), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // pre_permission_group_deleted
    (0x2e5b9f5, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-200), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // permission_group_deleted
    (0x2e5c7e6, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-168), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "group_name", kind: Kind::Str, value: &[Op::Addr(-152), Op::Ld(0, 8, false)], extra: &[Op::Addr(-144), Op::Ld(0, 8, false)] },
        Field { key: "id", kind: Kind::Int, value: &[Op::Addr(-160), Op::Ld(0, 4, false)], extra: &[] },
    ]),
    // console_command
    (0x2f0817b, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-360), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "command", kind: Kind::Str, value: &[Op::Addr(-352), Op::Ld(0, 8, false)], extra: &[Op::Addr(-344), Op::Ld(0, 8, false)] },
        Field { key: "parameters", kind: Kind::Str, value: &[Op::Addr(-320), Op::Ld(0, 8, false)], extra: &[Op::Addr(-312), Op::Ld(0, 8, false)] },
    ]),
    // force_reset
    (0x2f68ba2, &[
        Field { key: "force", kind: Kind::Force, value: &[Op::Reg(8)], extra: &[] },
    ]),
    // chart_tag_added
    (0x2f81664, &[
        Field { key: "force", kind: Kind::Force, value: &[Op::Addr(-208), Op::Ld(0, 4, false)], extra: &[] },
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-248), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // pre_entity_settings_pasted
    (0x304b68b, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "source", kind: Kind::Entity("source_position"), value: &[Op::Addr(-128), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "destination", kind: Kind::Entity("destination_position"), value: &[Op::Addr(-96), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // entity_settings_pasted
    (0x304bfd7, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "source", kind: Kind::Entity("source_position"), value: &[Op::Addr(-128), Op::Ld(0, 8, false)], extra: &[] },
        Field { key: "destination", kind: Kind::Entity("destination_position"), value: &[Op::Addr(-96), Op::Ld(0, 8, false)], extra: &[] },
    ]),
    // chart_tag_removed
    (0x3069519, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-120), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // worker_robot_expired
    (0x339f516, &[
        Field { key: "robot", kind: Kind::Entity("robot_position"), value: &[Op::Reg(11)], extra: &[] },
    ]),
    // player_configured_blueprint
    (0x3578041, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // research_moved
    (0x35847e8, &[
        Field { key: "force", kind: Kind::Force, value: &[Op::Reg(8)], extra: &[] },
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(11), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // lua_shortcut
    (0x358ad57, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-128), Op::Ld(0, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "prototype_name", kind: Kind::Str, value: &[Op::Addr(-120), Op::Ld(0, 8, false)], extra: &[Op::Addr(-112), Op::Ld(0, 8, false)] },
    ]),
    // gui_text_changed
    (0x3592b39, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-160), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "text", kind: Kind::Str, value: &[Op::Addr(-144), Op::Ld(0, 8, false)], extra: &[Op::Addr(-136), Op::Ld(0, 8, false)] },
    ]),
    // gui_click
    (0x3597672, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-168), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "button", kind: Kind::Int, value: &[Op::Reg(8)], extra: &[] },
    ]),
    // gui_confirmed
    (0x3598070, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(12), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // gui_inventory_action
    (0x3599048, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-152), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "alt", kind: Kind::Bool, value: &[Op::Addr(-56), Op::Ld(0, 8, false), Op::Ld(32, 1, false)], extra: &[] },
        Field { key: "control", kind: Kind::Bool, value: &[Op::Addr(-56), Op::Ld(0, 8, false), Op::Ld(33, 1, false)], extra: &[] },
        Field { key: "shift", kind: Kind::Bool, value: &[Op::Addr(-56), Op::Ld(0, 8, false), Op::Ld(34, 1, false)], extra: &[] },
        Field { key: "item", kind: Kind::Proto(Proto::Item), value: &[Op::Addr(-56), Op::Ld(0, 8, false), Op::Ld(38, 2, false)], extra: &[] },
        Field { key: "quality", kind: Kind::Proto(Proto::Quality), value: &[Op::Addr(-56), Op::Ld(0, 8, false), Op::Ld(40, 4, false)], extra: &[] },
    ]),
    // string_translated
    (0x359a70a, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-448), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "result", kind: Kind::Str, value: &[Op::Addr(-336), Op::Ld(0, 8, false)], extra: &[Op::Addr(-328), Op::Ld(0, 8, false)] },
    ]),
    // player_clicked_gps_tag
    (0x359b595, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-240), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "position", kind: Kind::Pos(0.00390625), value: &[Op::Addr(-144), Op::Ld(0, 4, false)], extra: &[Op::Addr(-140), Op::Ld(0, 4, false)] },
        Field { key: "surface", kind: Kind::Str, value: &[Op::Addr(-136), Op::Ld(0, 8, false)], extra: &[Op::Addr(-128), Op::Ld(0, 8, false)] },
    ]),
    // gui_hover
    (0x359f0d3, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(12), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // gui_leave
    (0x359f983, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(12), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // achievement_gained
    (0x35a0234, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(12), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_input_method_changed
    (0x35a58e7, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(3), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_toggled_alt_mode
    (0x35a61df, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(2), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_used_spidertron_remote
    (0x35b0855, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(13), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_created
    (0x35b273b, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-80), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_joined_game
    (0x35b2f31, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-80), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // udp_packet_received
    (0x35b5eed, &[
        Field { key: "payload", kind: Kind::Str, value: &[Op::Addr(-168), Op::Ld(0, 8, false)], extra: &[Op::Addr(-160), Op::Ld(0, 8, false)] },
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-176), Op::Ld(0, 2, false), Op::Add(1)], extra: &[] },
    ]),
    // player_kicked
    (0x35d1a11, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-264), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "by_player", kind: Kind::Int, value: &[Op::Addr(-256), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "reason", kind: Kind::Str, value: &[Op::Addr(-248), Op::Ld(0, 8, false)], extra: &[Op::Addr(-240), Op::Ld(0, 8, false)] },
    ]),
    // player_banned
    (0x35d3153, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-208), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "player_name", kind: Kind::Str, value: &[Op::Addr(-192), Op::Ld(0, 8, false)], extra: &[Op::Addr(-184), Op::Ld(0, 8, false)] },
        Field { key: "by_player", kind: Kind::Int, value: &[Op::Addr(-200), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "reason", kind: Kind::Str, value: &[Op::Addr(-160), Op::Ld(0, 8, false)], extra: &[Op::Addr(-152), Op::Ld(0, 8, false)] },
    ]),
    // player_unbanned
    (0x35d4694, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Addr(-176), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "player_name", kind: Kind::Str, value: &[Op::Addr(-160), Op::Ld(0, 8, false)], extra: &[Op::Addr(-152), Op::Ld(0, 8, false)] },
        Field { key: "by_player", kind: Kind::Int, value: &[Op::Addr(-168), Op::Ld(0, 8, false), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
        Field { key: "reason", kind: Kind::Str, value: &[Op::Addr(-128), Op::Ld(0, 8, false)], extra: &[Op::Addr(-120), Op::Ld(0, 8, false)] },
    ]),
    // player_muted
    (0x35d73f7, &[
        Field { key: "player_index", kind: Kind::Int, value: &[Op::Reg(0), Op::Ld(40, 2, false), Op::Add(1)], extra: &[] },
    ]),
];
