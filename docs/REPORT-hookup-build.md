BLOCKED

# Block D build, the hookup: report

**Status.** The tests and the build are finished, and every test passes. What is left needs access this session does
not have: probes P1 to P5 and exam items a to d. The access is named below. Exam item (e), the reviewer's fixtures
run as wrapper tests, is done.

**Order and inputs.** Work order: new-brain `main`,
`gstack/projects/Mircoguidetti-new-brain/specs/20261203-hookup-build.md`. Plan:
`main-eng-review-block-d-hookup-20261203.md`, sections 1, 3, 4, 5 and 9. Branch: `claude/hookup-build` from `main`
1542d56. Commits: `bfad71d` (tests, red), `83881db` (build), then this report. The engine,
`fenvix-engine-cli` `claude/release-1` 028dfbf, was only read.

Labels: MEASURED (command, on what), DECLARED (source), UNKNOWN.

## Tests

| Suite | Command | Result |
|---|---|---|
| github-app typecheck | `cd github-app && npm run typecheck` | clean. MEASURED |
| github-app unit | `npm run test:unit` | 279 pass, 0 fail (237 before this block). MEASURED |
| github-app integration (scratch Postgres 16, `scripts/prepare-test-db.sh`, now including 0022 twice) | `npm run test:integration` | 190 pass, 0 fail. MEASURED |
| infra (typecheck, CDK stacks, runner scripts, wrapper) | `cd infra/github-app && FENVIX_ENGINE_CLI=<engine checkout at 028dfbf> npm test` | 173 pass, 0 fail, 0 skipped. Without `FENVIX_ENGINE_CLI`: 172 pass, 1 skipped (the real-engine case). MEASURED |
| shellcheck on `install.sh`, `fenvix-bash`, `fenvix-job-completed` | `shellcheck -s bash ...` (shellcheck-py 0.x installed here; the infra test runs it when it is on PATH) | clean. MEASURED |

The new tests come first in `bfad71d`. MEASURED red before the build: missing exports and no wrapper.

- `github-app/tests/unit/hookup.test.ts` (42 cases):
  - the recognizer table (D-2): `npx vitest run`, `npx vitest --run` and `node --test` are recognized. `npm test`,
    `npm run test`, `npm t`, bare `vitest run`, `shell: sh`, `${{ }}`, watch-mode `npx vitest`, several commands,
    shell syntax and globs are refused, each with its reason;
  - the stored record, byte for byte: block scalars keep their final newline, and the working directory and shell
    come from the step, then the job `defaults`, then the workflow `defaults`;
  - the move diff is still only `runs-on` for the Vitest and node:test fixtures;
  - the D-7 body text, exactly;
  - side by side copies `services:` and still refuses `container:`;
  - `--network host` and `sudo` are refused on both paths;
  - `FENVIX_TEST_STEPS_B64` in the user data;
  - the "engine not used" check run and comment;
  - `parseWork` with `engineNotUsed`.
- `github-app/tests/integration/hookup.test.ts` (4 cases, Postgres): onboarding stores `test_steps` with the switch
  off; every launch carries the list with the switch as it is at launch; an `engineNotUsed` + `switchOff` post turns
  the switch off and publishes a neutral check run whose title is the reason; malformed posts get 422.
- `infra/github-app/test/hookup-wrapper.test.ts` (29 cases). The wrapper is called exactly as the runner calls it,
  with a stub `fenvix-run` that carries the engine's `_AUDITED_RUNTIMES` line and a stub `node` version. Cases:
  - exact match (args mapped, exit stands side by side);
  - node 24 and 26;
  - the recorded working-directory, and another directory;
  - one byte off;
  - other repository, workflow or job;
  - node 20, 23 and 27;
  - an unrecognized recorded step;
  - not the runner's argv form (an unknown extra arg, `-c`, `-e -o`, a file outside RUNNER_TEMP), not in Actions, no
    list;
  - argv and environment compared with `/usr/bin/bash`: `BASH_ENV` read once, exported functions and `SHLVL`
    unchanged;
  - the move path: switch off; switch on with exit 0; exit 1 with failures; exit 2; exit 1 with zero failed tests;
    exit 1 with no summary;
  - P6 (below);
  - the job-completed hook (not-used, switchOff, `shell: sh` reason, no recorded step, summary wins);
  - the poster sending `engineNotUsed`.
