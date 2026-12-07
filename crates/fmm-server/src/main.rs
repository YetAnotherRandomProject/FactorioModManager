//! Serveur manager Factorio (voir docs/server-manager/PLAN.md).
//!
//! Ne vise que Linux (service systemd ou conteneur Docker) : il n'existe pas de serveur
//! headless officiel pour Windows. Sous Windows, le binaire compile en stub pour que
//! l'IDE et `cargo check --workspace` fonctionnent sur le poste de développement.

#[cfg(unix)]
fn main() {
    eprintln!("fmm-server {} : en cours de développement.", env!("CARGO_PKG_VERSION"));
    std::process::exit(1);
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
