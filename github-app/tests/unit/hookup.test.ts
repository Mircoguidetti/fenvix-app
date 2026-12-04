/*
 * Block D, the hookup (new-brain gstack/projects/Mircoguidetti-new-brain/main-eng-review-block-d-hookup-20261203.md,
 * section 5, App side): the recognizer (D-2), the stored test-step list (D-10), the move diff still only `runs-on`,
 * side by side accepting `services:` and refusing `container:` (D-5), `sudo` refused on both paths (D-6), the move pull
 * request body (D-7), the list in the machine's user data (D-10), and the "engine not used" line (D-4, D-11).
 * Every test states its card: protects=...; fails_when=...; no_claim=...
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parse } from "yaml";
import { pullRequestBody } from "../../src/onboarding/onboard.ts";
import {
  analyzeWorkflow, buildSideBySideWorkflow, chooseTestJob, jobRefusal, recognizeTestCommand, setRunsOn, SIDE_BY_SIDE_JOB_ID, SIDE_BY_SIDE_PATH,
  testStepRecord, type TestStepRecord, unifiedDiff,
} from "../../src/onboarding/workflow.ts";
import { decodeTestSteps, encodeTestSteps, jobUserData } from "../../src/runners/launcher.ts";
import { checkRunOutput, conclusionOf, prComment } from "../../src/results/render.ts";
import { runStatus } from "../../src/results/status.ts";
import { parseSummary } from "../../src/results/summary.ts";
import { parseWork } from "../../src/work.ts";

const fixture = (name: string) => readFileSync(new URL(`../../../docs/hookup-check/fixtures/${name}`, import.meta.url), "utf8");
const VITEST = fixture("vitest-ci.yml");
const NODE_PG = fixture("nodetest-pg-ci.yml");
const NODE_PG_STEPS = fixture("nodetest-pg-steps-ci.yml");

/** A one-job workflow whose test step is `run` (with extra step keys), on ubuntu-latest. */
function wf(run: string, stepExtra = "", jobExtra = "", top = ""): string {
  return `name: CI
on: [push, pull_request]
${top}jobs:
  test:
    runs-on: ubuntu-latest
${jobExtra}    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - name: Tests
${stepExtra}        run: ${run}
`;
}

