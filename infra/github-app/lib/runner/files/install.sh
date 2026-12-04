#!/usr/bin/env bash
# fenvix runner machine: install everything a runner needs, start nothing (root; safe to run again). Used by EC2 Image
# Builder to bake the runner image (lib/runner-fleet.ts). The build machine cannot read any of our SSM parameters.
#   1. tools (git, curl, strace, build tools, python3, iptables, the GitHub runner's libraries; no AWS CLI) and Node 22
#      (one pinned release from nodejs.org, sha256-checked; detjs and the customers' Node jobs need it);
#   2. users: `fenvix` runs the GitHub runner and the customers' jobs; `fenvix-post` holds the machine's summary
#      credential and sends run summaries, so job code can never read it;
#   3. instance metadata (the user data holds the machine's credentials) blocked for both users;
#   4. runner/bootstrap.sh install (fenvix-engine-cli at a pinned commit) as `fenvix`;
#   5. the job hooks (summary.json to the spool when a job ends; a marker when a job starts), the `bash` wrapper that
#      starts the engine on the recorded test step (block D, fenvix-bash), and rootless Docker for `services:` (D-5).
# The services (demo: fenvix-runner + poster; one machine per job: fenvix-job.target) start from the user data.
# Log: /var/log/fenvix-runner-setup.log
set -euo pipefail
exec > >(tee -a /var/log/fenvix-runner-setup.log) 2>&1
log() { printf '[fenvix-setup %s] %s\n' "$(date -u +%FT%TZ)" "$*"; }

# shellcheck source=/dev/null
. /etc/fenvix/runner.env
: "${FENVIX_ENGINE_CLI_COMMIT:?}" "${AWS_DEFAULT_REGION:?}"
# Node for the jobs and for detjs (fenvix-engine-cli runner/bootstrap.sh checks node >= 22). Pinned: version and the
# sha256 of node-v$NODE_VERSION-linux-x64.tar.gz from https://nodejs.org/dist/v22.23.5/SHASUMS256.txt.
NODE_VERSION=22.23.5
NODE_SHA256=c54118104acc524633b5abe106bbf44a53126ec8b4e5fa105cb92b5d7de8a1a1
RUNNER_HOME=/home/fenvix
ENGINE_DIR=$RUNNER_HOME/engine-cli
FENVIX_HOME=$RUNNER_HOME/fenvix
SPOOL=/var/spool/fenvix-summaries

log "1/5 tools"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
# The GitHub runner's own libraries are installed here, by name, as root. Its installdependencies.sh is never run:
# by step 4 it is a file the `fenvix` user owns, and code from step 4's downloads could have rewritten it (R-012 F5).
apt-get install -y -qq git curl tar strace build-essential python3 iptables ca-certificates \
  libicu74 libkrb5-3 liblttng-ust1t64 libssl3t64 zlib1g gnupg uidmap slirp4netns iproute2 >/dev/null

log "1/5 rootless Docker for the job user (block D, D-5, D-12): Docker's apt repository, key fingerprint checked"
install -m 0755 -d /etc/apt/keyrings
curl -fsSL -o /etc/apt/keyrings/docker.asc https://download.docker.com/linux/ubuntu/gpg
gpg --show-keys --with-colons /etc/apt/keyrings/docker.asc | grep -q '^fpr:*9DC858229FC7DD38854AE2D88D81803C0EBFCD88:' \
  || { log "ERROR: Docker's apt key is not 9DC8 5822 9FC7 DD38 854A E2D8 8D81 803C 0EBF CD88"; exit 1; }
echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu noble stable" >/etc/apt/sources.list.d/docker.list
apt-get update -qq
apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-ce-rootless-extras >/dev/null
# No root daemon: the docker group would be root (and the machine's credentials) for any job (F6).
systemctl disable --now docker.service docker.socket containerd.service >/dev/null 2>&1 || true
# Ubuntu 24.04 restricts unprivileged user namespaces: allowed for rootlesskit only, never machine-wide.
cat >/etc/apparmor.d/fenvix-rootlesskit <<'AA'
abi <abi/4.0>,
include <tunables/global>
"/usr/bin/rootlesskit" flags=(unconfined) {
  userns,
  include if exists <local/fenvix-rootlesskit>
}
AA
apparmor_parser -r /etc/apparmor.d/fenvix-rootlesskit

