/*
 * Block D, the hookup: the `bash` wrapper on the runner's PATH (D-1, D-8, D-9), the job-completed hook and the poster
 * carrying "engine not used" (D-4, D-11), and the reviewer's fixtures as wrapper tests (P6, new-brain
 * gstack/projects/Mircoguidetti-new-brain/block-d-probes/fx1, fx2, copied to test/fixtures/block-d-probes/).
 *
 * The runner calls `bash --noprofile --norc -eo pipefail <RUNNER_TEMP>/<id>.sh` for every `run:` step whose shell is
 * bash (actions/runner ScriptHandler). The wrapper is first on PATH; these tests call it exactly that way. fenvix-run
 * is a stub with the engine's `_AUDITED_RUNTIMES` line; `node` is a stub that reports a chosen version and otherwise
 * runs the real node. With FENVIX_ENGINE_CLI=<fenvix-engine-cli checkout> the fx1 cases also run the real fenvix-run.
 * Every test states its card: protects=...; fails_when=...; no_claim=...
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const FILES = fileURLToPath(new URL("../lib/runner/files/", import.meta.url));
const WRAPPER = join(FILES, "fenvix-bash");
const FX = fileURLToPath(new URL("./fixtures/block-d-probes/", import.meta.url));
// MEASURED on GitHub-hosted runners (fenvix-hookup-test probe-wrapped): no `shell:` gives `bash -e <file>`, `shell: bash`
// gives `bash --noprofile --norc -e -o pipefail <file>`; `-eo pipefail` is the documented spelling.
const RUNNER_FORM = ["-e"];
const FORMS = [["-e"], ["--noprofile", "--norc", "-e", "-o", "pipefail"], ["--noprofile", "--norc", "-eo", "pipefail"]];
const AUDITED = `_AUDITED_RUNTIMES = ("cpython3.12", "cpython3.13", "cpython3.14", "node22", "node24", "node26")  # AUDITED_RUNTIMES`;

interface Step { repository?: string; workflow?: string; job?: string; command: string; runner: string | null; args: string[] | null; reason?: string | null; wd?: string; path: "move" | "side-by-side"; switch_on?: boolean }

const b64 = (steps: Step[]) => Buffer.from(JSON.stringify(steps.map((s) => ({
  repository: "acme/shop", workflow: ".github/workflows/ci.yml", job: "test", reason: null, wd: "", switch_on: false, ...s,
})))).toString("base64");

/** A machine: FENVIX_HOME with a stub fenvix-run, a PATH with a stub node (and npx), RUNNER_TEMP, a workspace. */
function machine(o: { node?: number; engineExit?: number; engineSummary?: string | null; realEngine?: string } = {}) {
  const root = mkdtempSync(join(tmpdir(), "fenvix-hookup-"));
  const home = join(root, "fenvix"); mkdirSync(join(home, "bin"), { recursive: true });
  const temp = join(root, "_temp"); mkdirSync(temp);
  const ws = join(root, "_work", "shop", "shop"); mkdirSync(ws, { recursive: true });
  const tools = join(root, "tools"); mkdirSync(tools);
  const log = join(root, "engine.log");
  if (o.realEngine) {
    writeFileSync(join(home, "bin", "fenvix-run"), readFileSync(o.realEngine));
  } else {
    writeFileSync(join(home, "bin", "fenvix-run"), `#!/usr/bin/env bash
: <<'AUDITED'
${AUDITED}
AUDITED
{ printf 'cwd=%s\\n' "$PWD"; printf 'arg=%s\\n' "$@"; } >"${log}"
mkdir -p "$RUNNER_TEMP/fenvix"
${o.engineSummary ? `cp ${JSON.stringify(o.engineSummary)} "$RUNNER_TEMP/fenvix/summary.json"` : ""}
echo "STUB ENGINE ran"
exit ${o.engineExit ?? 0}
`);
  }
  chmodSync(join(home, "bin", "fenvix-run"), 0o755);
  // node: reports the chosen major for --version, else the real node (so a plain run runs for real)
  writeFileSync(join(tools, "node"), `#!/usr/bin/env bash
if [ "$1" = --version ]; then echo "v${o.node ?? 22}.3.0"; exit 0; fi
exec ${JSON.stringify(process.execPath)} "$@"
`);
  writeFileSync(join(tools, "npx"), `#!/usr/bin/env bash\necho "PLAIN npx $*"\nexit \${STUB_NPX_EXIT:-0}\n`);
  chmodSync(join(tools, "node"), 0o755); chmodSync(join(tools, "npx"), 0o755);
  return { root, home, temp, ws, tools, log, notUsed: join(temp, "fenvix", "not-used.txt"), switchOff: join(temp, "fenvix", "switch-off") };
}

type M = ReturnType<typeof machine>;

/** One `run:` step as the runner starts it: the script file under RUNNER_TEMP, the job's environment, its cwd. */
function step(m: M, script: string, steps: Step[] | null, o: { env?: Record<string, string>; argv?: string[]; cwd?: string; actions?: boolean } = {}) {
  const file = join(m.temp, "c0ffee.sh");
  writeFileSync(file, script);
  const env: Record<string, string> = {
    PATH: `${m.tools}:${dirname(process.execPath)}:/usr/local/bin:/usr/bin:/bin`, HOME: m.root, FENVIX_HOME: m.home,
    RUNNER_TEMP: m.temp, GITHUB_WORKSPACE: m.ws, GITHUB_REPOSITORY: "acme/shop",
    GITHUB_WORKFLOW_REF: "acme/shop/.github/workflows/ci.yml@refs/heads/main", GITHUB_JOB: "test",
    ...(o.actions === false ? {} : { GITHUB_ACTIONS: "true" }),
    ...(steps ? { FENVIX_TEST_STEPS_B64: b64(steps) } : {}),
    ...o.env,
  };
  const r = spawnSync(WRAPPER, o.argv ?? [...RUNNER_FORM, file], { cwd: o.cwd ?? m.ws, env, encoding: "utf8", timeout: 60_000 });
  return { status: r.status, out: r.stdout + r.stderr, file, env };
}

const engineRan = (m: M) => existsSync(m.log);
const engineArgs = (m: M) => readFileSync(m.log, "utf8").trim().split("\n");
const notUsed = (m: M) => (existsSync(m.notUsed) ? readFileSync(m.notUsed, "utf8") : null);

const VITEST: Step = { command: "npx vitest run", runner: "vitest", args: ["run"], path: "side-by-side" };

