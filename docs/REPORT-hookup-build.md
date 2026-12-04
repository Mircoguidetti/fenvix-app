BLOCKED

# Block D build, the hookup: report

**Status.** The tests and the build are finished, and every test passes. P1, P2, P3 and exam item (b) are MEASURED on GitHub-hosted runners set up as fenvix machines. Two wrapper bugs they found are fixed, at 77e1ad9 and 7c6d0ed. The defects of code review rounds 1 and 2 are fixed (sections "Code review round 1" and "Code review round 2"). What is left waits for a machine built from the image: probes P4 and P5, and exam items a (with Postgres), c and d.
The access is named below. Exam item (e), the reviewer's fixtures run as wrapper tests, is done.

**Order and inputs.** Work order: new-brain `main`,
`gstack/projects/Mircoguidetti-new-brain/specs/20261203-hookup-build.md`. Plan:
`main-eng-review-block-d-hookup-20261203.md`, sections 1, 3, 4, 5 and 9. Branch: `claude/hookup-build` from `main`
1542d56. Commits: `bfad71d` (tests, red), `83881db` (build), `6e7ed8f` (report), `77e1ad9` and `7c6d0ed` (fixes found by P1 and P2), `f8203e3` (review round 1 tests, red), `5d006bb` (review round 1 fixes), `b4a91a4` (report), `48b8854` (review round 2 tests, red), `5074818` (review round 2 fixes), then this update. The engine,
`fenvix-engine-cli` `claude/release-1` 028dfbf, was only read.

Labels: MEASURED (command, on what), DECLARED (source), UNKNOWN.

## Tests

| Suite | Command | Result |
|---|---|---|
| github-app typecheck | `cd github-app && npm run typecheck` | clean. MEASURED |
| github-app unit | `npm run test:unit` | 279 pass, 0 fail (237 before this block). MEASURED |
| github-app integration (scratch Postgres 16, `scripts/prepare-test-db.sh`, now including 0022 twice) | `npm run test:integration` | 190 pass, 0 fail. MEASURED |
| infra (typecheck, CDK stacks, runner scripts, wrapper) | `cd infra/github-app && FENVIX_ENGINE_CLI=<engine checkout at 028dfbf> npm test` | 188 pass, 0 fail, 0 skipped after review round 2. Without `FENVIX_ENGINE_CLI`, 1 of them (the real-engine case) is skipped. MEASURED |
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

Probes P1–P3 and exam item (b) ran in the scratch repository `Mircoguidetti/fenvix-hookup-test` (public; workflows run by `workflow_dispatch` only), at its commit 985d425.

**Method.** A self-hosted runner was not possible from this session. The agent proxy refuses the Actions service hosts (`broker.`, `pipelines.` and `results-receiver.actions.githubusercontent.com`, 403 "no rule or network setting allows this host"), and the session's GitHub proxy refuses the runner and secrets endpoints (`/actions/runners`, `/actions/secrets`, 403 "not permitted through this proxy"). No runner was registered, so none had to be removed.

Instead, `probe-wrapped.yml` makes each GitHub-hosted job (Ubuntu 24.04.5, actions/runner **2.338.2**) a fenvix machine first, with `probe/machine.sh`:
- detjs built from fenvix-engine-cli 028dfbf, and `fenvix-run` installed;
- `fenvix-bash`, `fenvix-step` and `fenvix-job-completed` taken from fenvix-app `claude/hookup-build` at 7c6d0ed;
- `$FENVIX_HOME/bin/bash` linked to the wrapper, and `$FENVIX_HOME/bin` put first on the job's PATH through `GITHUB_PATH`;
- the recorded steps (from `testStepRecord` and `encodeTestSteps`) put in the job's environment.

The job-completed hook then runs as a last step. `probe-inner.yml` runs the same jobs plain on GitHub-hosted for comparison.

**What this does not cover.** Our machines put `$FENVIX_HOME/bin` first through the runner's `.env` PATH, not through `GITHUB_PATH`; that route (F3) is still UNKNOWN on a real fenvix machine. The argv forms are measured on runner 2.338.2; our image pins 2.329.0 (UNKNOWN there).