log "1/5 Node $NODE_VERSION (pinned; detjs and Node jobs need Node 22 or newer)"
# The official linux-x64 tarball from nodejs.org, checked against the sha256 pinned here AND against the release's
# own SHASUMS256.txt (both must name the same hash, so a changed pin or a changed release is refused). Update the
# version and the hash together, from https://nodejs.org/dist/v<version>/SHASUMS256.txt.
install_node() {
  local name="node-v$NODE_VERSION-linux-x64" dir="/usr/local/lib/nodejs" tmp
  if [ -x "$dir/$name/bin/node" ] && [ "$("$dir/$name/bin/node" --version)" = "v$NODE_VERSION" ]; then
    log "node v$NODE_VERSION already in $dir/$name"
  else
    tmp="$(mktemp -d)"
    curl -fsSL -o "$tmp/$name.tar.gz" "https://nodejs.org/dist/v$NODE_VERSION/$name.tar.gz"
    curl -fsSL -o "$tmp/SHASUMS256.txt" "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt"
    grep -qx "$NODE_SHA256  $name.tar.gz" "$tmp/SHASUMS256.txt" \
      || { log "ERROR: SHASUMS256.txt of v$NODE_VERSION does not list sha256 $NODE_SHA256 for $name.tar.gz"; exit 1; }
    (cd "$tmp" && echo "$NODE_SHA256  $name.tar.gz" | sha256sum -c -) \
      || { log "ERROR: $name.tar.gz does not match sha256 $NODE_SHA256"; exit 1; }
    mkdir -p "$dir"
    rm -rf "${dir:?}/$name"
    tar -xzf "$tmp/$name.tar.gz" -C "$dir"
    rm -rf "$tmp"
  fi
  local b
  for b in node npm npx corepack; do ln -sfn "$dir/$name/bin/$b" "/usr/local/bin/$b"; done
  log "node $(/usr/local/bin/node --version) -> /usr/local/bin/node"
}
install_node

log "2/5 users"
id fenvix >/dev/null 2>&1 || useradd --create-home --home-dir "$RUNNER_HOME" --shell /bin/bash fenvix
id fenvix-post >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin fenvix-post
install -d -m 0730 -o fenvix-post -g fenvix "$SPOOL"
install -d -m 0700 -o fenvix -g fenvix "$RUNNER_HOME/.fenvix"
# Rootless Docker: subordinate ids for `fenvix`, its manager kept (fenvix-dockerd.service runs dockerd as `fenvix`).
grep -q '^fenvix:' /etc/subuid || usermod --add-subuids 100000-165535 fenvix
grep -q '^fenvix:' /etc/subgid || usermod --add-subgids 100000-165535 fenvix
loginctl enable-linger fenvix

log "3/5 instance metadata blocked for the job user; ptrace of a process's own children allowed (strace -f)"
systemctl daemon-reload
systemctl enable --now fenvix-imds-block.service
printf 'kernel.yama.ptrace_scope = 1\n' >/etc/sysctl.d/60-fenvix-ptrace.conf
sysctl -q --system

log "4/5 fenvix-engine-cli at $FENVIX_ENGINE_CLI_COMMIT, runner/bootstrap.sh install (builds the engine: several minutes)"
if [ ! -d "$ENGINE_DIR/.git" ]; then
  runuser -u fenvix -- git clone -q https://github.com/Mircoguidetti/fenvix-engine-cli.git "$ENGINE_DIR"
fi
runuser -u fenvix -- git -C "$ENGINE_DIR" fetch -q origin "$FENVIX_ENGINE_CLI_COMMIT" || true
runuser -u fenvix -- git -C "$ENGINE_DIR" -c advice.detachedHead=false checkout -q --detach "$FENVIX_ENGINE_CLI_COMMIT"
runuser -u fenvix -- env HOME="$RUNNER_HOME" FENVIX_HOME="$FENVIX_HOME" bash "$ENGINE_DIR/runner/bootstrap.sh" install
# Nothing below runs, as root, a file the `fenvix` user owns or could have written.

log "5/5 job hooks, DOCKER_HOST, the bash wrapper first on the job PATH (bin/bash -> /opt/fenvix/bin/fenvix-bash, as fenvix)"
# Written as `fenvix`, never by root: a file in the job user's directory may be a symlink by now (R-012 F5).
# The hook paths end in .sh: the runner refuses any other and fails the job (amendment 1, D1a); old lines are replaced.
# shellcheck disable=SC2016 # expanded by the inner sh, on purpose
runuser -u fenvix -- env SPOOL="$SPOOL" ENV_FILE="$FENVIX_HOME/actions-runner/.env" sh -c '
  touch "$ENV_FILE"
  sed -i "/^ACTIONS_RUNNER_HOOK_JOB_COMPLETED=/d; /^ACTIONS_RUNNER_HOOK_JOB_STARTED=/d; /^FENVIX_SPOOL=/d" "$ENV_FILE"
  printf "ACTIONS_RUNNER_HOOK_JOB_COMPLETED=/opt/fenvix/bin/fenvix-job-completed.sh\nACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/fenvix/bin/fenvix-job-started.sh\nFENVIX_SPOOL=%s\n" "$SPOOL" >>"$ENV_FILE"
  grep -q "^DOCKER_HOST=" "$ENV_FILE" || echo "DOCKER_HOST=unix:///run/fenvix-docker/docker.sock" >>"$ENV_FILE"
  ln -sfn /opt/fenvix/bin/fenvix-bash "$(dirname "$ENV_FILE")/../bin/bash"'
systemctl daemon-reload
log "fenvix runner install done"

