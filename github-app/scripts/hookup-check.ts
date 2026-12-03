// Hookup check (docs/REPORT-hookup-check.md): prints, for each fixture workflow, the test job the App picks, the move
// pull request's diff (setRunsOn) and the side-by-side file (buildSideBySideWorkflow), exactly as onboard.ts builds them,
// and whether any of the texts calls the fenvix engine (fenvix-run / detjs).
//   node github-app/scripts/hookup-check.ts docs/hookup-check/fixtures/*.yml
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { analyzeWorkflow, buildSideBySideWorkflow, chooseTestJob, setRunsOn, unifiedDiff } from "../src/onboarding/workflow.ts";

const LABEL = "fenvix";
const ENGINE = /\b(fenvix-run|detjs)\b/;
for (const path of process.argv.slice(2)) {
  const text = readFileSync(path, "utf8");
  const file = { path: `.github/workflows/${basename(path)}`, text };
  const choice = chooseTestJob([analyzeWorkflow(file, LABEL)]);
  console.log(`\n######## ${path}`);
  if (choice.kind !== "change") { console.log(`choice: ${choice.kind}`); continue; }
  const j = choice.job;
  console.log(`choice: change job=${j.jobId} language=${j.language} testRunner=${j.testRunner} reasons=${j.reasons.join("; ")}`);
  const moved = setRunsOn(text, j.jobId, LABEL);
  console.log("---- move pull request diff");
  console.log(unifiedDiff(file.path, text, moved));
  console.log(`move: engine called in the moved workflow: ${ENGINE.test(moved) ? "YES" : "NO"}`);
  const sbs = buildSideBySideWorkflow(text, j.jobId, LABEL);
  console.log("---- side-by-side file");
  if ("refused" in sbs) { console.log(`REFUSED: ${sbs.refused}`); continue; }
  console.log(sbs.text.trimEnd());
  console.log(`side-by-side: engine called in the file: ${ENGINE.test(sbs.text) ? "YES" : "NO"}; test step "${sbs.testStepName}"`);
}