| # | Result |
|---|---|
| P1 | **MEASURED, positive** (runs 47120365649, 47121275539, 47122267649 of `probe-wrapped`). After `actions/setup-node@v4` (node 20, 22 or 23) adds its toolcache `bin` through `GITHUB_PATH` (F4: it holds no `bash`), every bash step's `shell:` line names `/home/runner/fx/bin/bash`, the wrapper. **Finding, fixed:** the runner's argv is `bash -e <file>` when the step has no `shell:`, and `bash --noprofile --norc -e -o pipefail <file>` with `shell: bash`. It is not the plan's `--noprofile --norc -eo pipefail` (D-9). The first run therefore never started the engine: every step ran plain and the hook said "no step ran the recorded test command". Commit 77e1ad9 accepts these two forms, plus the documented `-eo` spelling, with a wrapper test for each. After the fix, in the `vitest-node22` job (side-by-side record): `[fenvix] the test step runs through the fenvix engine`, then `tests 2, ... failed 0, not proven 0; exit 0`. The hook queued the summary (`exit 0, tests 2, test_runner vitest`). The plain twin shows `Tests 2 passed (2)`. |
| P2 | **MEASURED.** `shell: bash` (move-path record, switch off): `shell: /home/runner/fx/bin/bash --noprofile --norc -e -o pipefail {0}`; the step ran as written (`Tests 2 passed`); the hook queued `engine not used: parallel not switched on`. `shell: sh`: `shell: /usr/bin/sh -e {0}`, the wrapper is not called; `Tests 2 passed`; queued `engine not used: the step's shell is sh: only bash steps reach the engine (shell sh)`. **Finding, fixed in 7c6d0ed:** before the fix the job's other bash steps (`npm ci`) wrote the weak "no step ran the recorded test command", which hid the sh reason. A recorded step that runs as written now keeps its own reason; a wrapper test covers it. |
| P3 | **MEASURED.** node 20 (`npx vitest run`) and node 23 (`node --test nt/sum.test.js`): the steps ran as written, and the hook queued `engine not used: node 20 (the engine runs on node22, node24, node26)` and the same for node 23. Results equal GitHub-hosted: `Tests 2 passed (2)` and `pass 2 / fail 0` on both sides. The matcher reads the audited list from the real `fenvix-run:796`. |
| P4 | **Not run: missing access.** Needed: an EC2 machine (or a full VM) built from this branch's image, which also means AWS access to run the Image Builder pipeline. What was tried in this cloud container (Ubuntu 24.04, not a probe):<br>- install.sh's Docker steps: key fingerprint check OK, packages installed. MEASURED.<br>- `dockerd-rootless.sh` as `fenvix`, first try: failed for lack of `ip`. Found here; **`iproute2` added to install.sh**.<br>- Second try: `open: Permission denied` on the tap device, because `/dev/net/tun` is `crw------- root` in this container. MEASURED, `ls -l /dev/net/tun`. This is why the plan puts P4 on a real machine.<br>Postgres from `services:`, `localhost:5432` and the `169.254.169.254` block: UNKNOWN. |
| P5 | **Not run: same access as P4.** UNKNOWN. The database session still needs to be told that the socket is rootless (`DOCKER_HOST=unix:///run/fenvix-docker/docker.sock`, user `fenvix`) — coordinator, D-5. |
| P6 | **Done.** MEASURED in `hookup-wrapper.test.ts`, P6 block. The fixtures are copied to `infra/github-app/test/fixtures/block-d-probes/`.<br>- **fx1, node 27:** the engine is not started; `node --test` runs as written (`# tests 0`, exit 0); `engine not used: node 27 ...`.<br>- **fx1, argv-detjs `--no-such-flag`:** on a gating run the engine's exit 1 with `failed: []` (fx1's own summary.json) runs the plain command.<br>- **fx1 with the real `fenvix-run` (028dfbf) and the reviewer's `stub-detjs` (STUB_RUNTIME=node27):** the engine prints NOT PROVEN and exits 1 with no failed test; the wrapper runs the step again as written (exit 0); not-used reads "incomplete (exit 1, no failed test)".<br>- **fx2, `npm test` with `.npmrc` `node-options`, move and side by side:** runs as written with real npm; `# pass 2`, `# fail 0` (fx2/o1.txt, not o2.txt); `engine not used: npm test runs through npm ...`. |

## The exam (plan section 1)

