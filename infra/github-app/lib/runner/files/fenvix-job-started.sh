#!/usr/bin/env bash
# GitHub runner job-started hook (ACTIONS_RUNNER_HOOK_JOB_STARTED; the path must end in .sh, amendment 1 D1a), as the
# job user, before any step and before "Initialize containers":
#   - a marker for the idle watchdog of a per-job machine (a machine whose job never came powers off);
#   - the baseline of the machine's listening sockets, $RUNNER_TEMP/fenvix-listeners.base (amendment 1, D1): what
#     is new at the test step is the job's (fenvix-bash). A failed read leaves no baseline (then the signal is set).
# Never fails the job.
mkdir -p "$HOME/.fenvix" 2>/dev/null && touch "$HOME/.fenvix/job-started" 2>/dev/null
if [ -n "${RUNNER_TEMP:-}" ]; then
  base="$RUNNER_TEMP/fenvix-listeners.base"
  if "$(dirname "$(readlink -f "$0")")/fenvix-listeners" >"$base.tmp" 2>/dev/null; then mv -f "$base.tmp" "$base"; else rm -f "$base.tmp"; fi
fi
exit 0
