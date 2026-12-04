/*
 * Block D amendment 1, D1a: the GitHub runner refuses a job hook whose path does not end in .sh, .ps1 or .js
 * (actions/runner v2.329.0 src/Runner.Common/HostContext.cs:812-834), and the refusal fails the job at "Set up runner".
 * protects=every job on an image machine; fails_when=install.sh wires a hook path without .sh, or one the image does
 * not install; no_claim=that the runner then runs the hook (P4 shows "Set up runner" succeeds).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { HOOKUP_FILES } from "../lib/runner.ts";

const FILES = fileURLToPath(new URL("../lib/runner/files/", import.meta.url));
const install = readFileSync(join(FILES, "install.sh"), "utf8");

describe("D1a: job hook paths", () => {
  it("every ACTIONS_RUNNER_HOOK_* path install.sh writes ends in .sh and is installed by HOOKUP_FILES", () => {
    // a written path (a directory and a file), not the `sed` pattern that deletes old lines ("=/d;")
    const paths = [...install.matchAll(/ACTIONS_RUNNER_HOOK_[A-Z_]+=(\/[^\s\\"';/]*\/[^\s\\"';]+)/g)].map((m) => m[1]!);
    assert.deepEqual([...new Set(paths)].sort(), ["/opt/fenvix/bin/fenvix-job-completed.sh", "/opt/fenvix/bin/fenvix-job-started.sh"]);
    const dests = new Set(HOOKUP_FILES.map(([, d]) => d));
    for (const p of paths) {
      assert.match(p, /\.sh$/, p);
      assert.ok(dests.has(p), `${p} is not in HOOKUP_FILES`);
    }
  });
  it("an existing .env with the old hook lines (no .sh) is rewritten, once", () => {
    // The step-5 lines of install.sh, as the job user, on a .env that already has the old lines.
    const start = install.indexOf("runuser -u fenvix -- env SPOOL=");
    const body = install.slice(install.indexOf("sh -c '", start) + "sh -c '".length, install.indexOf("\nsystemctl daemon-reload", start));
    const block = body.replace(/'\s*$/, "");
    const dir = mkdtempSync(join(tmpdir(), "fenvix-env-"));
    const env = join(dir, ".env");
    writeFileSync(env, "PATH=/x\nACTIONS_RUNNER_HOOK_JOB_COMPLETED=/opt/fenvix/bin/fenvix-job-completed\nACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/fenvix/bin/fenvix-job-started\nFENVIX_SPOOL=/var/spool/fenvix-summaries\n");
    const run = () => execFileSync("sh", ["-c", block.replace(/ln -sfn [^\n]*/, ":")], { env: { PATH: "/usr/bin:/bin", SPOOL: "/var/spool/fenvix-summaries", ENV_FILE: env } });
    run(); run();
    const lines = readFileSync(env, "utf8").trim().split("\n");
    assert.deepEqual(lines.filter((l) => l.startsWith("ACTIONS_RUNNER_HOOK_")).sort(), [
      "ACTIONS_RUNNER_HOOK_JOB_COMPLETED=/opt/fenvix/bin/fenvix-job-completed.sh",
      "ACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/fenvix/bin/fenvix-job-started.sh",
    ]);
    assert.equal(lines.filter((l) => l.startsWith("FENVIX_SPOOL=")).length, 1);
    assert.equal(lines[0], "PATH=/x");
  });
});
