ENGINE DOES NOT START

# Hookup check (block D, area motore): does the engine start when a customer connects?

Work order: new-brain `main`, `gstack/projects/Mircoguidetti-new-brain/specs/20261203-hookup-check.md`.
Read at: fenvix-app `main` 1542d56 (this branch `claude/hookup-check` adds only this report and `docs/hookup-check/`,
`github-app/scripts/hookup-check.ts`); fenvix-engine-cli `claude/release-1` 028dfbf65a8e65f18731ec7e234d77cbc7e4e73f.

## Answer

On both connect paths (the "move" pull request and the side-by-side workflow) the customer's test command runs as a
plain step on our machine. Nothing in the generated workflow text, the runner job hooks, the job `PATH` or the job
environment calls `fenvix-run` or `detjs`. The engine only starts if the customer's own workflow already calls
`fenvix-run node` (as the engine's own demo workflows do: engine `.github/workflows/fenvix-demo-jobs.yml:83`,
`fenvix-shared-cache.yml:76`). This confirms the engine's `REPORT.md` lines 1-4.

## Evidence: every place a test command could be wrapped

| Place | Finding | Tag |
|---|---|---|
| Move PR workflow text | `setRunsOn` changes only `jobs.<id>.runs-on` and proves nothing else changed (`github-app/src/onboarding/workflow.ts:200-229`, the proof at :222-228); called at `onboard.ts:127`. Generated diffs below: only `runs-on` changes. | MEASURED (`node github-app/scripts/hookup-check.ts docs/hookup-check/fixtures/*.yml`) |
| Move PR body | Says "The tests run on a fenvix machine, inside the fenvix engine" (`onboard.ts:36`). With the diff it ships, that is not true. | MEASURED (read) |
| Side-by-side workflow text | `buildSideBySideWorkflow` (`workflow.ts:397-586`) copies the customer's steps up to the test step unchanged except `if:`/`continue-on-error` and the `with:` of allowed actions (`workflow.ts:481-531`); the test step's `run:` is kept as written. Generated files below contain no `fenvix-run`/`detjs`. | MEASURED (same command) |
| Job-started hook | `infra/github-app/lib/runner/files/fenvix-job-started:4` only touches `~/.fenvix/job-started` (idle watchdog marker). | MEASURED (read) |
| Job-completed hook | `fenvix-job-completed:5-6` looks for `$RUNNER_TEMP/fenvix/summary.json`, which only `fenvix-run` writes (engine `runner/fenvix-run:308,421,995`). Without the engine it prints "no summary.json for this job" and the App publishes the run without a summary. | MEASURED (read) |
| Hook registration | `install.sh:88-89` appends the two hooks to the runner `.env`; no other hook. | MEASURED (read) |
| Shell wrapper on `PATH` | The job `PATH` starts with `$FENVIX_HOME/bin` (engine `bootstrap.sh:180`), which holds only `fenvix-run` and `detjs` (`bootstrap.sh:106,136`). `npm`/`npx`/`node` resolve to `/usr/local/bin` (`install.sh:59`, plain symlinks to the Node tarball). No `npm`, `npx`, `vitest` or `node` shim exists anywhere. | MEASURED (`bash docs/hookup-check/runner-env-sim.sh <engine checkout>`, output `docs/hookup-check/runner-env-sim.txt`) |
| Environment read by Node | The job `.env` has no `NODE_OPTIONS`, `npm_config_*` or `VITEST*` (sim output: 0). The only `NODE_OPTIONS` in the repo are the App's Lambdas (`infra/github-app/lib/stack.ts:97,155`). `fenvix-jit-prepare:29-35` adds only cache variables; the launcher's user data (`github-app/src/runners/launcher.ts:161-178`) writes `runner.env` (systemd `EnvironmentFile`), the jitconfig and tokens, nothing that wraps a command. | MEASURED (grep + sim) |
| Units / warm-up | `fenvix-runner-jit.service:15` and `fenvix-runner.service:14` run `bootstrap.sh run` = plain `run.sh` (engine `bootstrap.sh:207-216`). The warm-up (`fenvix-warmup:13-17`) calls `runner/warmup.sh`, which does not exist at engine 028dfbf6 (`ls runner/`): every warm-up reports `unsupported`. | MEASURED (read + `ls`) |
| Image build | `runner-fleet.ts:14-32` bakes `imageBuildScript` (`runner.ts:105-107`) = the files above + `install.sh`. Nothing else. | MEASURED (read) |

What the engine needs is installed: `install.sh:82` runs `bootstrap.sh install` without `FENVIX_ENGINE_URL`, i.e. the
development mode that also builds `detjs` (engine `bootstrap.sh:26,97,108`). The tools are on the machine; no step calls them.
DECLARED (read only; the image was not built here).

## Tests run here

- `github-app` unit: `workflow`, `side-by-side-workflow`, `side-by-side-config`, `runners`: 62 pass, 0 fail. MEASURED
  (`node --test tests/unit/{workflow,side-by-side-workflow,side-by-side-config,runners}.test.ts`).
