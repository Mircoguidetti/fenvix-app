// Block D build (docs/REPORT-hookup-build.md): for each fixture workflow, what onboarding now produces: the move diff,
// the side-by-side file, the test step recorded for the machine's wrapper (FENVIX_TEST_STEPS_B64), and any refusal.
//   node github-app/scripts/hookup-build.ts docs/hookup-check/fixtures/*.yml
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { analyzeWorkflow, buildSideBySideWorkflow, chooseTestJob, jobRefusal, setRunsOn, SIDE_BY_SIDE_JOB_ID, SIDE_BY_SIDE_PATH, testStepRecord, unifiedDiff } from "../src/onboarding/workflow.ts";

const LABEL = "fenvix";
for (const path of process.argv.slice(2)) {
  const text = readFileSync(path, "utf8");
  const file = { path: `.github/workflows/${basename(path)}`, text };
  const choice = chooseTestJob([analyzeWorkflow(file, LABEL)]);
  console.log(`\n######## ${path}`);
  if (choice.kind !== "change") { console.log(`choice: ${choice.kind}`); continue; }
  const j = choice.job;
  console.log(`choice: change job=${j.jobId} language=${j.language} testRunner=${j.testRunner}`);
  const refused = jobRefusal(text, j.jobId);
  console.log("---- move path");
  if (refused) console.log(`REFUSED (state unsupported): ${refused}`);
  else {
    console.log(unifiedDiff(file.path, text, setRunsOn(text, j.jobId, LABEL)));
    console.log(`recorded step: ${JSON.stringify(testStepRecord(text, j.jobId, file.path, "move"))}`);
  }
  console.log("---- side-by-side file");
  const sbs = buildSideBySideWorkflow(text, j.jobId, LABEL);
  if ("refused" in sbs) { console.log(`REFUSED: ${sbs.refused}`); continue; }
  console.log(sbs.text.trimEnd());
  console.log(`recorded step: ${JSON.stringify(testStepRecord(sbs.text, SIDE_BY_SIDE_JOB_ID, SIDE_BY_SIDE_PATH, "side-by-side"))}`);
}