| Item | Result |
|---|---|
| (a) scratch repository with a Vitest job and a node:test + Postgres job, both paths, on a machine from the image | Partly: Vitest and node:test (green and red) MEASURED per test against GitHub-hosted on wrapped GitHub-hosted runners, side by side and the move path with the switch off. The move path with the switch on, and the Postgres `services:` job: wait for the machine (P4). |
| (b) an unrecognized step runs as written and the summary says `engine not used: <reason>` | **MEASURED on a GitHub-hosted runner set up as a fenvix machine** (`npm-test-pretest` job: `npm test` with a `pretest` script). `pretest ran`, then `Tests 2 passed (2)`, as on the plain twin. The hook queued `engine not used: npm test runs through npm, which adds npm's own settings (.npmrc node-options, npm_* variables) the engine would drop`. From the poster on, the path to the check run is MEASURED in the App tests, not on GitHub: the scratch repository has no fenvix App installation. **Red stays red (part of item a):** in `nodetest-red-node22` (one failing test, node 22, side by side) the engine ran, re-ran the failure alone, and exited 1 with `failed: ["ntred/red.test.js::fails on purpose ..."]`. The plain twin also fails that one test (`# pass 1 # fail 1`). Both jobs are red. |
| (c) a service container cannot reach `169.254.169.254` | Not run: needs the machine (P4). |
| (d) one of the 20 market suites with Postgres (founder decision, replacing the first team's app) | Not run: waits for the machine. |
| (e) the reviewer's fixtures pass as wrapper tests | **Done.** MEASURED (P6 above). |

**Missing access, exactly** (founder decisions relayed by the coordinator: AWS is active but not to be used now; exam item d will use one of the 20 market suites with Postgres, later):

1. A machine built from this branch's image (EC2 through the Image Builder pipeline, which waits for AWS, or a full
   Ubuntu 24.04 VM where `install.sh` can run as root). Needed for P4, P5, exam item a with Postgres, item c and item
   d. It would also measure the runner `.env` PATH route (F3) and runner 2.329.0's argv forms.
2. For a self-hosted runner from a cloud session: the Actions service hosts in this environment's network allowlist,
   and `/actions/runners` and `/actions/secrets` allowed by the session's GitHub proxy. These were not requested: an
   environment change asks the founder for approval (founder rule 4). The probes above ran without them.

## Code review round 1 (new-brain `review-block-d-code-round-1.md`, on 20f1463)

Three defects were fixed exactly as asked, tests first. My tests are in `infra/github-app/test/hookup-wrapper.test.ts`, the blocks "code review round 1" and "DEF-1". The reviewer's scripts (`block-d-code-review-1-tests/`) were run against the fixed checkout in this container, as root. MEASURED.

| Defect | Fix | Check |
|---|---|---|
| DEF-1 (critical): the job user's subordinate ids reached the metadata service through rootlesskit | `fenvix-imds-block` also rejects `169.254.169.254` (and `fd00:ec2::254`) for every subuid range (`--uid-owner`) and subgid range (`--gid-owner`) of `fenvix`. The ranges are read from `/etc/subuid` and `/etc/subgid`, not hard-coded. The block runs before the rootless daemon and both runner units: they `Require` it and are ordered `After` it (a test checks this). The file moved to the block D image component, because the main one would have been 16,263 characters, over the limit; it is written before `install.sh` enables the unit. | `imds-escape.sh` with the branch's own block: case 3 (ns uid 1 = host uid 100000) now gives `curl: (7) ... exit=7`. Before the fix it gave `SECRET-USER-DATA exit=0`. Rules after the fix: `--uid-owner 100000-165535` and `--gid-owner 100000-165535`. A unit test checks one rule per range for v4 and v6. **AppArmor is not enforced in containers: run `imds-escape.sh` again on the P4 machine.** |
| DEF-2 (critical): `bash -p` skips `BASH_ENV`, so the node check and the engine see another node and environment | Fixed patch: when the recorded step matches but `BASH_ENV`, `ENV`, `SHELLOPTS` or `BASHOPTS` is set, the step runs as written, with `engine not used: <NAME> is set (the step's environment or options come from what the engine does not read)`. | `bash-env.test.sh`: plain run, `node v20.3.0, DATABASE_URL=postgres://...`, exit 0, not-used written. `bash-env-gate.test.sh`: the same, exit 0, so the job stays green. Unit tests cover each of the four variables, side by side and the gate. |
| DEF-3 (minor): unmatched calls saw `$0 = /usr/bin/bash` | Both plain exits are `exec -a "${0##*/}" /usr/bin/bash "$@"`. | `argv0.test.sh`: `bash -c`, `bash -s` and piped bash all see `bash` through the wrapper. Unit test for `-c` and `-s`. The argv/environment identity test still passes. |