- Existing tests changed by the plan:
  - `side-by-side-workflow.test.ts` "services: refused" now checks that `services:` is copied (D-5);
  - `runners.test.ts` now expects the launch to carry `testSteps`. acme/shop's pytest step is recorded as not run by
    the engine.

## What was built (plan section 9, tasks 2 to 5)

| Decision | Where | Note |
|---|---|---|
| D-2 recognizer | `github-app/src/onboarding/workflow.ts` `recognizeTestCommand` | Args are split on spaces and passed as written. |
| D-10 stored list | `workflow.ts` `testStepRecord`; `onboard.ts` (`testSteps` on move, already_fenvix and side-by-side results); `service.ts` stores `gh_repositories.test_steps`; `launcher.ts` `encodeTestSteps` writes `FENVIX_TEST_STEPS_B64` into `runner.env` at every launch (3 launch sites) | Side by side records **our** file and job: `.github/workflows/fenvix-side-by-side.yml` / `fenvix-side-by-side`. |
| D-8 switch | `gh_repositories.parallel_switch_on` (default false, migration `supabase/migrations/0022_hookup.sql`) | Set by hand for the exam. Turned off by a `switchOff` post. |
| D-1, D-9 wrapper | `infra/github-app/lib/runner/files/fenvix-bash` (bash, `#!/usr/bin/bash -p`) + `fenvix-step` (Python matcher); installed in `/opt/fenvix/bin`, `install.sh` links `$FENVIX_HOME/bin/bash` to it (as `fenvix`) | Fast path in pure bash. `exec /usr/bin/bash "$@"` on anything not matching. |
| D-8 gate | `fenvix-bash` + `fenvix-step judge` | Side by side: the engine's exit stands. Move path: an incomplete verdict moves `summary.json` aside, runs the step once more as written, writes the reason and `switch-off`. |
| D-5, D-12 rootless Docker | `install.sh` (Docker apt repository with the key fingerprint checked; `docker-ce`, `docker-ce-rootless-extras`, `uidmap`, `slirp4netns`, `iproute2`; system `docker.service`, `docker.socket` and `containerd.service` disabled; AppArmor profile `/etc/apparmor.d/fenvix-rootlesskit` giving `userns` to `/usr/bin/rootlesskit` only; subuid/subgid; `loginctl enable-linger fenvix`; `DOCKER_HOST=unix:///run/fenvix-docker/docker.sock` in the runner `.env`); new unit `fenvix-dockerd.service` (User=fenvix, slirp4netns, `Before=` both runner units, ready only when the socket answers); `fenvix-job.target` and both runner units want and follow it | Side by side now copies `services:` into our job. |
| D-6 sudo | `workflow.ts` `jobRefusal`, used by `onboardRepository` (state `unsupported`) and `buildSideBySideWorkflow` | Uses the plan's sentence. |
| D-7 PR body | `onboard.ts` `pullRequestBody` | The exact text. The "Next" section no longer promises skipped tests. |
| D-4, D-11 | `fenvix-job-completed` (spools `engineNotUsed`, `switchOff`); `fenvix-summary-poster`; `POST /v1/runner/summaries` accepts `engineNotUsed` in place of `summary`; `gh_run_summaries.engine_not_used` (summary nullable, one of the two required); `render.ts` check run and comment | The title is the reason line. The conclusion is neutral on green and failure on red, as for "no summary". |
| Image size | `runner.ts` `HOOKUP_FILES`, `runner-fleet.ts` second component `fenvix-runner-hookup`, run before install.sh | The single component reached 19,611 characters, over Image Builder's 16,000-character limit. MEASURED (`npm test` in infra) |

## Probes

