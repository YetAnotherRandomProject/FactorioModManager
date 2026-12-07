# Image du spike KillMode (process-systemd.sh) : Debian 12 avec systemd comme PID 1.
FROM debian:12-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
        systemd systemd-sysv dbus xz-utils ca-certificates curl python3 procps iproute2 \
 && rm -rf /var/lib/apt/lists/* \
 && for u in getty.target systemd-logind.service systemd-timesyncd.service apt-daily.timer \
             apt-daily-upgrade.timer e2scrub_all.timer fstrim.timer; do systemctl mask "$u" || true; done
ENV LANG=C.UTF-8 TZ=UTC container=docker
STOPSIGNAL SIGRTMIN+3
CMD ["/lib/systemd/systemd"]