describe("the bash wrapper (D-1, D-9): when it starts the engine", () => {
  it("exact match (side by side, node 22): fenvix-run node with the mapped args, its exit stands", () => {
    // protects=D-1 all conditions met, D-2 mapping, D-8 side by side never gates; fails_when=the engine is not
    // started, the args are rewritten, or a red engine exit is replaced; no_claim=that the engine's verdict is right.
    // A real engine red (exit 1 with a failed test): since amendment 1 S1 an exit 1 with no failed test re-runs.
    const red = join(mkdtempSync(join(tmpdir(), "fenvix-red-")), "s.json"); writeFileSync(red, JSON.stringify({ exit: 1, failed: ["a > b"] }));
    const m = machine({ engineExit: 1, engineSummary: red });
    const r = step(m, "npx vitest run", [VITEST]);
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /STUB ENGINE ran/);
    assert.deepEqual(engineArgs(m), [`cwd=${m.ws}`, "arg=node", "arg=--project", `arg=${m.ws}`, "arg=--runner", "arg=vitest", "arg=--key", "arg=acme/shop", "arg=--", "arg=run"]);
    assert.equal(notUsed(m), null);
  });
  it("node:test with args, node 24 and 26: started", () => {
    for (const node of [24, 26]) {
      const m = machine({ node });
      const r = step(m, "node --test test/", [{ command: "node --test test/", runner: "node-test", args: ["test/"], path: "side-by-side" }]);
      assert.equal(r.status, 0, r.out);
      assert.deepEqual(engineArgs(m).slice(1), ["arg=node", "arg=--project", `arg=${m.ws}`, "arg=--runner", "arg=node-test", "arg=--key", "arg=acme/shop", "arg=--", "arg=test/"]);
    }
  });
  it("the recorded working-directory: started in it; another directory: plain, written", () => {
    const m = machine();
    mkdirSync(join(m.ws, "web"));
    const s: Step = { ...VITEST, wd: "web" };
    assert.equal(step(m, "npx vitest run", [s], { cwd: join(m.ws, "web") }).status, 0);
    assert.ok(engineRan(m));
    const m2 = machine();
    mkdirSync(join(m2.ws, "web"));
    const r = step(m2, "npx vitest run", [s]);
    assert.equal(engineRan(m2), false);
    assert.match(r.out, /PLAIN npx vitest run/);
    assert.match(notUsed(m2)!, /^engine not used: the step runs in .*, not in the recorded working directory web\n$/);
  });
});

describe("the bash wrapper: the runner's three argv forms all reach the matcher", () => {
  for (const form of FORMS) {
    it(`bash ${form.join(" ")} <file>: the engine starts`, () => {
      const m = machine();
      const r = step(m, "npx vitest run", [VITEST], { argv: [...form, join(m.temp, "c0ffee.sh")] });
      assert.equal(r.status, 0, r.out);
      assert.ok(engineRan(m));
    });
  }
});

describe("the bash wrapper: anything else runs exactly as written", () => {
  it("one byte off: plain /usr/bin/bash, written as not used (the command changed)", () => {
    // protects=D-1 condition 2, failure mode "the customer edits the test command later"; fails_when=a near match
    // runs the engine; no_claim=-.
    const m = machine();
    const r = step(m, "npx vitest run ", [VITEST]);
    assert.equal(r.status, 0);
    assert.match(r.out, /PLAIN npx vitest run/);
    assert.equal(engineRan(m), false);
    assert.equal(notUsed(m), "engine not used: no step ran the recorded test command\n");
  });
  for (const [what, env] of [
    ["other repository", { GITHUB_REPOSITORY: "acme/other" }],
    ["other workflow", { GITHUB_WORKFLOW_REF: "acme/shop/.github/workflows/release.yml@refs/heads/main" }],
    ["other job", { GITHUB_JOB: "lint" }],
  ] as const) {
    it(`${what}: plain, nothing written (D-9)`, () => {
      // protects=F9: keyed on what the step sees; fails_when=another job's step runs the engine or writes not-used;
      // no_claim=-.
      const m = machine();
      const r = step(m, "npx vitest run", [VITEST], { env: { ...env } });
      assert.equal(r.status, 0);
      assert.match(r.out, /PLAIN npx vitest run/);
      assert.equal(engineRan(m), false);
      assert.equal(notUsed(m), null);
    });
  }
  for (const node of [20, 23, 27]) {
    it(`node ${node}: plain, written "engine not used: node ${node}" (fixed patch B1, P3)`, () => {
      const m = machine({ node });
      const r = step(m, "npx vitest run", [VITEST]);
      assert.equal(r.status, 0);
      assert.equal(engineRan(m), false);
      assert.equal(notUsed(m), `engine not used: node ${node} (the engine runs on node22, node24, node26)\n`);
    });
  }
  it("another step of a job whose recorded step never reaches the wrapper (shell sh): its recorded reason, not \"no step ran\"", () => {
    // protects=the reason P2 measured being hidden (probe-wrapped run 47121275539, vitest-shell-sh: npm ci wrote "no
    // step ran the recorded test command"); fails_when=the weak line wins over the recorded reason; no_claim=-.
    const m = machine();
    step(m, "npm ci", [{ command: "npx vitest run", runner: null, args: null, reason: "the step's shell is sh: only bash steps reach the engine (shell sh)", path: "side-by-side" }]);
    assert.equal(notUsed(m), "engine not used: the step's shell is sh: only bash steps reach the engine (shell sh)\n");
  });
  it("an unrecognized recorded step (npm test): plain, written with its reason", () => {
    const m = machine();
    writeFileSync(join(m.tools, "npm"), "#!/usr/bin/env bash\necho \"PLAIN npm $*\"\n"); chmodSync(join(m.tools, "npm"), 0o755);
    const r = step(m, "npm test", [{ command: "npm test", runner: null, args: null, reason: "npm test runs through npm, which adds npm's own settings", path: "move" }]);
    assert.equal(r.status, 0); assert.match(r.out, /PLAIN npm test/);
    assert.equal(notUsed(m), "engine not used: npm test runs through npm, which adds npm's own settings\n");
  });
  it("not the runner's argv form (unknown arg, -c, a file outside RUNNER_TEMP), not in Actions, no list: plain, nothing written", () => {
    // protects=D-9: only the runner's own call is looked at; fails_when=another bash call reaches the matcher;
    // no_claim=-.
    const cases: { argv?: (m: M) => string[]; actions?: boolean; list?: boolean }[] = [
      { argv: (m) => [...RUNNER_FORM, join(m.temp, "c0ffee.sh"), "--posix"] },
      { argv: () => ["-c", "npx vitest run"] },
      { argv: (m) => ["--noprofile", "--norc", "-e", join(m.temp, "c0ffee.sh")] },
      { argv: (m) => ["-e", "-o", "pipefail", join(m.temp, "c0ffee.sh")] },
      { argv: (m) => { const f = join(m.root, "elsewhere.sh"); writeFileSync(f, "npx vitest run"); return [...RUNNER_FORM, f]; } },
      { actions: false },
      { list: false },
    ];
    for (const [i, c] of cases.entries()) {
      const m = machine();
      const r = step(m, "npx vitest run", c.list === false ? null : [VITEST], { ...(c.argv ? { argv: c.argv(m) } : {}), actions: c.actions !== false });
      assert.equal(engineRan(m), false, `case ${i}`);
      assert.equal(notUsed(m), null, `case ${i}`);
      assert.equal(r.status, 0, `case ${i}: ${r.out}`);
      assert.match(r.out, /PLAIN npx vitest run/, `case ${i}`);
    }
  });
  it("the wrapper never changes a step it does not recognize: argv and environment compared with /usr/bin/bash", () => {
    // protects=D-9 "exec /usr/bin/bash with the same arguments, unchanged" (BASH_ENV read once, exported functions,
    // SHLVL); fails_when=the wrapper adds, drops or changes a variable or an argument; no_claim=-.
    const m = machine();
    const dump = join(m.root, "dump");
    const benv = join(m.root, "benv"); writeFileSync(benv, `echo sourced >>${JSON.stringify(join(m.root, "benv.count"))}\n`);
    const script = `tr '\\0' '\\n' </proc/$$/cmdline | tail -n +2 >"$OUT.argv"\nenv -0 | sort -z | tr '\\0' '\\n' | grep -v '^_=' >"$OUT.env"\nmyfn\n`;
    const extra = { BASH_ENV: benv, "BASH_FUNC_myfn%%": "() {  echo fn-ran\n}", SHLVL: "3" };
    const a = step(m, script, [VITEST], { env: { ...extra, OUT: `${dump}-w` } });
    writeFileSync(join(m.temp, "c0ffee.sh"), script);
    const b = spawnSync("/usr/bin/bash", [...RUNNER_FORM, join(m.temp, "c0ffee.sh")], { cwd: m.ws, env: { ...a.env, OUT: `${dump}-d` }, encoding: "utf8" });
    assert.equal(a.status, 0, a.out); assert.equal(b.status, 0, b.stderr);
    assert.match(a.out, /fn-ran/);
    assert.equal(readFileSync(`${dump}-w.argv`, "utf8"), readFileSync(`${dump}-d.argv`, "utf8"));
    assert.equal(readFileSync(`${dump}-w.env`, "utf8").replace(`${dump}-w`, "X"), readFileSync(`${dump}-d.env`, "utf8").replace(`${dump}-d`, "X"));
    assert.equal(readFileSync(join(m.root, "benv.count"), "utf8"), "sourced\nsourced\n", "BASH_ENV read once per run");
    assert.equal(notUsed(m), "engine not used: no step ran the recorded test command\n");
  });
});

