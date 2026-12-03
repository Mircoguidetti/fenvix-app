#!/usr/bin/env bash
# Hookup check: the job environment a fenvix runner machine gives every job step, rebuilt from the real scripts
# (fenvix-engine-cli runner/bootstrap.sh write_job_env + build_engine's bin/, App install.sh:89 hooks), then which
# binary a customer's test command resolves to. No GitHub, no root.
#   bash docs/hookup-check/runner-env-sim.sh /path/to/fenvix-engine-cli
set -euo pipefail
ENGINE=${1:?path to a fenvix-engine-cli checkout}
S=$(mktemp -d); F=$S/home/fenvix; mkdir -p "$F/actions-runner" "$F/bin" "$F/detjs/bin"
B=$ENGINE/runner/bootstrap.sh
env -u HTTPS_PROXY -u https_proxy bash -c "set -euo pipefail; log(){ :; }; $(sed -n '/^sane_no_proxy()/,/^}/p;/^write_job_env()/,/^}/p' "$B"); HOME=$S/home FENVIX_HOME=$F FENVIX_PYTHON=3.13 RUNNER_DIR=$F/actions-runner; write_job_env"
install -m 755 "$ENGINE/runner/fenvix-run" "$F/bin/fenvix-run"                       # bootstrap.sh:106
printf '#!/bin/sh\n' >"$F/detjs/bin/detjs.js"; chmod +x "$F/detjs/bin/detjs.js"; ln -sfn "$F/detjs/bin/detjs.js" "$F/bin/detjs"  # :136
printf "ACTIONS_RUNNER_HOOK_JOB_COMPLETED=/opt/fenvix/bin/fenvix-job-completed\nACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/fenvix/bin/fenvix-job-started\nFENVIX_SPOOL=/var/spool/fenvix-summaries\n" >>"$F/actions-runner/.env"  # install.sh:89
echo "== job .env (\$S=$S)"; sed "s#$S#\$S#g" "$F/actions-runner/.env"
echo "== \$FENVIX_HOME/bin: $(ls "$F/bin" | tr '\n' ' ')"
P=$(grep '^PATH=' "$F/actions-runner/.env" | cut -d= -f2-)
echo "== what the customer's test command resolves to on the job PATH (before any setup-node step)"
for c in npm npx node vitest fenvix-run detjs; do printf '%-11s -> %s\n' "$c" "$(env -i PATH="$P" bash -c "command -v $c" | sed "s#$S#\$S#g" || echo '(not on PATH: node_modules/.bin via npx)')"; done
echo "== variables a Node test process would read (NODE_OPTIONS, npm_config_*, VITEST*): $(grep -cE '^(NODE_OPTIONS|npm_config|VITEST)' "$F/actions-runner/.env" || true)"
rm -rf "$S"
