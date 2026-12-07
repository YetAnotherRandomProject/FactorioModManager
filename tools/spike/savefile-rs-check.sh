#!/usr/bin/env bash
# Passe les saves du spike au VRAI parseur crates/fmm-desktop/src/savefile.rs (test ignore
# `real_save`), sur l'hote (toolchain Rust requise, pas de Docker). A lancer apres saves.sh.
#
#   tools/spike/savefile-rs-check.sh
#
# Fixture : fixtures/saves/savefile-rs-real-save.txt, a comparer avec le contenu reel de
# level.dat0 (header-*.json / report.txt).
set -euo pipefail
SPIKE_DIR=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$SPIKE_DIR/../.." && pwd)
out=$SPIKE_DIR/fixtures/saves/savefile-rs-real-save.txt
cd "$REPO"
{
    echo "# cargo test -p factorio-mod-manager real_save -- --ignored (savefile.rs actuel)"
    for save in "$SPIKE_DIR"/fixtures/saves/*/save-*.zip; do
        rel=${save#"$SPIKE_DIR"/}
        echo "== $rel"
        FMM_TEST_SAVE=$save timeout 900 cargo test -q -p factorio-mod-manager real_save -- --ignored --nocapture 2>&1 \
            | sed -n '/^Factorio \|^  [^ ]* [0-9][0-9.]*$/p'
    done
    echo
    echo "# Contenu reel de level.dat0 (saves.sh, report.txt) : save-stale-level-init.zip contient"
    echo "# fmm-spike-plain 1.1.0 ; level-init.dat (lu en premier par savefile.rs) a garde 1.0.0."
} > "$out"
cat "$out"