describe("the move path (D-8): who gates the customer's job", () => {
  const MOVE: Step = { ...VITEST, path: "move" };
  it("switch off: plain, written `engine not used: parallel not switched on`", () => {
    const m = machine();
    const r = step(m, "npx vitest run", [MOVE]);
    assert.equal(r.status, 0); assert.match(r.out, /PLAIN npx vitest run/);
    assert.equal(engineRan(m), false);
    assert.equal(notUsed(m), "engine not used: parallel not switched on\n");
  });
  it("switch on, engine green: the engine's exit is the job's", () => {
    const m = machine({ engineExit: 0 });
    const r = step(m, "npx vitest run", [{ ...MOVE, switch_on: true }]);
    assert.equal(r.status, 0); assert.ok(engineRan(m)); assert.doesNotMatch(r.out, /PLAIN/);
    assert.equal(notUsed(m), null);
  });
  it("switch on, exit 1 with failed tests: red stands, no second run", () => {
    const red = join(mkdtempSync(join(tmpdir(), "fenvix-red-")), "red.json");
    writeFileSync(red, JSON.stringify({ exit: 1, failed: ["a.test.ts > x"], tests: 3 }));
    const m2 = machine({ engineExit: 1, engineSummary: red });
    const r = step(m2, "npx vitest run", [{ ...MOVE, switch_on: true }]);
    assert.equal(r.status, 1); assert.doesNotMatch(r.out, /PLAIN/);
    assert.ok(existsSync(join(m2.temp, "fenvix", "summary.json")));
    assert.equal(notUsed(m2), null);
  });
  for (const [what, exit, summary] of [
    ["exit 2", 2, null],
    ["exit 1 with zero failed tests (fx1's summary: NOT PROVEN)", 1, join(FX, "fx1", "out", "summary.json")],
    ["exit 1 and no summary.json", 1, null],
  ] as const) {
    it(`switch on, ${what}: the plain command runs once, its exit is the job's, switch off written`, () => {
      // protects=D-8 incomplete verdict, fixed patch B3; fails_when=the engine's incomplete exit gates the job, or the
      // plain run is skipped, or the summary still claims the engine; no_claim=that a second run is free (named cost).
      for (const plainExit of [0, 1]) {
        const m = machine({ engineExit: exit, engineSummary: summary });
        const r = step(m, "npx vitest run", [{ ...MOVE, switch_on: true }], { env: { STUB_NPX_EXIT: String(plainExit) } });
        assert.ok(engineRan(m));
        assert.match(r.out, /STUB ENGINE ran[\s\S]*PLAIN npx vitest run/);
        assert.equal(r.status, plainExit);
        assert.equal(existsSync(join(m.temp, "fenvix", "summary.json")), false, "the engine's summary is moved aside");
        assert.equal(notUsed(m), `engine not used: the engine's verdict was incomplete (exit ${exit}${exit === 1 ? ", no failed test" : ""}); the step ran again as written; parallel switched off\n`);
        assert.ok(existsSync(m.switchOff));
      }
    });
  }
});

