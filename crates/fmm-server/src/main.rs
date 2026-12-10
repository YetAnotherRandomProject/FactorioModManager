//! Serveur manager Factorio (voir docs/server-manager/PLAN.md).
//!
//! Ne vise que Linux (service systemd ou conteneur Docker) : il n'existe pas de serveur
//! headless officiel pour Windows. Sous Windows, le binaire compile en stub pour que
//! l'IDE et `cargo check --workspace` fonctionnent sur le poste de développement.

#[cfg(unix)]
mod api;
#[cfg(unix)]
mod auth;
#[cfg(unix)]
mod backups;
#[cfg(unix)]
mod extra;
#[cfg(unix)]
mod game;
#[cfg(unix)]
mod headless;
#[cfg(unix)]
mod jobs;
#[cfg(unix)]
mod metrics;
#[cfg(unix)]
mod modinfo;
#[cfg(unix)]
mod notify;
#[cfg(unix)]
mod probe;
#[cfg(unix)]
mod rcon;
#[cfg(unix)]
mod saves;
#[cfg(unix)]
mod state;

#[cfg(unix)]
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();
    fmm_core::set_logger(|m| tracing::info!("{m}"));
    let app = state::load(state::Config::from_env())?;
    backups::spawn_scheduler(app.clone());
    metrics::spawn(app.clone());
    api::serve(app).await
}

#[cfg(not(unix))]
fn main() {
    eprintln!(
        "fmm-server {} : plateforme non supportée. Sous Windows, utilisez l'image Docker \
         (Docker Desktop) : voir docs/server-manager/PLAN.md.",
        env!("CARGO_PKG_VERSION")
    );
    std::process::exit(1);
}