The review's "later" list was not acted on, as asked.

## Code review round 2 (new-brain `review-block-d-code-round-2.md`, on b4a91a4; the last round)

Three defects were fixed, tests first. My tests are in `infra/github-app/test/hookup-wrapper.test.ts`, the block "code review round 2"; they failed on b4a91a4 (commit 48b8854). The reviewer's scripts (`block-d-code-review-2-tests/`), and round 1's again, were run against the fixed checkout (5074818). MEASURED.

| Defect | Fix | Check |
|---|---|---|
| DEF-R2-1 (critical): under `#!/usr/bin/bash -p`, an exported `SHELLOPTS`/`BASHOPTS` reached the step as the wrapper's own (with `privileged`), so errexit, pipefail and shopts were lost and a red step turned green | Every call the wrapper does not take — both plain exits, and the D-8 rerun — goes through `fx_bash`. When neither variable is exported, nothing changes: `exec -a <argv0> /usr/bin/bash "$@"`. When one is exported (`${SHELLOPTS@a}` contains `x`), the wrapper reads the caller's original values from `/proc/$$/environ`, then `fenvix-step exec-bash` `execve`s `/usr/bin/bash` with three things: the exact environment block bash `-p` passed on (`/proc/self/environ`, read before Python changes anything), the caller's `SHELLOPTS`/`BASHOPTS` put back (or removed when the caller had none), and the same argv[0]. `-p` stays, so the wrapper still reads no `BASH_ENV` and imports no function. | `shellopts-false-green.test.sh`: cases A and B give `exit=1` through the wrapper as without it; case C gives `0 match(es)` in both. My test runs the same cases on both runner forms and compares output and exit exactly, plus the variables the step sees. |
| DEF-R2-2 (minor): `$BASH` was the wrapper's path in every step | The runner's three step forms get argv[0] `/usr/bin/bash`; other calls keep `${0##*/}` (DEF-3). | `bash-var.test.sh`: the step line reads `BASH=/usr/bin/bash`. The by-name `bash -c` line still names the wrapper: the review says no wrapper first on PATH can change that (its "later" item 3). `argv0.test.sh` (round 1): `bash` in all three lines. My test checks all three forms and `bash -c`. |
| DEF-R2-3 (minor): a matched step with an exported function went to the engine | Fixed patch: any `BASH_FUNC_*` in the environment runs the step as written, with `engine not used: an exported shell function is set (<names>)`. | `exported-function.test.sh`: the function runs through the wrapper (`FUNCTION npx vitest run ...`) and not-used is written. My test does the same. |

Round 1's scripts still pass on 5074818: `argv0`, `bash-env` and `bash-env-gate`. `imds-escape.sh` was not re-run this round because `fenvix-imds-block` did not change. The review's "later" list was left alone, as asked; that includes its item 1, `ENV` being wider than needed.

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

15. **The runner's argv forms** (P1): MEASURED on GitHub-hosted runner 2.338.2, they differ from D-9. The wrapper
    now accepts `bash -e <file>`, `bash --noprofile --norc -e -o pipefail <file>` and the documented `-eo pipefail`
    spelling. Any other call is still `exec /usr/bin/bash "$@"`, and the argv/environment identity test still holds.
16. **The scratch repository is public.** Its commits are authored "Mirco Guidetti" with the GitHub noreply address,
    not the personal email: the first push with the personal email (and with copies of the wrapper files) was blocked
    as a possible leak. The probe fetches the wrapper files from fenvix-app (public) at a pinned commit instead of
    copying them.

## Reproduce

Probe logs (run 47122267649 of probe-wrapped and 47122273197 of probe-inner, fenvix-hookup-test 985d425): `docs/hookup-build/probe-logs/`.


```
cd github-app && npm ci && npm run typecheck && npm run test:unit
TEST_DATABASE_URL=postgresql://postgres@localhost:54329/gh_test npm run test:integration   # scratch Postgres 16
cd ../infra/github-app && npm ci && FENVIX_ENGINE_CLI=/path/to/fenvix-engine-cli npm test     # at 028dfbf
node github-app/scripts/hookup-build.ts docs/hookup-check/fixtures/*.yml
```

## Amendment 1 (2026-12-04)

Order: new-brain `specs/20261203-hookup-build.md` "Amendment 1"; sources `main-eng-review-runner-services-signal-20261204.md` ("Decision as patched") and `main-ceo-review-side-by-side-not-proven-20261204.md`.

