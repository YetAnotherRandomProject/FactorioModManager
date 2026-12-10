# Image du serveur manager : interface web + fmm-server + outils pour le headless Factorio.
#   docker build -f deploy/Dockerfile -t fmm-server .
#   docker run -d -p 8080:8080 -p 34197:34197/udp -v fmm-data:/data fmm-server

FROM node:24-bookworm-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM rust:1-bookworm AS server
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
# Seuls fmm-core, fmm-server et la sonde sont compilés (pas l'app de bureau ni Slint).
RUN cargo build --release --locked -p fmm-server -p fmm-probe

# trixie : glibc 2.41, requise par le headless arm64 2.1 (>= 2.38, voir tools/spike/RESULTS.md).
FROM debian:trixie-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates xz-utils tini \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 845 --home-dir /data --shell /usr/sbin/nologin factorio \
    && mkdir -p /data && chown factorio:factorio /data
COPY --from=server /src/target/release/fmm-server /usr/local/bin/fmm-server
# Sonde native (x86_64 seulement, vide ailleurs) : events du jeu sans mod. FMM_PROBE=off la coupe.
COPY --from=server /src/target/release/libfmm_probe.so /usr/local/lib/fmm/libfmm_probe.so
COPY --from=web /web/build /opt/fmm/web
ENV FMM_DATA=/data FMM_WEB=/opt/fmm/web FMM_LISTEN=0.0.0.0:8080
USER factorio
VOLUME /data
EXPOSE 8080/tcp 34197/udp
# tini relaie SIGTERM : le manager arrête la partie proprement (sauvegarde) avant de quitter.
STOPSIGNAL SIGTERM
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/fmm-server"]
