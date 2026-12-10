#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod check;
mod config;
mod factorio;
mod instance;
mod journal;
mod modpack;
mod server;
mod sync;
mod transfer;
mod updater;

// Modules partagés avec le serveur manager.
use fmm_core::{changelog, portal, savefile, store, version};

slint::include_modules!();

fn main() -> anyhow::Result<()> {
    app::run(instance::link_arg())
}