### D1a: hook paths (done, 8f350d7)

- **The bug.** `install.sh` wired the hooks as `/opt/fenvix/bin/fenvix-job-completed` and `fenvix-job-started`, with no extension. The runner refuses such a path, and the refusal fails the job (actions/runner v2.329.0 `HostContext.cs:812-834`, read by the coordinator). So every job on an image machine would fail at "Set up runner". DECLARED.
- **Fix.** The files are now `fenvix-job-started.sh` and `fenvix-job-completed.sh`, installed by `HOOKUP_FILES` as `/opt/fenvix/bin/fenvix-job-started.sh` and `/opt/fenvix/bin/fenvix-job-completed.sh`. `install.sh` deletes any existing `ACTIONS_RUNNER_HOOK_JOB_*` and `FENVIX_SPOOL` lines in the runner `.env` (as `fenvix`), then writes the `.sh` ones, so a second run leaves one copy of each.
- **Test.** `infra/github-app/test/hook-paths.test.ts` checks two things:
  - every `ACTIONS_RUNNER_HOOK_*` path that `install.sh` writes ends in `.sh` and is a `HOOKUP_FILES` destination;
  - step 5 of `install.sh`, run twice on a `.env` that already has the old lines, leaves exactly the two `.sh` lines and one `FENVIX_SPOOL`.

  Red at 9add584, green at 8f350d7. The infra suite passes 190/190. MEASURED.
- **Still to see.** "Set up runner" succeeding on the P4 machine: UNKNOWN until the machine.
- **Outside this block, not changed.** `infra/customer-mode/spike/build-guest.sh:36` also wires a hook with no extension (`/usr/local/sbin/fenvix-guest-job`).

### D1, D1b, S1, D0, D2 (b469826) and D3 (amendment 1)

Tests first: `5534b5c` (red), build `b469826`. All MEASURED:
- infra: `FENVIX_ENGINE_CLI=<engine 028dfbf> npm test` 215/215;
- App unit: 285/285;
- App integration (scratch Postgres 16, migrations through 0023 twice): 191/191;
- shellcheck: clean.