- `github-app` integration against a scratch Postgres 16 (`scripts/prepare-test-db.sh`): `onboarding-states`,
  `side-by-side`, `runners`: 40 pass, 0 fail. MEASURED. None of them asserts that the engine is called (they test
  that only `runs-on` changes, which is the gap).

## Generated output (fixtures in `docs/hookup-check/fixtures/`, full text in `docs/hookup-check/generated.txt`)

Vitest job (`vitest-ci.yml`, `npx vitest run`): job `test` chosen, language node, runner vitest.

Move diff:
```diff
--- a/.github/workflows/vitest-ci.yml
+++ b/.github/workflows/vitest-ci.yml
@@ -5,7 +5,7 @@
   pull_request:
 jobs:
   test:
-    runs-on: ubuntu-latest
+    runs-on: fenvix
     steps:
       - uses: actions/checkout@v4
       - uses: actions/setup-node@v4
```
Side-by-side test step (the rest of the file is in `generated.txt`):
```yaml
      - name: Unit tests
        run: npx vitest run
        continue-on-error: true
        if: steps.fenvix_gate.outputs.run == 'true'
```

node:test job with Postgres as a service container (`nodetest-pg-ci.yml`, `node --test test/`): move diff changes only
`runs-on` (same shape as above). Side by side: REFUSED, "jobs with service containers are not supported yet
(services:)" (`workflow.ts:411`). MEASURED. On the move path that job would also fail at "Initialize containers":
the image installs no Docker (`install.sh:34-35`, no `docker` anywhere in it; comment `workflow.ts:410`). MEASURED
(grep) for the missing Docker, DECLARED for the failure (not run).

node:test job with Postgres started by a step (`nodetest-pg-steps-ci.yml`): move diff only `runs-on`; side by side
built, test step kept as `run: node --test test/`. MEASURED. Its `sudo apt-get install postgresql` step would likely
fail on our machine: `install.sh` gives the `fenvix` user no sudo rule. DECLARED (not run).

## End to end (work order step 3): not done

A real run needs a GitHub registration token or just-in-time config for a scratch repository (admin rights on a
repository, `POST /repos/{owner}/{repo}/actions/runners/generate-jitconfig`) and a runner machine with the engine
built (Rust + detjs, several minutes). This session has neither a scratch repository with admin rights nor a token.
Missing access: a GitHub repository this session administers (or a runner registration token for one). The verdict
does not depend on it: the run log could only show the same command the generated YAML and the job PATH already show.

## The smallest change that would start the engine (not built)

The engine's entry is `fenvix-run node --project DIR --runner vitest|node-test [--key owner/repo] [-- runner args]`
(engine `runner/fenvix-run:23`), already on the job PATH.

1. **Side by side first** (our own file, lowest risk). In `buildSideBySideWorkflow`, at the test step
   (`workflow.ts:529`, the `i === testAt` branch of the kept-steps loop), when the job is Node and the test command is
   recognized as plain vitest or `node --test`, write the step's `run:` as
   `fenvix-run node --project . --runner vitest --key ${{ github.repository }} -- <his args>` (or `--runner node-test`).
   Unrecognized forms (`npm test` with pre/post scripts, several commands in one step, a `working-directory`) keep
   today's step and are reported as "engine not used" rather than guessed. Plus unit cases in
   `tests/unit/side-by-side-workflow.test.ts` for Vitest and node:test.
   Risk: detjs needs Node >= 22 (engine `bootstrap.sh:111-121`) and `detjs.js` runs with the `node` on PATH, which the
   customer's `setup-node` may set to 18/20; then the step fails (side by side never gates, so only our comparison
   suffers). Args that do not map 1:1. The comparison becomes engine vs his plain run, which is the purpose.
2. **Move path**: the same rewrite of the test step's `run:` in the move pull request, with `setRunsOn`'s proof
   (`workflow.ts:222-228`) widened to "exactly these two values changed" and the PR body showing both lines.
   Risk: higher. It edits the customer's command; reverting needs two lines, not one; the workflow no longer runs on
   GitHub-hosted runners (`fenvix-run` is only on our machines); same Node-version risk.
3. Rejected as the smallest change: a `PATH` shim for `npx`/`npm`/`node`. `actions/setup-node` prepends its own Node
   directory through `GITHUB_PATH`, which would shadow `$FENVIX_HOME/bin` in both fixtures, and `npx vitest` resolves
   `node_modules/.bin`. DECLARED (GitHub/setup-node behavior, not run here). A job-started hook runs before the steps
   and cannot rewrite them. DECLARED.

Also to fix whatever is chosen: the move PR body sentence at `onboard.ts:36`, which promises the engine today.

## Reproduce

```
node github-app/scripts/hookup-check.ts docs/hookup-check/fixtures/*.yml
bash docs/hookup-check/runner-env-sim.sh /path/to/fenvix-engine-cli   # at claude/release-1 028dfbf6
```
