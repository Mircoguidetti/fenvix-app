/*
 * Block D, the hookup (App side, against Postgres): onboarding stores the test step (D-10), every machine of the
 * repository gets the list with the parallel switch (D-1, D-8, D-10), and an "engine not used" post is published as
 * such, turning the switch off when the machine says so (D-4, D-8, D-11).
 * Every test states its card: protects=...; fails_when=...; no_claim=...
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type pg from "pg";
import { decodeTestSteps, type RunnerLaunch, type RunnerLauncher } from "../../src/runners/launcher.ts";
import { ACCOUNT, Harness, INSTALLATION_ID, installationCreated, makeOrg, REPOS, resetDb, runnerCredential, workflowJob } from "../helpers/harness.ts";

class FakeLauncher implements RunnerLauncher {
  launches: RunnerLaunch[] = [];
  canPlace() { return true; }
  async launch(l: RunnerLaunch) { this.launches.push(l); return { instanceId: `i-${l.jobId}`, already: false }; }
}

const VITEST_YAML = `name: CI
on:
  push:
    branches: [main]
  pull_request:
jobs:
  test:
    runs-on: fenvix
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - name: Unit tests
        run: npx vitest run
`;

describe("the hookup: test steps to the machine, engine not used back to the commit", () => {
  const h = new Harness();
  const launcher = new FakeLauncher();
  let admin: pg.Client;

  before(async () => {
    admin = await resetDb();
    await h.start({}, { launcher });
    const org = await makeOrg(admin, "hookup-owner");
    h.gh.addInstallation({ id: INSTALLATION_ID, account: ACCOUNT, repos: [REPOS.shop.id], selection: "selected" });
    h.gh.addRepo({ id: REPOS.shop.id, fullName: REPOS.shop.full_name, ownerId: ACCOUNT.id, files: { ".github/workflows/ci.yml": VITEST_YAML } });
    await h.send("installation", installationCreated([REPOS.shop]));
    await h.app.service.linkInstallation(INSTALLATION_ID, org.workspaceId, org.userId);
  });
  after(async () => { await h.stop(); await admin.end(); });

  it("onboarding stores the job's test step; the switch starts off", async () => {
    // protects=D-10: the list exists before any machine starts; fails_when=nothing is stored, or the switch starts on
    // (block G sets it); no_claim=-.
    await h.app.service.onboard(REPOS.shop.id);
    const row = (await admin.query("select onboarding_state, test_steps, parallel_switch_on from gh_repositories where repository_id = $1", [REPOS.shop.id])).rows[0];
    assert.equal(row.onboarding_state, "already_fenvix");
    assert.deepEqual(row.test_steps, [{ workflow: ".github/workflows/ci.yml", job: "test", command: "npx vitest run", runner: "vitest", args: ["run"], reason: null, wd: "", path: "move" }]);
    assert.equal(row.parallel_switch_on, false);
  });

  it("every machine of the repository gets the list, with the switch as it is at launch", async () => {
    const sha = "c".repeat(40);
    h.gh.addRun("acme/shop", 9501, { event: "push", headSha: sha, headBranch: "main", message: "x" });
    await h.send("workflow_job", workflowJob("queued", { id: 951, runId: 9501, sha, branch: "main" }));
    assert.equal(launcher.launches.length, 1);
    assert.deepEqual(decodeTestSteps(launcher.launches[0]!.testSteps!), [{ repository: "acme/shop", workflow: ".github/workflows/ci.yml", job: "test", command: "npx vitest run", runner: "vitest", args: ["run"], reason: null, wd: "", path: "move", switch_on: false, job_services: false }]);
    // Set by hand (the exam, D-8; block G sets it in production).
    await admin.query("update gh_repositories set parallel_switch_on = true where repository_id = $1", [REPOS.shop.id]);
    h.gh.addRun("acme/shop", 9502, { event: "push", headSha: sha, headBranch: "main", message: "x" });
    await h.send("workflow_job", workflowJob("queued", { id: 952, runId: 9502, sha, branch: "main" }));
    assert.equal(decodeTestSteps(launcher.launches[1]!.testSteps!)[0]!.switch_on, true);
  });

  it("engine not used, with switchOff: the check run says so (neutral on success), the switch goes off", async () => {
    // protects=D-4/D-11 nothing claims the engine ran; D-8 an incomplete verdict turns the switch off; fails_when=
    // the post is refused, the check claims an engine result, or the switch stays on; no_claim=-.
    const sha = "c".repeat(40);
    await h.send("workflow_job", workflowJob("in_progress", { id: 952, runId: 9502, sha, branch: "main" }));
    const res = await h.app.fastify.inject({
      method: "POST", url: "/v1/runner/summaries", headers: { authorization: `Bearer ${runnerCredential("fenvix-m1", REPOS.shop.id)}`, "content-type": "application/json" },
      payload: { repositoryId: REPOS.shop.id, runId: 9502, runAttempt: 1, runnerName: "fenvix-m1", engineNotUsed: "engine not used: the engine's verdict was incomplete (exit 2); the step ran again as written; parallel switched off", switchOff: true },
    });
    await h.app.service.idle();
    assert.equal(res.statusCode, 202, res.body);
    assert.equal((await admin.query("select parallel_switch_on from gh_repositories where repository_id = $1", [REPOS.shop.id])).rows[0].parallel_switch_on, false);
    await h.send("workflow_job", workflowJob("completed", { id: 952, runId: 9502, sha, branch: "main", conclusion: "success" }));
    const cr = [...h.gh.repos.get("acme/shop")!.checkRuns.values()].find((c) => c.external_id === "952")! as { status: string; conclusion: string; output: { title: string; summary: string } };
    assert.equal(cr.status, "completed");
    assert.equal(cr.conclusion, "neutral");
    assert.equal(cr.output.title, "engine not used: the engine's verdict was incomplete (exit 2); the step ran again as written; parallel switched off");
    assert.doesNotMatch(cr.output.summary, /skipped with proof/);
    assert.equal((await admin.query("select has_summary, published_at is not null as published from gh_jobs where job_id = 952")).rows[0].has_summary, false);
  });

  it("a post with neither summary nor engineNotUsed, or a reason that is not one line: refused", async () => {
    const post = (payload: Record<string, unknown>) => h.app.fastify.inject({
      method: "POST", url: "/v1/runner/summaries", headers: { authorization: `Bearer ${runnerCredential("fenvix-m1", REPOS.shop.id)}`, "content-type": "application/json" },
      payload: { repositoryId: REPOS.shop.id, runId: 9502, runAttempt: 1, runnerName: "fenvix-m1", ...payload },
    });
    assert.equal((await post({})).statusCode, 422);
    assert.equal((await post({ engineNotUsed: "engine not used: a\nb" })).statusCode, 422);
    assert.equal((await post({ engineNotUsed: "the engine ran fine" })).statusCode, 422);
    assert.equal((await post({ engineNotUsed: "engine not used: " + "x".repeat(400) })).statusCode, 422);
  });

  it("amendment 1, D1b: 'undeclared service' sets the learned job_services flag, keeps the switch, and every launch carries it", async () => {
    // protects=D1b: a miss costs one run as written plus the flag, never the parallel switch; fails_when=the switch
    // goes off for this cause, or the flag does not reach the next machine; no_claim=-.
    await admin.query("update gh_repositories set parallel_switch_on = true, job_services = false where repository_id = $1", [REPOS.shop.id]);
    const res = await h.app.fastify.inject({
      method: "POST", url: "/v1/runner/summaries", headers: { authorization: `Bearer ${runnerCredential("fenvix-m1", REPOS.shop.id)}`, "content-type": "application/json" },
      payload: { repositoryId: REPOS.shop.id, runId: 9502, runAttempt: 1, runnerName: "fenvix-m1", engineNotUsed: "engine not used: not proven: undeclared service; the step ran again as written; the job's services are declared from the next run", switchOff: false, jobServices: true },
    });
    await h.app.service.idle();
    assert.equal(res.statusCode, 202, res.body);
    assert.deepEqual((await admin.query("select parallel_switch_on, job_services from gh_repositories where repository_id = $1", [REPOS.shop.id])).rows[0], { parallel_switch_on: true, job_services: true });
    const sha = "c".repeat(40);
    h.gh.addRun("acme/shop", 9503, { event: "push", headSha: sha, headBranch: "main", message: "x" });
    await h.send("workflow_job", workflowJob("queued", { id: 953, runId: 9503, sha, branch: "main" }));
    assert.equal(decodeTestSteps(launcher.launches.at(-1)!.testSteps!)[0]!.job_services, true);
  });
});