| Item | Built | Tests (`hookup-wrapper.test.ts` "amendment 1"; App `hookup.test.ts`) |
|---|---|---|
| **D1, the snapshot** | `fenvix-listeners` (new, in `HOOKUP_FILES`) prints one sorted line per socket, `<kind> <inode> <address>`: TCP state `0A` from `net/tcp` (and `tcp6` when present); UDP state `07` with an all-zero remote from `net/udp` (and `udp6`); Unix flag `00010000` from `net/unix`. Exit 2 when `tcp`, `udp` or `unix` cannot be read. `FENVIX_PROC_ROOT` replaces `/proc` for fixtures. `fenvix-job-started.sh` writes `$RUNNER_TEMP/fenvix-listeners.base`; a failed read leaves no baseline. Before the engine, `fenvix-bash` takes the same snapshot (`comm -13` against the baseline) and adds `docker ps -q` (`timeout 5`) on the rootless socket (`FENVIX_DOCKER_SOCKET`, default `unix:///run/fenvix-docker/docker.sock`) and on a job-set `DOCKER_HOST` when it differs. It logs `[fenvix] services: listeners=<n> containers=<n> baseline=present\|missing`. A count ≥ 1, a failed read (an unreadable table, no baseline, `docker ps` failing or timing out) or the learned flag sets `FENVIX_JOB_SERVICES=<count>` (at least 1). Otherwise it is unset explicitly. The safe re-run never gets the variable. | The plan's step 5 cases (no new listener; a TCP listener; a Unix listener; a container, counted; no baseline; the machine's own listener). The D2 cases: a client-only connection; an unreadable `net/tcp`; no `tcp6`/`udp6` (not a failed read; a `tcp6` listener counts); a UDP server (a connected UDP socket does not count); `docker ps` hanging (5 s) or failing; an inherited `FENVIX_JOB_SERVICES` unset; the learned flag. Also: both docker hosts queried; a plain call takes no snapshot. |
| **D0, the gate** (updated 17:40, 85c80ed) | The variable goes to the engine only when the installed `fenvix-run` defines `def service_job_exempt(` (the engine fix C2, `claude/exam-machine` e84c4d5c1, `runner/fenvix-run:811`). `fenvix-step decide` reads it the way it reads `_AUDITED_RUNTIMES` and tells the wrapper (`fx_signal_ok`). Otherwise the variable is unset, even an inherited one; the log line is printed either way. There is no switch: the gate opens by itself once the image's engine pin includes C2. MEASURED against the real file: the marker is absent at 028dfbf and present at e84c4d5. (Correction, see "Engine pin 05284baae": the image's pin was f67be4a, not 028dfbf; the marker is absent there too.) | Stub without the marker: no variable, and an inherited value is unset. Stub with the marker: the variable is set. `fenvix-step judge 0` prints `stand` on both paths. `conclusionOf` gives `success` (and `runStatus` gives `passed`) on a green service-job summary. Red at the commit before 85c80ed; infra 217/217, App unit 285+1. |
| **D1b, learned declaration** | `fenvix-step judge` reads the engine's `summary.json`. When `status.undeclared_service` is true (the engine on `claude/exam-machine` e84c4d5 writes it, `node/src/session.js`), it writes `$RUNNER_TEMP/fenvix/job-services`. On the move path the not-used line is then "not proven: undeclared service; the step ran again as written; the job's services are declared from the next run", with **no `switch-off`**; every other incomplete cause still switches off. The hook posts `jobServices: true` (with the summary, or with the not-used line), and so does the poster. The App sets `gh_repositories.job_services = true` (migration `0023_job_services.sql`, default false) and leaves `parallel_switch_on` as it is. Every launch carries `job_services` in `FENVIX_TEST_STEPS_B64`, and the matcher passes it to the wrapper (`fx_job_services`). | Wrapper: undeclared service on the move path (flag written, no switch-off); another cause still switches off; hook and poster carry `jobServices`. App integration: the post sets the flag, keeps the switch on, and the next launch carries `job_services: true`. |
| **S1 (C12), the safe re-run in side by side** | `judge` runs on both paths. In side by side, an incomplete verdict (exit 2, or exit 1 with no failed test) runs the step again as written; that run's exit is the step's, and no `switch-off` is written. `summary.json` stays, and `fenvix-step safe-ran` adds `safe_run: {exit, engine_exit, cause}`, where the cause is "undeclared service", the engine's `provable_absent`, or `exit <n>`. With no summary, the not-used line says so. In the App, `parseSummary` reads `safeRun`. `conclusionOf` (render.ts) and `runStatus` take the result from it: exit 0 is success/passed, anything else is failure/failed, never green. The title says "ran as written: passed\|failed · N not proven by the engine (cause)": the count and cause are information. A malformed `safe_run` is ignored, so the engine's own fields decide and it is never green. A real engine red (exit 1 with a failed test) stands, as before. | Wrapper: side by side with exit 2, exit 1 with no failed test, and undeclared service, each with the safe run green and red; a real red stands. App unit: green and red safe runs, no safe run, malformed `safe_run`. |
| **D2** | All of the above were written first (red at 5534b5c). | — |
| **D1a** | See the D1a section above. | `hook-paths.test.ts` |

**Tests changed by the amendment** (the old premise no longer holds):
- the wrapper test "exact match (side by side) ... its exit stands" now uses a real engine red (exit 1 with a failed test), because exit 1 with no failed test now re-runs (S1);
- three tests that compare a launch's step entry exactly now include `job_services: false`.

**Differences from the decision, stated:**
1. "Every launch carries the flag" is done by adding `job_services` to each `FENVIX_TEST_STEPS_B64` entry (like `switch_on`), not as a separate variable.
2. `FENVIX_DOCKER_SOCKET` names the machine's own Docker socket. The default is our rootless one; the hosted probe points it at `/var/run/docker.sock`.
3. With no baseline, `listeners=` is 0, because there is nothing to diff against, and the signal is set.
4. The S1 cause text is the engine's own: "undeclared service", the `provable_absent` sentence, or the exit code.

**D3, the GitHub-hosted probe.** MEASURED in `fenvix-hookup-test` 1c0631e, `probe-services.yml`, run 47391053986 (Ubuntu 24.04, runner 2.338.x). The logs are in `docs/hookup-build/probe-logs-d3/`.
- **Setup.** `probe/machine-signal.sh` pins the wrapper, matcher, snapshot and hook files to fenvix-app b469826. A hosted runner runs no job hook, so the baseline is written by the job's first step, after `services:` are up. `fenvix-run` is a **stub** that prints the `FENVIX_JOB_SERVICES` it receives: this probe measures the signal, not the engine. The first run (47391053986) used b469826, before D0 was changed to the engine marker; it was re-run with the marker (below).

