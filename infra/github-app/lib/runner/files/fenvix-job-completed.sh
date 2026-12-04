#!/usr/bin/env bash
# GitHub runner job-completed hook (ACTIONS_RUNNER_HOOK_JOB_COMPLETED), as the job user. Puts the job's summary.json
# (written by runner/fenvix-run, default $RUNNER_TEMP/fenvix/summary.json) with the job's ids into the spool; the
# poster sends it. Without a summary (block D, D-4/D-11): the line "engine not used: <reason>" that the bash wrapper
# wrote ($RUNNER_TEMP/fenvix/not-used.txt, its last line, with switchOff when it turned the parallel switch off), or,
# for a job whose recorded test step never reached the wrapper (shell sh), the reason recorded at onboarding. Never
# fails the job: nothing to send means the App publishes the run without a summary.
dir="${RUNNER_TEMP:-/nonexistent}/fenvix"
summary="${FENVIX_SUMMARY_PATH:-$dir/summary.json}"
python3 -I - "$summary" "$dir" "${FENVIX_SPOOL:-/var/spool/fenvix-summaries}" <<'PY' || echo "fenvix: could not queue the summary"
import base64, json, os, sys, uuid
path, d, spool = sys.argv[1], sys.argv[2], sys.argv[3]
env = None
if os.path.isfile(path):
    with open(path, encoding="utf-8") as f:
        env = {"summary": json.load(f)}
    if os.path.exists(os.path.join(d, "job-services")):
        env["jobServices"] = True   # amendment 1, D1b: the engine's guard saw an undeclared service
else:
    reason = None
    try:
        with open(os.path.join(d, "not-used.txt"), encoding="utf-8") as f:
            lines = [l.strip() for l in f if l.strip()]
        reason = lines[-1] if lines else None
    except OSError:
        pass
    if reason is None:
        try:
            steps = json.loads(base64.b64decode(os.environ.get("FENVIX_TEST_STEPS_B64", "")).decode("utf-8") or "[]")
        except ValueError:
            steps = []
        repo = os.environ.get("GITHUB_REPOSITORY", "")
        wf = os.environ.get("GITHUB_WORKFLOW_REF", "").rsplit("@", 1)[0]
        wf = wf[len(repo) + 1:] if repo and wf.startswith(repo + "/") else None
        mine = [s for s in steps if isinstance(s, dict) and s.get("repository") == repo and s.get("workflow") == wf and s.get("job") == os.environ.get("GITHUB_JOB")]
        if mine:
            s = mine[0]
            reason = "engine not used: " + (s.get("reason") if not s.get("runner") and s.get("reason") else "no step ran the recorded test command")
    if reason is None or not reason.startswith("engine not used: "):
        print("fenvix: no summary.json for this job"); sys.exit(0)
    env = {"engineNotUsed": reason[:300], "switchOff": os.path.exists(os.path.join(d, "switch-off"))}
    if os.path.exists(os.path.join(d, "job-services")):
        env["jobServices"] = True
    print(f"fenvix: {reason}")
ids = {k: os.environ.get(v, "") for k, v in (("repositoryId", "GITHUB_REPOSITORY_ID"), ("runId", "GITHUB_RUN_ID"), ("runAttempt", "GITHUB_RUN_ATTEMPT"))}
if not all(v.isdigit() for v in ids.values()):
    print(f"fenvix: job ids missing {ids}"); sys.exit(0)
env = {**{k: int(v) for k, v in ids.items()}, **env}
name = f"{env['repositoryId']}-{env['runId']}-{env['runAttempt']}-{uuid.uuid4().hex}.json"
tmp = os.path.join(spool, "." + name + ".tmp")
with open(tmp, "w", encoding="utf-8") as f:
    json.dump(env, f)
os.chmod(tmp, 0o644)
os.rename(tmp, os.path.join(spool, name))
print(f"fenvix: {'summary' if 'summary' in env else 'engine not used'} queued for run {env['runId']} attempt {env['runAttempt']}")
PY
exit 0
