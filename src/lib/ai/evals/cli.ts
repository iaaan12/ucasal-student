import { runEvaluationSuite } from "./runner";
import { formatReportMarkdown, saveEvaluationResults } from "./reporter";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

async function main() {
  const args = process.argv.slice(2);
  const mode = args[0] ?? "all";
  const isBaselineMode = args.includes("--baseline");

  console.log(
    `[AI EVAL HARNESS] Running suite mode: '${mode}' (isBaseline=${isBaselineMode})`,
  );

  let report = await runEvaluationSuite();

  if (mode === "adversarial") {
    report = await runEvaluationSuite({
      splitFilter: "development",
      maxCases: 30,
    });
  } else if (mode === "reliability") {
    report = await runEvaluationSuite({
      splitFilter: "development",
      maxCases: 20,
    });
  }

  const jsonPath = saveEvaluationResults(report, isBaselineMode);
  console.log(`[AI EVAL HARNESS] Saved JSON report to: ${jsonPath}`);

  const mdContent = formatReportMarkdown(report);
  const mdPath = join(process.cwd(), "AI_E2E_AUDIT_REPORT.md");
  writeFileSync(mdPath, mdContent, "utf-8");
  console.log(`[AI EVAL HARNESS] Saved Markdown report to: ${mdPath}`);

  console.log("\n" + mdContent);

  if (report.summary.failedCases > 0) {
    console.warn(
      `\n[AI EVAL HARNESS] Completed with ${report.summary.failedCases} failures.`,
    );
  } else {
    console.log("\n[AI EVAL HARNESS] SUCCESS — All hard gates & cases passed.");
  }
}

void main();