| Job | Log line | The engine (stub) received | Expected | Result |
|---|---|---|---|---|
| `services: postgres` (ports 5432) | `listeners=0 containers=1 baseline=present` | `FENVIX_JOB_SERVICES=1` | containers ≥ 1 | pass |
| `docker run -d redis:7` in a step | `listeners=1 containers=1 baseline=present` | `FENVIX_JOB_SERVICES=2` | containers ≥ 1 | pass |
| no service (`setup-node` with `cache: npm`, `npm ci`) | `listeners=0 containers=0 baseline=present` | unset | nothing | pass: no false signal from the npm cache |

For postgres, the listener on 5432 was already up when the hosted runner's baseline step ran, so it is in the baseline; the container counts. On our machine the job-started hook runs before "Initialize containers", so the 5432 listener would be new too. That is DECLARED (actions/runner `JobExtension.cs:271-299`, read by the reviewer), and P4 measures it.

**Still waiting for a machine (P4), as before:**
- the `.sh` hooks run, and "Set up runner" succeeds;
- the hook's order against "Initialize containers";
- `services: postgres` with `ports:` gives a new tcp or tcp6 row and `docker ps -q` of at least 1 on the rootless socket.

**Not done here:**
- D0 opens on the machine once `FENVIX_ENGINE_CLI_COMMIT` (the image's engine pin) includes C2 (e84c4d5c1 or later). Moving the pin is not this block's change.
- The engine's acceptance of a declared service job (its gate) belongs to the exam's branch, not to this block.

### Amendment 1, code review round 1: R1-1 (new-brain `review-block-d-amendment1-code-round-1.md`)

The review read 4b2010e. The fixed patch it asks for was already on the branch from the coordinator's 17:38 update, in 85c80ed (tests red at 274c463):
- `fenvix-step decide` reads the installed `$FENVIX_HOME/bin/fenvix-run` (the same file `audited_nodes` reads) and prints `fx_signal_ok=1` when it has `def service_job_exempt(`, else `0`;
- `fenvix-bash` exports `FENVIX_JOB_SERVICES` only with `fx_signal_ok=1` and a count ≥ 1, and otherwise unsets it;
- the log line is unchanged.

Done in 9ca7b9b: `FENVIX_SIGNAL_ON` removed from the last test and from the report. `grep -rn FENVIX_SIGNAL_ON` over `infra`, `github-app` and this report finds nothing; the probe repository's `machine-signal.sh` no longer sets it (7c848dd).

**The D2 tests the review lists** (`hookup-wrapper.test.ts`):
- stub with the marker plus a new listener: exported ("D0: a fenvix-run with the marker gives the variable");
- stub without the marker: not exported, and an inherited value is unset ("D0: a fenvix-run without the marker ...");
- the learned flag with the marker: exported ("D1b/D2: the learned flag at launch ...": the stub carries the marker by default);
- the existing D0 checks stay (`judge 0` → `stand`; `conclusionOf` → `success`).

Infra 217/217, with the real-engine case. MEASURED.

**End to end with the real engine** (optional in the review; done). Setup: new-brain `fixtures/block-d-amendment1-e2e`; the wrapper, matcher, snapshot and hook files at 9ca7b9b; `fenvix-run` and detjs from fenvix-engine-cli `claude/exam-machine` e84c4d5c1, built here (`cargo build -p detpy-node --release`); Node 22.23.5. Results, MEASURED:
- **"move 0 true"** (the case the review asks for): `[fenvix] services: listeners=1 containers=0 baseline=present`, then `tests 4, ... failed 0, flaky 0, not proven 0; exit 0`, and STEP EXIT 0. There is no safe run; the result stands. The engine's trace header has `service_job: 1`, so `FENVIX_JOB_SERVICES` reached it, and `undeclared_service: []`.
- "move 0 false", "side-by-side 0 false" and "side-by-side 0 true" give the same: not proven 0, exit 0, no safe run. The fixture's second argument (`FENVIX_SIGNAL_ON`) no longer has any effect; the engine's marker decides.
- This container has no Docker daemon, so `docker ps` on the rootless socket fails, which counts as a failed read and also sets the signal. The listener alone already gives 1.

**The probe again, with the marker gate** (`fenvix-hookup-test` 7c848dd, `probe-services`, run 47394163113, pinned to 9ca7b9b, the stub `fenvix-run` carrying the marker, no `FENVIX_SIGNAL_ON`):

| Job | Log line | The engine (stub) received |
|---|---|---|
| `services: postgres` | `listeners=0 containers=1 baseline=present` | `FENVIX_JOB_SERVICES=1` |
| `docker run -d redis` | `listeners=1 containers=1 baseline=present` | `FENVIX_JOB_SERVICES=2` |
| no service | `listeners=0 containers=0 baseline=present` | unset |

The logs are in `docs/hookup-build/probe-logs-d3-r1/`.

R1-2 (side by side with no `summary.json`) is left for later, as asked.


## Engine pin 05284baae

The coordinator ordered this at 21:51: the exam's clock-rule report is in (backenly 3-run exam: 0 engine-only reds of 4214; gate items 1-8 met, item 8 on the third engine-suite run at bca30e787, report 05284baae). It follows the 18:21 decision: the image's engine pin moves to e84c4d5c1 or later. No AWS action was taken: the image build and P4/P5 still wait.

**Changed (the pins the image or the wrapper use):**
- `infra/github-app/cdk.json` `engineCliCommit`: `f67be4a31f1a9cf4d4e048ab8b5ec2d58b8e0055` → `05284baae2855bc6d3810f7ecc9383ce61486dfb` (`git rev-parse` on `origin/claude/exam-machine`). It is the image's `FENVIX_ENGINE_CLI_COMMIT` (`runner.ts:101`, `install.sh:20,106-107`), and the wrapper reads its `fenvix-run`.
- `infra/github-app/lib/cache/PROVENANCE.md` and `test/cache.test.ts`. The vendored cache service and the runners' client go together by its own rule, and the test checks that `engineCliCommit` equals the commit named there. `python/detpy/cache_service.py` is byte-identical at f67be4a, e84c4d5c1 and 05284baae (sha256 `2b93cd9a…`, MEASURED), so only the commit text changed, not the file.

**Checks, MEASURED** (git show on the engine at each commit; the matcher's own functions run on the real files):

| Check | f67be4a (the old pin) | e84c4d5c1 | 05284baae (new pin) |
|---|---|---|---|
| `def service_job_exempt(` in `runner/fenvix-run` (D0 gate, `accepts_service_jobs`) | absent | present | **present: the gate opens** |
| `_AUDITED_RUNTIMES` (`audited_nodes`) | **absent** (the matcher finds no audited node) | node22, node24, node26 | node22, node24, node26: **unchanged against e84c4d5c1** |
| `python/detpy/cache_service.py` sha256 | 2b93cd9a… | 2b93cd9a… | 2b93cd9a… |
| `runner/bootstrap.sh` sha256 | 9e5994d5… | 9e5994d5… | 9e5994d5… |

Ancestry: f67be4a and e84c4d5c1 are both ancestors of 05284baae (`git merge-base --is-ancestor`). The new pin therefore carries C1 (fbc9298), C2 (e84c4d5), 096af58 and fix 1 (bca30e7).

**Finding, recorded.** At the old pin f67be4a, `runner/fenvix-run` has no `_AUDITED_RUNTIMES` line at all. An image built from it would have written `engine not used: node 22 (the engine runs on no audited node)` for every recorded step: the engine would never start. The new pin closes that. My earlier report called 028dfbf "the image's pin"; that was wrong (corrected in the D0 row). 028dfbf is the `claude/release-1` checkout the D check read and the tests' real-engine case ran on.

**Tests, MEASURED:**
- infra `npm test` (typecheck, CDK synth with the new pin, cache provenance, wrapper): 217/217;
- the wrapper suite with the real-engine case run against a worktree at 05284baae (`FENVIX_ENGINE_CLI=<that worktree>`): 71/71, 0 skipped;
- App: typecheck clean, unit 286/286.

**Other places that name an engine commit, not changed** (they are not the image's or the wrapper's pin):
- `infra/customer-mode/spike/build-guest.sh:10`: default `a20b93d7…` for the customer-mode spike's own guest build;
- `docs/REPORT-aws-deploy.md:238` and `docs/REPORT-warm-cache-install.md:179`: history (what was pinned then);
- `infra/github-app/scripts/build-image.sh:3`: says to rebuild the image after `engineCliCommit` changes. That is the AWS step that waits.
- This report's earlier sections name 028dfbf and e84c4d5c1 as the commits that were read or tested at the time.