| # | Result |
|---|---|
| P1 | **Not run: missing access.** This session administers no GitHub repository, so it cannot register a runner (`POST /repos/{owner}/{repo}/actions/runners/generate-jitconfig` needs admin). Needed: a scratch private repository in the founder's account that this session may administer (plan section 10). Indirect evidence for F2 (the runner finds `bash` on PATH): DECLARED by the plan's source reading. The decided fallback (a job hook writing the wrapper into the first `GITHUB_PATH` entry) was not built. |
| P2 | **Not run: same access.** The `shell: sh` side is covered without the runner: onboarding records the step with "the step's shell is sh" and the job-completed hook publishes it as not used. MEASURED in the unit and hook tests. Whether `shell: bash` reaches the wrapper on a real runner: UNKNOWN until P1. |
| P3 | **Not run on a runner: same access.** The wrapper side is MEASURED with stub `node` 20, 23 and 27: plain run, `engine not used: node 20 (the engine runs on node22, node24, node26)`, and likewise for 23 and 27. The matcher reads `node22, node24, node26` from the real `fenvix-run:796`. MEASURED: `audited_nodes()` run on the engine checkout at 028dfbf. "Result equals GitHub-hosted": UNKNOWN. |
| P4 | **Not run: missing access.** Needed: an EC2 machine (or a full VM) built from this branch's image, which also means AWS access to run the Image Builder pipeline. What was tried in this cloud container (Ubuntu 24.04, not a probe):<br>- install.sh's Docker steps: key fingerprint check OK, packages installed. MEASURED.<br>- `dockerd-rootless.sh` as `fenvix`, first try: failed for lack of `ip`. Found here; **`iproute2` added to install.sh**.<br>- Second try: `open: Permission denied` on the tap device, because `/dev/net/tun` is `crw------- root` in this container. MEASURED, `ls -l /dev/net/tun`. This is why the plan puts P4 on a real machine.<br>Postgres from `services:`, `localhost:5432` and the `169.254.169.254` block: UNKNOWN. |
| P5 | **Not run: same access as P4.** UNKNOWN. The database session still needs to be told that the socket is rootless (`DOCKER_HOST=unix:///run/fenvix-docker/docker.sock`, user `fenvix`) — coordinator, D-5. |
| P6 | **Done.** MEASURED in `hookup-wrapper.test.ts`, P6 block. The fixtures are copied to `infra/github-app/test/fixtures/block-d-probes/`.<br>- **fx1, node 27:** the engine is not started; `node --test` runs as written (`# tests 0`, exit 0); `engine not used: node 27 ...`.<br>- **fx1, argv-detjs `--no-such-flag`:** on a gating run the engine's exit 1 with `failed: []` (fx1's own summary.json) runs the plain command.<br>- **fx1 with the real `fenvix-run` (028dfbf) and the reviewer's `stub-detjs` (STUB_RUNTIME=node27):** the engine prints NOT PROVEN and exits 1 with no failed test; the wrapper runs the step again as written (exit 0); not-used reads "incomplete (exit 1, no failed test)".<br>- **fx2, `npm test` with `.npmrc` `node-options`, move and side by side:** runs as written with real npm; `# pass 2`, `# fail 0` (fx2/o1.txt, not o2.txt); `engine not used: npm test runs through npm ...`. |

## The exam (plan section 1)

| Item | Result |
|---|---|
| (a) scratch repository with a Vitest job and a node:test + Postgres job, both paths, on a machine from the image | Not run: needs the repository (P1) and the machine (P4). |
| (b) an unrecognized step runs as written and the summary says `engine not used: <reason>` | Not run end to end (same access). Every part is MEASURED in tests: wrapper, hook, poster, App endpoint, check run. |
| (c) a service container cannot reach `169.254.169.254` | Not run: needs the machine (P4). |
| (d) the first team's app connected | Not run: needs the machine and the first team's app reachable by the fenvix GitHub App. |
| (e) the reviewer's fixtures pass as wrapper tests | **Done.** MEASURED (P6 above). |

**Missing access, exactly:**

1. A GitHub repository this session may administer: a private scratch repository in the founder's account, attached
   to the session with push. Needed for P1, P2, P3 and exam items a and b.
2. A machine built from this branch's image (EC2 through the Image Builder pipeline, so AWS credentials for the
   fleet stack, or a full Ubuntu 24.04 VM where `install.sh` can run as root). Needed for P4, P5 and exam items a, c
   and d.
3. The first team's app reachable by the fenvix GitHub App. Needed for exam item d.

## Cases the plan does not settle, and differences from the plan

Each of these runs as the customer wrote it, or is the smallest addition the build needed.

1. **The D-10 entry has more fields.** It holds `repository`, `args`, `reason` and `wd` besides the plan's `workflow`,
   `job`, `command`, `runner`, `path` and `switch_on`:
   - `repository` makes condition 1 check `GITHUB_REPOSITORY`;
   - `args` comes from the recognizer, so the machine does not parse the command again;
   - `reason` lets an unrecognized recorded step say why;
   - `wd` is condition 5.