describe("P6: the reviewer's fixtures as wrapper tests (each runs as the customer wrote it)", () => {
  it("fx1: node:test on an unaudited node (node 27): the engine is not started, the step runs as written", () => {
    // protects=fixed patch B1 (the engine exits 1 NOT PROVEN on node27, fx1/log.txt); fails_when=the wrapper starts
    // the engine on a runtime outside _AUDITED_RUNTIMES; no_claim=-.
    const m = machine({ node: 27 });
    cpSync(join(FX, "fx1", "proj"), m.ws, { recursive: true });
    const r = step(m, "node --test", [{ command: "node --test", runner: "node-test", args: [], path: "side-by-side" }]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /# tests 0/);
    assert.equal(engineRan(m), false);
    assert.match(notUsed(m)!, /^engine not used: node 27 /);
  });
  it("fx1 (argv-detjs, --no-such-flag): on a gating run the engine's exit 1 with 0 tests runs the plain command", () => {
    const m = machine({ engineExit: 1, engineSummary: join(FX, "fx1", "out", "summary.json") });
    const r = step(m, "npx vitest run --no-such-flag", [{ command: "npx vitest run --no-such-flag", runner: "vitest", args: ["run", "--no-such-flag"], path: "move", switch_on: true }]);
    assert.deepEqual(engineArgs(m).slice(-3), ["arg=--", "arg=run", "arg=--no-such-flag"]);
    assert.match(r.out, /PLAIN npx vitest run --no-such-flag/);
    assert.equal(r.status, 0);
  });
  for (const path of ["move", "side-by-side"] as const) {
    it(`fx2: npm test with .npmrc node-options (${path}): runs as written, both tests pass (fx2/o1.txt, not o2.txt)`, () => {
      // protects=fixed patch B2: npm's settings reach the tests; fails_when=npm test is recognized and the engine drops
      // node-options (fx2/o2.txt: 1 fail); no_claim=-.
      const m = machine();
      cpSync(join(FX, "fx2"), m.ws, { recursive: true });
      const r = step(m, "npm test", [{ command: "npm test", runner: null, args: null, reason: "npm test runs through npm, which adds npm's own settings (.npmrc node-options, npm_* variables) the engine would drop", path }],
        { env: { PATH: `${m.tools}:${dirname(process.execPath)}:/usr/bin:/bin` } });
      assert.equal(r.status, 0, r.out);
      assert.match(r.out, /# pass 2/); assert.match(r.out, /# fail 0/);
      assert.equal(engineRan(m), false);
      assert.match(notUsed(m)!, /^engine not used: npm test/);
    });
  }
  const engine = process.env.FENVIX_ENGINE_CLI;
  it("fx1 with the real fenvix-run and the reviewer's stub detjs (FENVIX_ENGINE_CLI set)", { skip: !engine && "FENVIX_ENGINE_CLI not set" }, () => {
    // node 27 never reaches it (above); node 22 with stub-detjs reporting node27 is the engine's own refusal: on a
    // gating run that NOT PROVEN exit 1 with 0 failed runs the plain command.
    const m = machine({ node: 22, realEngine: join(engine!, "runner", "fenvix-run") });
    cpSync(join(FX, "fx1", "proj"), m.ws, { recursive: true });
    const r = step(m, "node --test", [{ command: "node --test", runner: "node-test", args: [], path: "move", switch_on: true }],
      { env: { FENVIX_DETJS: join(FX, "fx1", "bin", "stub-detjs"), STUB_RUNTIME: "node27", FENVIX_CACHE_ROOT: join(m.root, "cache") } });
    assert.match(r.out, /NOT PROVEN/);
    assert.match(r.out, /# tests 0/);
    assert.equal(r.status, 0, r.out);
    assert.match(notUsed(m)!, /incomplete \(exit 1, no failed test\)/);
  });
});

describe("job-completed hook and poster: `engine not used` reaches the App (D-4, D-11)", () => {
  function hook(m: M, spool: string, env: Record<string, string> = {}) {
    return spawnSync("bash", [join(FILES, "fenvix-job-completed.sh")], {
      env: { PATH: process.env.PATH!, FENVIX_SPOOL: spool, RUNNER_TEMP: m.temp, GITHUB_REPOSITORY_ID: "11", GITHUB_RUN_ID: "22", GITHUB_RUN_ATTEMPT: "1",
        GITHUB_REPOSITORY: "acme/shop", GITHUB_WORKFLOW_REF: "acme/shop/.github/workflows/ci.yml@refs/heads/main", GITHUB_JOB: "test", ...env },
      encoding: "utf8",
    });
  }
  const spooled = (spool: string) => {
    return readdirSync(spool).filter((f) => !f.startsWith(".")).map((f) => JSON.parse(readFileSync(join(spool, f), "utf8")));
  };
  it("no summary.json, not-used.txt: the reason (last line) and switchOff are queued", () => {
    const m = machine(); const spool = join(m.root, "spool"); mkdirSync(spool);
    mkdirSync(join(m.temp, "fenvix"), { recursive: true });
    writeFileSync(m.notUsed, "engine not used: the engine's verdict was incomplete (exit 2); the step ran again as written; parallel switched off\n");
    writeFileSync(m.switchOff, "");
    const r = hook(m, spool);
    assert.match(r.stdout, /engine not used/);
    assert.deepEqual(spooled(spool), [{ repositoryId: 11, runId: 22, runAttempt: 1, engineNotUsed: "engine not used: the engine's verdict was incomplete (exit 2); the step ran again as written; parallel switched off", switchOff: true }]);
  });
  it("no summary, no not-used.txt, the job's recorded step never reached the wrapper (shell: sh): its reason", () => {
    const m = machine(); const spool = join(m.root, "spool"); mkdirSync(spool);
    hook(m, spool, { FENVIX_TEST_STEPS_B64: b64([{ command: "npx vitest run", runner: null, args: null, reason: "the step's shell is sh, not bash", path: "move" }]) });
    assert.deepEqual(spooled(spool), [{ repositoryId: 11, runId: 22, runAttempt: 1, engineNotUsed: "engine not used: the step's shell is sh, not bash", switchOff: false }]);
    const m2 = machine(); const spool2 = join(m2.root, "spool"); mkdirSync(spool2);
    hook(m2, spool2, { FENVIX_TEST_STEPS_B64: b64([VITEST]) });
    assert.deepEqual(spooled(spool2), [{ repositoryId: 11, runId: 22, runAttempt: 1, engineNotUsed: "engine not used: no step ran the recorded test command", switchOff: false }]);
  });
  it("a job with no recorded step and no summary: nothing queued (as before)", () => {
    const m = machine(); const spool = join(m.root, "spool"); mkdirSync(spool);
    const r = hook(m, spool, { FENVIX_TEST_STEPS_B64: b64([VITEST]), GITHUB_JOB: "lint" });
    assert.match(r.stdout, /no summary\.json/);
    assert.deepEqual(spooled(spool), []);
  });
  it("summary.json wins over not-used.txt", () => {
    const m = machine(); const spool = join(m.root, "spool"); mkdirSync(spool);
    mkdirSync(join(m.temp, "fenvix"), { recursive: true });
    writeFileSync(join(m.temp, "fenvix", "summary.json"), JSON.stringify({ exit: 0, tests: 1 }));
    writeFileSync(m.notUsed, "engine not used: no step ran the recorded test command\n");
    hook(m, spool);
    const [s] = spooled(spool);
    assert.deepEqual(s.summary, { exit: 0, tests: 1 });
    assert.equal(s.engineNotUsed, undefined);
  });
  it("the poster sends engineNotUsed (and switchOff) in place of a summary", async () => {
    const { createServer } = await import("node:http");
    const got: Record<string, unknown>[] = [];
    const srv = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { got.push(JSON.parse(b)); res.writeHead(202).end("{}"); }); });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}/v1/runner/summaries`;
    const m = machine(); const spool = join(m.root, "spool"); mkdirSync(spool);
    writeFileSync(join(spool, "11-22-1-x.json"), JSON.stringify({ repositoryId: 11, runId: 22, runAttempt: 1, engineNotUsed: "engine not used: node 20 (the engine runs on node22, node24, node26)", switchOff: false }));
    const token = join(m.root, "token"); writeFileSync(token, "fxr1.a.b");
    const { execFile } = await import("node:child_process");
    await new Promise<void>((resolve, reject) => execFile("python3", ["-I", join(FILES, "fenvix-summary-poster")], {
      env: { PATH: process.env.PATH!, FENVIX_SUMMARIES_URL: url, FENVIX_RUNNER_NAME: "fenvix-j1", FENVIX_TOKEN_FILE: token, FENVIX_SPOOL: spool, FENVIX_POSTER_ONCE: "1" },
    }, (e) => (e ? reject(e) : resolve())));
    await new Promise((r) => srv.close(r));
    assert.deepEqual(got, [{ repositoryId: 11, runId: 22, runAttempt: 1, runnerName: "fenvix-j1", engineNotUsed: "engine not used: node 20 (the engine runs on node22, node24, node26)", switchOff: false }]);
  });
});

describe("code review round 1 (new-brain review-block-d-code-round-1.md)", () => {
  // DEF-2: /usr/bin/bash sources $BASH_ENV before the step; the wrapper (bash -p) and the engine do not. The fixed
  // patch: such a step runs as written, and says so.
  for (const [name, v] of [["BASH_ENV", "/etc/some-env.sh"], ["ENV", "/etc/some-env.sh"], ["BASHOPTS", "extglob"], ["SHELLOPTS", "braceexpand:hashall:interactive-comments"]] as const) {
    it(`DEF-2: ${name} set in the step's environment: plain, written as not used (side by side and the gate)`, () => {
      // protects=D-1 condition 4 and the step's environment (DEF-2); fails_when=the engine starts with another node or
      // environment than the step would have; no_claim=-.
      for (const s of [VITEST, { ...VITEST, path: "move" as const, switch_on: true }]) {
        const m = machine();
        const benv = join(m.root, "some-env.sh"); writeFileSync(benv, "");
        const r = step(m, "npx vitest run", [s], { env: { [name]: name.endsWith("ENV") ? benv : v } });
        assert.equal(engineRan(m), false, `${name} ${s.path}`);
        assert.match(r.out, /PLAIN npx vitest run/);
        assert.equal(r.status, 0, r.out);
        assert.match(notUsed(m)!, new RegExp(`^engine not used: ${name} is set \\(`));
      }
    });
  }
  it("DEF-3: an unmatched call by name keeps $0 (bash -c, bash -s)", () => {
    // protects=D-9 "the same arguments"; fails_when=$0 becomes /usr/bin/bash; no_claim=-.
    const m = machine();
    const bin = join(m.root, "bin"); mkdirSync(bin);
    symlinkSync(WRAPPER, join(bin, "bash"));
    const env = { PATH: `${bin}:/usr/bin:/bin`, GITHUB_ACTIONS: "true", RUNNER_TEMP: m.temp, FENVIX_TEST_STEPS_B64: b64([VITEST]) };
    const c = spawnSync("/usr/bin/env", ["bash", "-c", 'echo "$0"'], { env, encoding: "utf8" });
    assert.equal(c.stdout, "bash\n");
    const s = spawnSync("/usr/bin/env", ["bash", "-s"], { env, input: 'echo "$0"\n', encoding: "utf8" });
    assert.equal(s.stdout, "bash\n");
  });
});

