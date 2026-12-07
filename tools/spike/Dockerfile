# Image de travail du spike (tag fmm-spike:latest), construite par in-docker.sh.
# Base par defaut identique a celle visee par fmm-server : Debian 12 (glibc 2.36).
# FMM_SPIKE_BASE=debian:13-slim (glibc 2.41) est necessaire pour le headless arm64 2.1 (GLIBC_2.38).
ARG BASE=debian:12-slim
FROM ${BASE}

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
        xz-utils ca-certificates curl python3 procps iproute2 \
 && rm -rf /var/lib/apt/lists/*

ENV LANG=C.UTF-8 TZ=UTC
WORKDIR /repo