2. **The wrapper is a bash file plus a Python matcher.** The decision logic is in `fenvix-step` (`/usr/bin/python3
   -I`), and Python runs only after the pure-bash fast path passes. The wrapper itself runs `bash -p`, so it reads no
   `BASH_ENV` and imports no exported function; the bash it execs does both, as without the wrapper. MEASURED: argv
   and env identical, `BASH_ENV` sourced once.
3. **D-9 and "one byte off".** Every other step of the recorded job also fails condition 2, so "no step ran the
   recorded test command" is written only when nothing more specific is already in `not-used.txt`. A later reason
   overwrites it, and a `summary.json` wins over it. Condition-2 failures still write, as section 5 asks.
4. **`shell: sh` never reaches the wrapper (P2).** The job-completed hook therefore publishes the reason recorded at
   onboarding for a recorded job with no summary and no `not-used.txt`.
5. **"Unknown arg" in section 5** is read as an argv that is not the runner's form: plain run, nothing written. An
   unknown argument to vitest itself is passed through as written, as in fx1's `--no-such-flag` case.
6. **Shell syntax is not recognized.** Commands with quotes, globs (`node --test test/**/*.test.js`), operators,
   redirections or expansions, and a leading `VAR=` assignment, run as written: the plan does not say how bash
   expansion would map to the engine's args.
7. **`sudo` is checked in every step of the job** on both paths. The plan says "a job whose steps call sudo"; the
   side-by-side copy keeps only the steps up to the test step.
8. **`--network host` / `--net=host` in a service's `options` is refused on both paths.** This is plan section 6's
   answer, built here.
9. **The rootless daemon is a system unit** (`User=fenvix`, `RuntimeDirectory=fenvix-docker`), so it can be ordered
   before the runner units (D-12). Linger is enabled as D-12 lists. The `XDG_RUNTIME_DIR` is `/run/fenvix-docker`,
   not `/run/user/<uid>`.
10. **On the gating fallback, the plain re-run is a child of the wrapper, not an `exec`.** Its `SHLVL` is therefore
    one higher than without the wrapper. This only happens after the engine ran on a switched-on repository.
11. **A job can write `switch-off` itself** (the spool is writable by the job user, as before). It can only turn off
    its own repository's switch, because the credential names the repository; that is the safe direction.
12. **What the App does with an "engine not used" run:**
    - billing keeps reason `no_summary` (the reason column's constraint was not widened);
    - the dashboard does not show the reason (the dashboard is out of scope; it is stored in
      `gh_run_summaries.engine_not_used`);
    - a side-by-side job still writes no check run.
13. **Python and other unrecognized test jobs are recorded too** (for example `python -m pytest -q`), so their runs
    say `engine not used: not one of the recognized forms (...)`.
14. **Generated YAML** of the D-check fixtures, as onboarding now builds them: `docs/hookup-build/generated.txt`,
    from `node github-app/scripts/hookup-build.ts docs/hookup-check/fixtures/*.yml`. Summary:
    - `vitest-ci.yml`: the move diff is only `runs-on`. Recorded step `{"command":"npx vitest run","runner":"vitest",
      "args":["run"]}`. The side-by-side file is unchanged from the D check; its recorded step names
      `.github/workflows/fenvix-side-by-side.yml` / `fenvix-side-by-side`.
    - `nodetest-pg-ci.yml`: the move diff is only `runs-on`. Recorded step `node --test test/` → `node-test`,
      `["test/"]`. **Side by side is now built**, with `services: postgres` copied into our job.
    - `nodetest-pg-steps-ci.yml`: **refused on both paths**, "steps that use sudo are not supported yet".

## Reproduce

```
cd github-app && npm ci && npm run typecheck && npm run test:unit
TEST_DATABASE_URL=postgresql://postgres@localhost:54329/gh_test npm run test:integration   # scratch Postgres 16
cd ../infra/github-app && npm ci && FENVIX_ENGINE_CLI=/path/to/fenvix-engine-cli npm test     # at 028dfbf
node github-app/scripts/hookup-build.ts docs/hookup-check/fixtures/*.yml
```