describe("DEF-1: fenvix-imds-block also blocks the job user's subordinate ids", () => {
  it("one rule per subordinate uid and gid range of fenvix (read from the files), v4 and v6, besides the users", () => {
    // protects=the machine's credentials (F6) from a job that runs as a subordinate uid through rootlesskit (DEF-1);
    // fails_when=the range is not blocked, or is hard-coded; no_claim=that iptables matches it (imds-escape-fixed.sh,
    // MEASURED in a container; P4 runs it again on the machine).
    const root = mkdtempSync(join(tmpdir(), "fenvix-imds-"));
    const bin = join(root, "bin"); mkdirSync(bin);
    const log = join(root, "calls");
    for (const t of ["iptables", "ip6tables"]) writeFileSync(join(bin, t), `#!/bin/sh\necho "${t} $*" >>${JSON.stringify(log)}\n[ "$1" = -C ] && exit 1\nexit 0\n`);
    writeFileSync(join(bin, "id"), "#!/bin/sh\nexit 0\n");
    for (const f of ["iptables", "ip6tables", "id"]) chmodSync(join(bin, f), 0o755);
    writeFileSync(join(root, "subuid"), "other:200000:65536\nfenvix:100000:65536\nfenvix:300000:10\n");
    writeFileSync(join(root, "subgid"), "fenvix:400000:65536\n");
    const r = spawnSync("bash", [join(FILES, "fenvix-imds-block")], { env: { PATH: `${bin}:/usr/bin:/bin`, FENVIX_SUBUID: join(root, "subuid"), FENVIX_SUBGID: join(root, "subgid") }, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const inserts = readFileSync(log, "utf8").trim().split("\n").filter((l) => / -I /.test(l));
    assert.deepEqual(inserts, [
      "iptables -I OUTPUT -d 169.254.169.254 -m owner --uid-owner fenvix -j REJECT",
      "ip6tables -I OUTPUT -d fd00:ec2::254 -m owner --uid-owner fenvix -j REJECT",
      "iptables -I OUTPUT -d 169.254.169.254 -m owner --uid-owner fenvix-post -j REJECT",
      "ip6tables -I OUTPUT -d fd00:ec2::254 -m owner --uid-owner fenvix-post -j REJECT",
      "iptables -I OUTPUT -d 169.254.169.254 -m owner --uid-owner 100000-165535 -j REJECT",
      "ip6tables -I OUTPUT -d fd00:ec2::254 -m owner --uid-owner 100000-165535 -j REJECT",
      "iptables -I OUTPUT -d 169.254.169.254 -m owner --uid-owner 300000-300009 -j REJECT",
      "ip6tables -I OUTPUT -d fd00:ec2::254 -m owner --uid-owner 300000-300009 -j REJECT",
      "iptables -I OUTPUT -d 169.254.169.254 -m owner --gid-owner 400000-465535 -j REJECT",
      "ip6tables -I OUTPUT -d fd00:ec2::254 -m owner --gid-owner 400000-465535 -j REJECT",
    ]);
  });
  it("the block runs before the rootless daemon and the runner (units)", () => {
    for (const u of ["fenvix-dockerd.service", "fenvix-runner-jit.service", "fenvix-runner.service"]) {
      const t = readFileSync(join(FILES, u), "utf8");
      assert.match(t, /^After=.*fenvix-imds-block\.service/m, u);
      assert.match(t, /^Requires=fenvix-imds-block\.service/m, u);
    }
  });
});

describe("code review round 2 (new-brain review-block-d-code-round-2.md)", () => {
  /** The same call through the wrapper and through /usr/bin/bash: [exit, output] each. */
  function both(m: M, script: string, argv: (f: string) => string[], env: Record<string, string>, steps: Step[] = [{ ...VITEST, job: "other" }]) {
    const file = join(m.temp, "step.sh"); writeFileSync(file, script);
    const base = { PATH: `${m.tools}:/usr/bin:/bin`, HOME: m.root, FENVIX_HOME: m.home, RUNNER_TEMP: m.temp, GITHUB_WORKSPACE: m.ws, GITHUB_ACTIONS: "true",
      GITHUB_REPOSITORY: "acme/shop", GITHUB_WORKFLOW_REF: "acme/shop/.github/workflows/ci.yml@refs/heads/main", GITHUB_JOB: "test", FENVIX_TEST_STEPS_B64: b64(steps), ...env };
    const w = spawnSync(WRAPPER, argv(file), { cwd: m.ws, env: base, encoding: "utf8" });
    const d = spawnSync("/usr/bin/bash", argv(file), { cwd: m.ws, env: base, encoding: "utf8" });
    return { wrapped: [w.status, w.stdout + w.stderr], direct: [d.status, d.stdout + d.stderr] };
  }
  const forms: [string, (f: string) => string[]][] = [["bash -e <file>", (f) => ["-e", f]], ["bash --noprofile --norc -e -o pipefail <file>", (f) => ["--noprofile", "--norc", "-e", "-o", "pipefail", f]]];
  for (const [fname, argv] of forms) {
    it(`DEF-R2-1 (${fname}): an exported SHELLOPTS/BASHOPTS reaches the step and its child bash as the caller's`, () => {
      // protects=priority 1 and 2: a red step stays red (review round 2, cases A, B, C); fails_when=the wrapper's
      // privileged options replace the caller's; no_claim=-.
      const m = machine();
      writeFileSync(join(m.ws, "check.sh"), 'false\necho "check.sh: went on after a failed command"\n');
      writeFileSync(join(m.ws, "glob.sh"), 'files=(*.none)\necho "${#files[@]} match(es)"\n');
      const A = both(m, "set -o pipefail\nexport SHELLOPTS\nbash ./check.sh\n", argv, {});
      assert.deepEqual(A.wrapped, A.direct); assert.equal(A.direct[0], 1);
      const B = both(m, 'false | true\necho "step B went on"\n', argv, { SHELLOPTS: "errexit:pipefail" });
      assert.deepEqual(B.wrapped, B.direct); assert.equal(B.direct[0], 1);
      const C = both(m, "shopt -s nullglob\nexport BASHOPTS\nbash ./glob.sh\n", argv, {});
      assert.deepEqual(C.wrapped, C.direct); assert.equal(C.direct[1], "0 match(es)\n");
      const D = both(m, 'echo "$SHELLOPTS|$BASHOPTS"; env | grep -E "^(SHELLOPTS|BASHOPTS)=" | sort\n', argv, { SHELLOPTS: "errexit", BASHOPTS: "nullglob" });
      assert.deepEqual(D.wrapped, D.direct);
    });
  }
  it("DEF-R2-2: $BASH is /usr/bin/bash in a step the runner starts (all three forms); a call by name keeps $0 = bash", () => {
    const m = machine();
    for (const argv of [...forms.map(([, a]) => a), (f: string) => ["--noprofile", "--norc", "-eo", "pipefail", f]]) {
      const r = both(m, 'echo "BASH=$BASH"\n', argv, {});
      assert.deepEqual(r.wrapped, [0, "BASH=/usr/bin/bash\n"]);
    }
    const bin = join(m.root, "bin2"); mkdirSync(bin); symlinkSync(WRAPPER, join(bin, "bash"));
    const c = spawnSync("/usr/bin/env", ["bash", "-c", 'echo "$0"'], { env: { PATH: `${bin}:/usr/bin:/bin` }, encoding: "utf8" });
    assert.equal(c.stdout, "bash\n");
  });
  it("DEF-R2-3: a matched step with an exported function: runs as written (the function), written as not used", () => {
    const m = machine();
    const r = step(m, "npx vitest run", [VITEST], { env: { "BASH_FUNC_npx%%": '() {  echo "FUNCTION npx $*"\n}' } });
    assert.equal(engineRan(m), false);
    assert.match(r.out, /FUNCTION npx vitest run/);
    assert.equal(notUsed(m), "engine not used: an exported shell function is set (BASH_FUNC_npx%%)\n");
  });
});

// ------------------------------------------------------------------------------------------------ amendment 1
// new-brain specs/20261203-hookup-build.md "Amendment 1"; main-eng-review-runner-services-signal-20261204.md "Decision
// as patched" (D0, D1, D1b, D2, S1); main-ceo-review-side-by-side-not-proven-20261204.md (C12).

type Row = [state: string, local: string, remote: string, inode: number];
/** A /proc root: net/tcp, udp, unix (and tcp6/udp6 when given), in the kernel's column layout. */
function procRoot(o: { tcp?: Row[]; udp?: Row[]; tcp6?: Row[]; udp6?: Row[]; unix?: [flags: string, inode: number, path: string][]; noTcp?: boolean }): string {
  const root = mkdtempSync(join(tmpdir(), "fenvix-proc-")); mkdirSync(join(root, "net"));
  const inet = (rows: Row[]) => "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n"
    + rows.map(([st, l, r, ino], i) => `   ${i}: ${l} ${r} ${st} 00000000:00000000 00:00000000 00000000  1001        0 ${ino} 1 0000000000000000 100 0 0 10 0`).join("\n") + "\n";
  if (!o.noTcp) writeFileSync(join(root, "net", "tcp"), inet(o.tcp ?? []));
  writeFileSync(join(root, "net", "udp"), inet(o.udp ?? []));
  if (o.tcp6) writeFileSync(join(root, "net", "tcp6"), inet(o.tcp6));
  if (o.udp6) writeFileSync(join(root, "net", "udp6"), inet(o.udp6));
  writeFileSync(join(root, "net", "unix"), "Num       RefCount Protocol Flags    Type St Inode Path\n"
    + (o.unix ?? []).map(([f, ino, p]) => `0000000000000000: 00000002 00000000 ${f} 0001 01 ${ino} ${p}`).join("\n") + "\n");
  return root;
}
const MACHINE_OWN: Row[] = [["0A", "0100007F:1F90", "00000000:0000", 1001]];             // the machine's own listener
const MACHINE_UNIX: [string, number, string][] = [["00010000", 2001, "/run/fenvix-docker/docker.sock"]];

/**
 * A machine whose fenvix-run stub also logs FENVIX_JOB_SERVICES; a docker stub (STUB_DOCKER: ids, or "hang"). The stub
 * carries the engine's marker `def service_job_exempt(` (the engine fix C2, claude/exam-machine e84c4d5c1
 * runner/fenvix-run:811) unless `marker: false`: D0 exports the variable only to an engine that accepts it.
 */
function sigMachine(o: { engineExit?: number; engineSummary?: string | null; node?: number; marker?: boolean } = {}) {
  const m = machine(o);
  const run = join(m.home, "bin", "fenvix-run");
  let text = readFileSync(run, "utf8").replace(`{ printf 'cwd=%s\\n' "$PWD";`, `{ printf 'jobsvc=%s\\n' "\${FENVIX_JOB_SERVICES-<unset>}"; printf 'cwd=%s\\n' "$PWD";`);
  if (o.marker !== false) text = text.replace("\nAUDITED\n", "\ndef service_job_exempt(meta: dict, cache_off: bool) -> bool:\nAUDITED\n");
  writeFileSync(run, text);
  writeFileSync(join(m.tools, "docker"), `#!/usr/bin/env bash
echo "$*" >>"${m.root}/docker.calls"
case "\${STUB_DOCKER:-}" in hang) sleep 30 ;; fail) exit 1 ;; "") exit 0 ;; *) printf '%s\\n' \${STUB_DOCKER} ;; esac
`);
  chmodSync(join(m.tools, "docker"), 0o755);
  return m;
}
/** The job-started hook, as the runner runs it at job start: writes the baseline. */
function jobStarted(m: M, proc: string) {
  return spawnSync("bash", [join(FILES, "fenvix-job-started.sh")], { env: { PATH: "/usr/bin:/bin", HOME: m.root, RUNNER_TEMP: m.temp, FENVIX_PROC_ROOT: proc }, encoding: "utf8" });
}
const jobsvc = (m: M) => engineArgs(m).find((l) => l.startsWith("jobsvc="))!.slice("jobsvc=".length);
const SIG = (proc: string, extra: Record<string, string> = {}) => ({ env: { FENVIX_PROC_ROOT: proc, ...extra } });

describe("amendment 1, D1: the services signal (FENVIX_JOB_SERVICES)", () => {
  const base = () => procRoot({ tcp: MACHINE_OWN, unix: MACHINE_UNIX });
  it("the job-started hook writes the baseline snapshot to $RUNNER_TEMP/fenvix-listeners.base", () => {
    const m = sigMachine(); const p = base();
    assert.equal(jobStarted(m, p).status, 0);
    assert.equal(readFileSync(join(m.temp, "fenvix-listeners.base"), "utf8"), "tcp 1001 0100007F:1F90\nunix 2001 /run/fenvix-docker/docker.sock\n");
  });
  it("step 5: no new listener and no container: no variable", () => {
    const m = sigMachine(); const p = base(); jobStarted(m, p);
    const r = step(m, "npx vitest run", [VITEST], SIG(p));
    assert.equal(jobsvc(m), "<unset>");
    assert.match(r.out, /\[fenvix\] services: listeners=0 containers=0 baseline=present/);
  });
  it("step 5: a TCP listener opened after the baseline: the variable is set", () => {
    const m = sigMachine(); jobStarted(m, base());
    const now = procRoot({ tcp: [...MACHINE_OWN, ["0A", "0100007F:1538", "00000000:0000", 1002]], unix: MACHINE_UNIX });
    const r = step(m, "npx vitest run", [VITEST], SIG(now));
    assert.equal(jobsvc(m), "1");
    assert.match(r.out, /services: listeners=1 containers=0 baseline=present/);
  });
  it("step 5: a Unix listener opened after the baseline: the variable is set", () => {
    const m = sigMachine(); jobStarted(m, base());
    step(m, "npx vitest run", [VITEST], SIG(procRoot({ tcp: MACHINE_OWN, unix: [...MACHINE_UNIX, ["00010000", 2002, "/var/run/postgresql/.s.PGSQL.5432"]] })));
    assert.equal(jobsvc(m), "1");
  });
  it("step 5: a running container: the variable is set (and counted)", () => {
    const m = sigMachine(); const p = base(); jobStarted(m, p);
    const r = step(m, "npx vitest run", [VITEST], SIG(p, { STUB_DOCKER: "abc123 def456" }));
    assert.equal(jobsvc(m), "2");
    assert.match(r.out, /services: listeners=0 containers=2 baseline=present/);
  });
  it("docker ps on the rootless socket, and on a job-set DOCKER_HOST when that differs", () => {
    const m = sigMachine(); const p = base(); jobStarted(m, p);
    step(m, "npx vitest run", [VITEST], SIG(p, { DOCKER_HOST: "unix:///var/run/docker.sock" }));
    const calls = readFileSync(join(m.root, "docker.calls"), "utf8").trim().split("\n").sort();
    assert.deepEqual(calls, ["-H unix:///run/fenvix-docker/docker.sock ps -q", "-H unix:///var/run/docker.sock ps -q"]);
  });
  it("step 5: no baseline file: the variable is set, baseline=missing", () => {
    const m = sigMachine();
    const r = step(m, "npx vitest run", [VITEST], SIG(base()));
    assert.equal(jobsvc(m), "1");
    assert.match(r.out, /services: listeners=0 containers=0 baseline=missing/);
  });
  it("step 5: a listener present at the baseline (the machine's own): no variable", () => {
    const m = sigMachine(); const p = base(); jobStarted(m, p);
    step(m, "npx vitest run", [VITEST], SIG(p));
    assert.equal(jobsvc(m), "<unset>");
  });
  it("D2: a client-only connection gives no variable", () => {
    const m = sigMachine(); jobStarted(m, base());
    step(m, "npx vitest run", [VITEST], SIG(procRoot({ tcp: [...MACHINE_OWN, ["01", "0100007F:9C40", "0100007F:1538", 1003]], unix: MACHINE_UNIX })));
    assert.equal(jobsvc(m), "<unset>");
  });
  it("D2: an unreadable /proc/net/tcp sets the variable", () => {
    const m = sigMachine(); jobStarted(m, base());
    step(m, "npx vitest run", [VITEST], SIG(procRoot({ noTcp: true, unix: MACHINE_UNIX })));
    assert.equal(jobsvc(m), "1");
  });
  it("D2: a /proc root with no tcp6 and no udp6 gives no variable (not a failed read)", () => {
    const m = sigMachine(); const p = base(); jobStarted(m, p);
    step(m, "npx vitest run", [VITEST], SIG(p));
    assert.equal(jobsvc(m), "<unset>");
    const m6 = sigMachine(); jobStarted(m6, procRoot({ tcp: MACHINE_OWN, unix: MACHINE_UNIX, tcp6: [], udp6: [] }));
    step(m6, "npx vitest run", [VITEST], SIG(procRoot({ tcp: MACHINE_OWN, unix: MACHINE_UNIX, tcp6: [["0A", "00000000000000000000000001000000:1538", "00000000000000000000000000000000:0000", 1004]], udp6: [] })));
    assert.equal(jobsvc(m6), "1", "a tcp6 listener counts");
  });
  it("D2: a UDP server opened after the baseline sets the variable; a connected UDP socket does not", () => {
    const m = sigMachine(); jobStarted(m, base());
    step(m, "npx vitest run", [VITEST], SIG(procRoot({ tcp: MACHINE_OWN, unix: MACHINE_UNIX, udp: [["07", "0100007F:B79F", "00000000:0000", 1005]] })));
    assert.equal(jobsvc(m), "1");
    const m2 = sigMachine(); jobStarted(m2, base());
    step(m2, "npx vitest run", [VITEST], SIG(procRoot({ tcp: MACHINE_OWN, unix: MACHINE_UNIX, udp: [["01", "0100007F:B7A0", "0100007F:0035", 1006]] })));
    assert.equal(jobsvc(m2), "<unset>");
  });
  it("D2: docker ps timing out (5 s) or failing sets the variable", () => {
    for (const d of ["hang", "fail"]) {
      const m = sigMachine(); const p = base(); jobStarted(m, p);
      step(m, "npx vitest run", [VITEST], SIG(p, { STUB_DOCKER: d }));
      assert.equal(jobsvc(m), "1", d);
    }
  });
  it("D2: an inherited FENVIX_JOB_SERVICES is unset when nothing is found", () => {
    const m = sigMachine(); const p = base(); jobStarted(m, p);
    step(m, "npx vitest run", [VITEST], SIG(p, { FENVIX_JOB_SERVICES: "7" }));
    assert.equal(jobsvc(m), "<unset>");
  });
  it("D1b/D2: the learned flag at launch (job_services) sets the variable whatever the snapshot finds", () => {
    const m = sigMachine(); const p = base(); jobStarted(m, p);
    const r = step(m, "npx vitest run", [{ ...VITEST, job_services: true } as Step], SIG(p));
    assert.equal(jobsvc(m), "1");
    assert.match(r.out, /services: listeners=0 containers=0 baseline=present/);
  });
  it("D0: a fenvix-run without the marker (an engine that does not accept a declared service job): no variable, an inherited one unset; the line is still logged", () => {
    const m = sigMachine({ marker: false }); jobStarted(m, base());
    const now = procRoot({ tcp: [...MACHINE_OWN, ["0A", "0100007F:1538", "00000000:0000", 1002]], unix: MACHINE_UNIX });
    const r = step(m, "npx vitest run", [{ ...VITEST, job_services: true } as Step], { env: { FENVIX_PROC_ROOT: now, FENVIX_JOB_SERVICES: "3", FENVIX_SIGNAL_ON: "1" } });
    assert.equal(jobsvc(m), "<unset>");
    assert.match(r.out, /services: listeners=1 containers=0 baseline=present/);
  });
  it("D0: a fenvix-run with the marker gives the variable", () => {
    const m = sigMachine(); jobStarted(m, base());
    step(m, "npx vitest run", [VITEST], { env: { FENVIX_PROC_ROOT: procRoot({ tcp: [...MACHINE_OWN, ["0A", "0100007F:1538", "00000000:0000", 1002]], unix: MACHINE_UNIX }) } });
    assert.equal(jobsvc(m), "1");
  });
  it("D0: fenvix-step judge 0 prints stand (a green service job stands)", () => {
    const m = machine(); mkdirSync(join(m.temp, "fenvix"), { recursive: true });
    writeFileSync(join(m.temp, "fenvix", "summary.json"), JSON.stringify({ exit: 0, failed: [], not_proven: 0, status: { passed: 3, failed: 0, not_proven: 0 } }));
    for (const gate of ["1", "0"]) {
      const r = spawnSync("python3", ["-I", join(FILES, "fenvix-step"), "judge", "0", gate], { env: { PATH: "/usr/bin:/bin", RUNNER_TEMP: m.temp }, encoding: "utf8" });
      assert.equal(r.stdout, "stand\n");
    }
    assert.equal(existsSync(m.switchOff), false);
  });
  it("a plain call is not touched: no snapshot, no docker call", () => {
    const m = sigMachine(); const p = base(); jobStarted(m, p);
    step(m, "npm ci", [VITEST], SIG(p, { STUB_DOCKER: "abc" }));
    assert.equal(existsSync(join(m.root, "docker.calls")), false);
  });
});

describe("amendment 1, D1b and S1: undeclared service, and the safe re-run in side by side", () => {
  const UNDECLARED = () => { const f = join(mkdtempSync(join(tmpdir(), "fenvix-ud-")), "s.json"); writeFileSync(f, JSON.stringify({ exit: 1, failed: [], not_proven: 3, status: { passed: 3, failed: 0, not_proven: 3, undeclared_service: true } })); return f; };
  it("D1b: move path, the engine's 'undeclared service': runs as written, the learned flag is written, the switch stays on", () => {
    const m = sigMachine({ engineExit: 1, engineSummary: UNDECLARED() });
    const r = step(m, "npx vitest run", [{ ...VITEST, path: "move", switch_on: true }]);
    assert.match(r.out, /PLAIN npx vitest run/); assert.equal(r.status, 0);
    assert.equal(existsSync(m.switchOff), false);
    assert.ok(existsSync(join(m.temp, "fenvix", "job-services")));
    assert.equal(notUsed(m), "engine not used: not proven: undeclared service; the step ran again as written; the job's services are declared from the next run\n");
  });
  it("D1b: every other incomplete cause still switches off (move path)", () => {
    const m = sigMachine({ engineExit: 2 });
    step(m, "npx vitest run", [{ ...VITEST, path: "move", switch_on: true }]);
    assert.ok(existsSync(m.switchOff));
    assert.equal(existsSync(join(m.temp, "fenvix", "job-services")), false);
  });
  for (const [what, exit, summary] of [["exit 2", 2, null], ["exit 1 with no failed test", 1, "np"], ["undeclared service", 1, "ud"]] as const) {
    it(`S1: side by side, ${what}: the step runs again as written, its exit is the step's, no switch-off, safe_run in the summary`, () => {
      for (const plainExit of [0, 1]) {
        const np = join(mkdtempSync(join(tmpdir(), "fenvix-np-")), "s.json"); writeFileSync(np, JSON.stringify({ exit: 1, failed: [], not_proven: 1, provable_absent: "the run had the control `time` off" }));
        const m = sigMachine({ engineExit: exit, engineSummary: summary === "np" ? np : summary === "ud" ? UNDECLARED() : null });
        const r = step(m, "npx vitest run", [VITEST], { env: { STUB_NPX_EXIT: String(plainExit) } });
        assert.match(r.out, /STUB ENGINE ran[\s\S]*PLAIN npx vitest run/);
        assert.equal(r.status, plainExit);
        assert.equal(existsSync(m.switchOff), false);
        if (summary) {
          const s = JSON.parse(readFileSync(join(m.temp, "fenvix", "summary.json"), "utf8"));
          assert.deepEqual(s.safe_run, { exit: plainExit, engine_exit: exit, cause: summary === "ud" ? "undeclared service" : "the run had the control `time` off" });
        } else {
          assert.equal(existsSync(join(m.temp, "fenvix", "summary.json")), false);
          assert.match(notUsed(m)!, /^engine not used: the engine's verdict was incomplete \(exit 2\); the step ran again as written\n$/);
        }
        if (summary === "ud") assert.ok(existsSync(join(m.temp, "fenvix", "job-services")));
      }
    });
  }
  it("S1: side by side, a real engine red (exit 1 with a failed test) stands: no re-run", () => {
    const red = join(mkdtempSync(join(tmpdir(), "fenvix-red-")), "s.json"); writeFileSync(red, JSON.stringify({ exit: 1, failed: ["a > b"] }));
    const m = sigMachine({ engineExit: 1, engineSummary: red });
    const r = step(m, "npx vitest run", [VITEST]);
    assert.equal(r.status, 1); assert.doesNotMatch(r.out, /PLAIN/);
  });
  it("D1b: the job-completed hook posts jobServices (summary or not-used), never switchOff for it", () => {
    const m = machine(); const spool = join(m.root, "spool"); mkdirSync(spool);
    mkdirSync(join(m.temp, "fenvix"), { recursive: true });
    writeFileSync(m.notUsed, "engine not used: not proven: undeclared service; the step ran again as written; the job's services are declared from the next run\n");
    writeFileSync(join(m.temp, "fenvix", "job-services"), "");
    spawnSync("bash", [join(FILES, "fenvix-job-completed.sh")], { env: { PATH: process.env.PATH!, FENVIX_SPOOL: spool, RUNNER_TEMP: m.temp, GITHUB_REPOSITORY_ID: "11", GITHUB_RUN_ID: "22", GITHUB_RUN_ATTEMPT: "1" }, encoding: "utf8" });
    const [s] = readdirSync(spool).map((f) => JSON.parse(readFileSync(join(spool, f), "utf8")));
    assert.equal(s.switchOff, false); assert.equal(s.jobServices, true);
    const m2 = machine(); const spool2 = join(m2.root, "spool"); mkdirSync(spool2);
    mkdirSync(join(m2.temp, "fenvix"), { recursive: true });
    writeFileSync(join(m2.temp, "fenvix", "summary.json"), JSON.stringify({ exit: 1, safe_run: { exit: 0 } }));
    writeFileSync(join(m2.temp, "fenvix", "job-services"), "");
    spawnSync("bash", [join(FILES, "fenvix-job-completed.sh")], { env: { PATH: process.env.PATH!, FENVIX_SPOOL: spool2, RUNNER_TEMP: m2.temp, GITHUB_REPOSITORY_ID: "11", GITHUB_RUN_ID: "22", GITHUB_RUN_ATTEMPT: "1" }, encoding: "utf8" });
    const [s2] = readdirSync(spool2).map((f) => JSON.parse(readFileSync(join(spool2, f), "utf8")));
    assert.equal(s2.jobServices, true); assert.deepEqual(s2.summary.safe_run, { exit: 0 });
  });
  it("D1b: the poster sends jobServices", async () => {
    const { createServer } = await import("node:http");
    const got: Record<string, unknown>[] = [];
    const srv = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { got.push(JSON.parse(b)); res.writeHead(202).end("{}"); }); });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}/v1/runner/summaries`;
    const m = machine(); const spool = join(m.root, "spool"); mkdirSync(spool);
    writeFileSync(join(spool, "11-22-1-a.json"), JSON.stringify({ repositoryId: 11, runId: 22, runAttempt: 1, engineNotUsed: "engine not used: not proven: undeclared service", switchOff: false, jobServices: true }));
    writeFileSync(join(spool, "11-22-1-b.json"), JSON.stringify({ repositoryId: 11, runId: 22, runAttempt: 1, summary: { exit: 0 }, jobServices: true }));
    const token = join(m.root, "token"); writeFileSync(token, "fxr1.a.b");
    const { execFile } = await import("node:child_process");
    await new Promise<void>((resolve, reject) => execFile("python3", ["-I", join(FILES, "fenvix-summary-poster")], {
      env: { PATH: process.env.PATH!, FENVIX_SUMMARIES_URL: url, FENVIX_RUNNER_NAME: "fenvix-j1", FENVIX_TOKEN_FILE: token, FENVIX_SPOOL: spool, FENVIX_POSTER_ONCE: "1" },
    }, (e) => (e ? reject(e) : resolve())));
    await new Promise((r) => srv.close(r));
    assert.deepEqual(got.map((g) => g.jobServices), [true, true]);
  });
});