describe("recognizer (D-2): which test commands go through the engine", () => {
  // protects=only the three forms the plan names reach fenvix-run, with their args as written; fails_when=a form is
  // dropped, renamed or its args rewritten; no_claim=that the engine passes these suites (the exam does).
  const yes: [string, "vitest" | "node-test", string[]][] = [
    ["npx vitest run", "vitest", ["run"]],
    ["npx vitest run --reporter=dot src/a.test.ts", "vitest", ["run", "--reporter=dot", "src/a.test.ts"]],
    ["npx vitest --run", "vitest", ["--run"]],
    ["npx vitest --run --project unit", "vitest", ["--run", "--project", "unit"]],
    ["node --test", "node-test", []],
    ["node --test test/", "node-test", ["test/"]],
    ["node --test --test-concurrency=1 test/db.test.js", "node-test", ["--test-concurrency=1", "test/db.test.js"]],
    ["npx vitest run\n", "vitest", ["run"]],
  ];
  for (const [cmd, runner, args] of yes) {
    it(`recognized: ${JSON.stringify(cmd)}`, () => {
      assert.deepEqual(recognizeTestCommand(cmd, { shell: null }), { ok: true, runner, args });
      assert.deepEqual(recognizeTestCommand(cmd, { shell: "bash" }), { ok: true, runner, args });
    });
  }
  // protects=every refusal runs as written and says why (fixed patch B2, I6, the `${{ }}` addition, sh by design);
  // fails_when=one of them is recognized, or loses its reason; no_claim=-.
  const no: [string, string | null, RegExp][] = [
    ["npm test", null, /npm test.*npm's own settings/],
    ["npm run test", null, /npm run test.*npm's own settings/],
    ["npm t", null, /npm's own settings/],
    ["vitest run", null, /bare vitest/],
    ["npx vitest run", "sh", /shell sh/],
    ["node --test", "sh -e {0}", /shell sh -e \{0\}/],
    ["npx vitest run --project ${{ matrix.project }}", null, /\$\{\{ \}\}/],
    ["npx vitest", null, /watch|run/],
    ["npx vitest run && echo done", null, /more than one command|shell syntax/],
    ["npx vitest run\nnpm run lint", null, /more than one command/],
    ["node --test 'test/*.test.js'", null, /shell syntax/],
    ["node --test test/**/*.test.js", null, /shell syntax/],
    ["node --experimental-strip-types --test", null, /not one of the recognized forms/],
    ["npx jest", null, /not one of the recognized forms/],
    ["DEBUG=1 npx vitest run", null, /not one of the recognized forms/],
    ["pnpm vitest run", null, /not one of the recognized forms/],
  ];
  for (const [cmd, shell, why] of no) {
    it(`not recognized: ${JSON.stringify(cmd)}${shell ? ` (shell ${shell})` : ""}`, () => {
      const r = recognizeTestCommand(cmd, { shell });
      assert.equal(r.ok, false);
      if (!r.ok) assert.match(r.reason, why);
    });
  }
  it("npm test with a pretest script: not recognized, the reason names npm", () => {
    // protects=the exam's item (b): `npm test` with a `pretest` runs as written; fails_when=it is recognized;
    // no_claim=that onboarding reads package.json (it does not: npm test is refused whatever the scripts are).
    const r = recognizeTestCommand("npm test", { shell: null });
    assert.equal(r.ok, false);
  });
});

describe("the stored test step (D-10): one record per connected job", () => {
  it("move path, vitest fixture: the step's text byte for byte, the runner, the args", () => {
    // protects=the wrapper compares the script file with exactly this text; fails_when=the text is trimmed or
    // reformatted; no_claim=-.
    const r = testStepRecord(VITEST, "test", ".github/workflows/vitest-ci.yml", "move");
    assert.ok(!("refused" in r));
    assert.deepEqual(r, { workflow: ".github/workflows/vitest-ci.yml", job: "test", command: "npx vitest run", runner: "vitest", args: ["run"], reason: null, wd: "", path: "move" } satisfies TestStepRecord);
  });
  it("a block scalar keeps its final newline (the runner writes it to the script file)", () => {
    const r = testStepRecord(wf("|\n          node --test test/"), "test", ".github/workflows/ci.yml", "move");
    assert.ok(!("refused" in r));
    assert.equal(r.command, "node --test test/\n");
    assert.equal(r.runner, "node-test");
  });
  it("an unrecognized test step is recorded too, with its reason (the wrapper then writes it as not used)", () => {
    // protects=D-9: not-used.txt needs the triple to match; fails_when=only recognized steps are recorded;
    // no_claim=-.
    const r = testStepRecord(wf("npm test"), "test", ".github/workflows/ci.yml", "move");
    assert.ok(!("refused" in r));
    assert.equal(r.runner, null);
    assert.deepEqual(r.args, null);
    assert.match(r.reason!, /npm test/);
  });
  it("working-directory: the step's, else the job's defaults, else the workflow's; an expression is not recognized", () => {
    const a = testStepRecord(wf("npx vitest run", "        working-directory: web\n"), "test", ".github/workflows/ci.yml", "move");
    assert.ok(!("refused" in a)); assert.equal(a.wd, "web"); assert.equal(a.runner, "vitest");
    const b = testStepRecord(wf("npx vitest run", "", "    defaults:\n      run:\n        working-directory: ./pkg/app\n"), "test", ".github/workflows/ci.yml", "move");
    assert.ok(!("refused" in b)); assert.equal(b.wd, "pkg/app");
    const c = testStepRecord(wf("npx vitest run", "", "", "defaults:\n  run:\n    working-directory: api\n"), "test", ".github/workflows/ci.yml", "move");
    assert.ok(!("refused" in c)); assert.equal(c.wd, "api");
    const d = testStepRecord(wf("npx vitest run", "        working-directory: ${{ matrix.dir }}\n"), "test", ".github/workflows/ci.yml", "move");
    assert.ok(!("refused" in d)); assert.equal(d.runner, null); assert.match(d.reason!, /working-directory/);
    const e = testStepRecord(wf("npx vitest run", "        working-directory: /srv/app\n"), "test", ".github/workflows/ci.yml", "move");
    assert.ok(!("refused" in e)); assert.equal(e.runner, null); assert.match(e.reason!, /working-directory/);
  });
  it("shell: the step's, else defaults.run.shell; sh is recorded as not used", () => {
    const a = testStepRecord(wf("npx vitest run", "        shell: bash\n"), "test", ".github/workflows/ci.yml", "move");
    assert.ok(!("refused" in a)); assert.equal(a.runner, "vitest");
    const b = testStepRecord(wf("npx vitest run", "        shell: sh\n"), "test", ".github/workflows/ci.yml", "move");
    assert.ok(!("refused" in b)); assert.equal(b.runner, null); assert.match(b.reason!, /shell sh/);
    const c = testStepRecord(wf("npx vitest run", "", "    defaults:\n      run:\n        shell: sh\n"), "test", ".github/workflows/ci.yml", "move");
    assert.ok(!("refused" in c)); assert.equal(c.runner, null);
  });
  it("side by side: the record is of OUR file and OUR job, the test step as kept", () => {
    // protects=D-10: the side-by-side file and job are in the list (the step sees our workflow and job, F9);
    // fails_when=the customer's workflow or job is recorded for the side-by-side path; no_claim=-.
    const built = buildSideBySideWorkflow(VITEST, "test", "fenvix");
    assert.ok(!("refused" in built));
    const r = testStepRecord(built.text, SIDE_BY_SIDE_JOB_ID, SIDE_BY_SIDE_PATH, "side-by-side");
    assert.ok(!("refused" in r));
    assert.deepEqual(r, { workflow: SIDE_BY_SIDE_PATH, job: SIDE_BY_SIDE_JOB_ID, command: "npx vitest run", runner: "vitest", args: ["run"], reason: null, wd: "", path: "side-by-side" });
  });
});

describe("the move pull request (D-3, D-7)", () => {
  for (const [name, text] of [["vitest-ci.yml", VITEST], ["nodetest-pg-ci.yml", NODE_PG]] as const) {
    it(`${name}: the diff is still only runs-on`, () => {
      // protects=the one-line promise; fails_when=the hookup edits the customer's file; no_claim=-.
      const choice = chooseTestJob([analyzeWorkflow({ path: `.github/workflows/${name}`, text }, "fenvix")]);
      assert.equal(choice.kind, "change");
      const moved = setRunsOn(text, "test", "fenvix");
      const diff = unifiedDiff(`.github/workflows/${name}`, text, moved).split("\n").filter((l) => /^[-+][^-+]/.test(l));
      assert.deepEqual(diff, ["-    runs-on: ubuntu-latest", "+    runs-on: fenvix"]);
      assert.doesNotMatch(moved, /fenvix-run|detjs/);
    });
  }
  it("the body says only what is true (D-7): the exact text, no skip-with-proof, no flaky-to-defect", () => {
    // protects=fixed patch B4 and F11; fails_when=the body promises the cache or a defect while the cache is off, or
    // the engine's sentence changes; no_claim=-.
    const [job] = analyzeWorkflow({ path: ".github/workflows/vitest-ci.yml", text: VITEST }, "fenvix").jobs;
    const diff = unifiedDiff(".github/workflows/vitest-ci.yml", VITEST, setRunsOn(VITEST, "test", "fenvix"));
    const body = pullRequestBody({ job: job!, diff, others: [], label: "fenvix", dashboardUrl: "https://app.fenvix.dev" });
    assert.ok(body.startsWith(
      "This pull request moves the test job `test` in `.github/workflows/vitest-ci.yml` to fenvix machines: one line, `runs-on: fenvix`. Nothing " +
      "else in the workflow changes. On a fenvix machine, a Vitest or node:test step we recognize runs through the fenvix engine (tests in parallel " +
      "lanes; \"Proven: no conflict between parallel lanes in what the engine recorded for each test; files in conflict ran again in one lane.\"); " +
      "any other step runs exactly as written. Every run reports on the commit which of the two happened. To undo it, change that one line back.\n"), body);
    assert.doesNotMatch(body, /skipped with proof|reproducible defect|inside the fenvix engine|unchanged tests are skipped/i);
    assert.match(body, /```diff\n--- a\/\.github\/workflows\/vitest-ci\.yml/);
  });
});

describe("services: and container: (D-5), sudo (D-6)", () => {
  it("side by side accepts services: and copies them into our job", () => {
    // protects=the node:test + Postgres job runs side by side; fails_when=services: is refused or dropped from our
    // job (the test step would find no database); no_claim=that rootless Docker starts it (P4).
    const built = buildSideBySideWorkflow(NODE_PG, "test", "fenvix");
    assert.ok(!("refused" in built), JSON.stringify(built));
    const j = (parse(built.text) as Record<string, any>).jobs[SIDE_BY_SIDE_JOB_ID];
    assert.deepEqual(j.services, { postgres: { image: "postgres:16", env: { POSTGRES_PASSWORD: "postgres" }, ports: ["5432:5432"], options: "--health-cmd pg_isready --health-interval 5s" } });
    assert.deepEqual(j.env, { DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/postgres" });
  });
  it("side by side still refuses container:", () => {
    const r = buildSideBySideWorkflow(wf("npx vitest run", "", "    container: node:22\n"), "test", "fenvix");
    assert.ok("refused" in r);
    assert.match(r.refused, /container/);
  });
  it("a service with --network host is refused on both paths (rootless Docker has no host network for it)", () => {
    const svc = "    services:\n      pg:\n        image: postgres:16\n        options: --network host\n";
    const r = buildSideBySideWorkflow(wf("node --test", "", svc), "test", "fenvix");
    assert.ok("refused" in r); assert.match(r.refused, /--network host/);
    assert.match(jobRefusal(wf("node --test", "", svc), "test") ?? "", /--network host/);
    const svc2 = "    services:\n      pg:\n        image: postgres:16\n        options: --health-cmd pg_isready --network=host\n";
    assert.match(jobRefusal(wf("node --test", "", svc2), "test") ?? "", /--network host/);
  });
  it("sudo: refused on the move path and side by side, with the plan's sentence", () => {
    // protects=D-6: a job that would fail on our machine (no sudo, F7) is refused at onboarding instead; fails_when=
    // it is accepted on either path; no_claim=-.
    assert.equal(jobRefusal(NODE_PG_STEPS, "test"), "steps that use sudo are not supported yet");
    const r = buildSideBySideWorkflow(NODE_PG_STEPS, "test", "fenvix");
    assert.ok("refused" in r);
    assert.match(r.refused, /steps that use sudo are not supported yet/);
    // after the test step too (the move path runs the whole job)
    const after = wf("npx vitest run") + "      - run: sudo rm -rf /tmp/x\n";
    assert.equal(jobRefusal(after, "test"), "steps that use sudo are not supported yet");
    assert.ok("refused" in buildSideBySideWorkflow(after, "test", "fenvix"));
    // a word that only contains sudo is not sudo
    assert.equal(jobRefusal(wf("npx vitest run --grep pseudocode"), "test"), null);
    assert.equal(jobRefusal(VITEST, "test"), null);
    assert.equal(jobRefusal(NODE_PG, "test"), null);
  });
});

describe("the list on the machine (D-10)", () => {
  const steps: TestStepRecord[] = [
    { workflow: ".github/workflows/ci.yml", job: "test", command: "npx vitest run", runner: "vitest", args: ["run"], reason: null, wd: "", path: "move" },
  ];
  it("FENVIX_TEST_STEPS_B64: base64 of the JSON list with the repository and the switch, in runner.env", () => {
    // protects=launcher.ts refuses spaces (SAFE), so the list travels as base64; fails_when=raw JSON is written or the
    // switch is missing; no_claim=-.
    const b64 = encodeTestSteps("acme/shop", steps, false);
    assert.match(b64, /^[A-Za-z0-9+/=]+$/);
    assert.deepEqual(JSON.parse(Buffer.from(b64, "base64").toString("utf8")), [{ ...steps[0], repository: "acme/shop", switch_on: false, job_services: false }]);
    assert.deepEqual(decodeTestSteps(b64), [{ ...steps[0], repository: "acme/shop", switch_on: false, job_services: false }]);
    const ud = jobUserData({ jobId: 1, runId: 2, repositoryId: 3, repositoryFullName: "acme/shop", installationId: 4, runnerName: "fenvix-j1", jitConfig: "abc=", cacheAccess: "read", testSteps: b64 }, {});
    assert.ok(ud.split("\n").includes(`FENVIX_TEST_STEPS_B64=${b64}`), ud);
    const none = jobUserData({ jobId: 1, runId: 2, repositoryId: 3, repositoryFullName: "acme/shop", installationId: 4, runnerName: "fenvix-j1", jitConfig: "abc=", cacheAccess: "read" }, {});
    assert.doesNotMatch(none, /FENVIX_TEST_STEPS_B64/);
  });
  it("switch_on is written true only when the repository's switch is on", () => {
    assert.equal(decodeTestSteps(encodeTestSteps("acme/shop", steps, true))[0]!.switch_on, true);
  });
});

describe("engine not used (D-4, D-11): what the App publishes", () => {
  const ctx = { repository: "acme/shop", headSha: "a".repeat(40), workflowName: "CI", jobName: "test", jobUrl: "https://github.com/acme/shop/actions/runs/1/job/2", receiptsUrl: null, dashboardRunUrl: null, jobConclusion: "success" };
  it("the check run says `engine not used: <reason>` and claims no engine result", () => {
    // protects=nothing claims the engine ran when it did not; fails_when=the reason is dropped or the output reads like
    // an engine run; no_claim=-.
    const out = checkRunOutput(null, { ...ctx, engineNotUsed: "engine not used: parallel not switched on" });
    assert.equal(out.title, "engine not used: parallel not switched on");
    assert.match(out.summary, /ran as written in your workflow, not through the fenvix engine/);
    assert.doesNotMatch(out.summary + out.title, /skipped with proof|proven/i);
    assert.equal(conclusionOf(null, "success"), "neutral");
    assert.equal(conclusionOf(null, "failure"), "failure");
    assert.match(prComment(null, { ...ctx, engineNotUsed: "engine not used: node 20" }), /engine not used: node 20/);
  });
  it("a queued summary Work may carry engineNotUsed (and switchOff) in place of a summary", () => {
    const w = parseWork({ kind: "summary", repositoryId: 1, runId: 2, runAttempt: 1, runnerName: "fenvix-j1", receiptsUrl: null, summary: null, engineNotUsed: "engine not used: node 20", switchOff: true });
    assert.deepEqual(w, { kind: "summary", repositoryId: 1, runId: 2, runAttempt: 1, runnerName: "fenvix-j1", receiptsUrl: null, summary: null, engineNotUsed: "engine not used: node 20", switchOff: true });
    assert.throws(() => parseWork({ kind: "summary", repositoryId: 1, runId: 2, runAttempt: 1, runnerName: "fenvix-j1", receiptsUrl: null, summary: null }));
  });
});

// ------------------------------------------------------------------------------------------------ amendment 1
describe("amendment 1, S1 (C12): side by side, the conclusion of the safe run", () => {
  const pass = () => JSON.parse(readFileSync(new URL("../fixtures/runner/job3-warm-pass.summary.json", import.meta.url), "utf8")) as Record<string, unknown>;
  // the engine's incomplete verdict: exit 1, no failed test, NOT PROVEN (the reviewer's fixtures/runner-signal R1)
  const incomplete = (safe: number, cause = "undeclared service") => ({ ...pass(), exit: 1, not_proven: 3, failed: [], safe_run: { exit: safe, engine_exit: 1, cause } });
  it("the safe run green: success; the not-proven count and the cause are information", () => {
    // protects=C12 (the customer never sees an uncertain result as the result) and bar 2 (no false red of ours);
    // fails_when=an engine NOT PROVEN with a green safe run shows red; no_claim=-.
    const s = parseSummary(incomplete(0));
    assert.deepEqual(s.safeRun, { exit: 0, engineExit: 1, cause: "undeclared service" });
    assert.equal(conclusionOf(s, "success"), "success");
    assert.equal(runStatus("success", s), "passed");
    const ctx = { repository: "acme/shop", headSha: "a".repeat(40), workflowName: "CI", jobName: "test", jobUrl: null, receiptsUrl: null, dashboardRunUrl: null, jobConclusion: "success" };
    const out = checkRunOutput(s, ctx);
    assert.match(out.title, /ran as written: passed/);
    assert.match(out.title, /3 not proven by the engine \(undeclared service\)/);
  });
  it("the safe run red: failure, never green (C12)", () => {
    const s = parseSummary(incomplete(1, "the run had the control `time` off"));
    assert.equal(conclusionOf(s, "success"), "failure");
    assert.equal(runStatus("success", s), "failed");
  });
  it("no safe run: as before (an engine NOT PROVEN is a failure; a real engine red stays red)", () => {
    const s = parseSummary({ ...pass(), exit: 1, not_proven: 1, failed: [] });
    assert.equal(s.safeRun, null);
    assert.equal(conclusionOf(s, "success"), "failure");
  });
  it("a malformed safe_run is never green", () => {
    for (const bad of [{ exit: "0" }, { exit: -1 }, "x", { engine_exit: 1 }]) {
      const s = parseSummary({ ...pass(), exit: 1, not_proven: 1, failed: [], safe_run: bad });
      assert.equal(conclusionOf(s, "success"), "failure", JSON.stringify(bad));
    }
  });
});

describe("amendment 1, D1b: the learned job_services flag travels to the machine", () => {
  const steps: TestStepRecord[] = [{ workflow: ".github/workflows/ci.yml", job: "test", command: "npx vitest run", runner: "vitest", args: ["run"], reason: null, wd: "", path: "move" }];
  it("encodeTestSteps carries job_services", () => {
    assert.equal(decodeTestSteps(encodeTestSteps("acme/shop", steps, false, true))[0]!.job_services, true);
    assert.equal(decodeTestSteps(encodeTestSteps("acme/shop", steps, false))[0]!.job_services, false);
  });
  it("a queued summary Work may carry jobServices", () => {
    const w = parseWork({ kind: "summary", repositoryId: 1, runId: 2, runAttempt: 1, runnerName: "r", receiptsUrl: null, summary: null, engineNotUsed: "engine not used: not proven: undeclared service", jobServices: true });
    assert.equal((w as { jobServices?: boolean }).jobServices, true);
  });
});

describe("amendment 1, D0: a green summary from a declared service job", () => {
  it("conclusionOf gives success (meta.service_job >= 1, the engine fix C2: not proven 0, exit 0)", () => {
    // The engine's summary of the reviewer's R1 with the fix (fixtures/runner-signal): tests 3, failed 0, not proven 0, exit 0.
    const raw = { ...JSON.parse(readFileSync(new URL("../fixtures/runner/job3-warm-pass.summary.json", import.meta.url), "utf8")), exit: 0, not_proven: 0, failed: [], provable_absent: null, status: { passed: 3, failed: 0, not_proven: 0, skipped: 0 } };
    const s = parseSummary(raw);
    assert.equal(conclusionOf(s, "success"), "success");
    assert.equal(runStatus("success", s), "passed");
  });
});

