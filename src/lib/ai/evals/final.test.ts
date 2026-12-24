import { describe, expect, it } from "vitest";
import { runEvaluationSuite } from "./runner";
import { saveEvaluationResults, formatReportMarkdown } from "./reporter";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

describe("AI Final Results Capture", () => {
  it("captures final audit metrics and saves ai-eval-results.json", async () => {
    const report = await runEvaluationSuite({ seed: 42 });
    const resultsPath = saveEvaluationResults(report, false);
    expect(resultsPath).toContain("ai-eval-results.json");

    const mdReport = formatReportMarkdown(report);
    writeFileSync(
      join(process.cwd(), "AI_E2E_AUDIT_REPORT.md"),
      mdReport,
      "utf-8",
    );

    console.log("\n--- FINAL AUDIT CAPTURED ---");
    console.log(`Hit@5: ${report.retrieval.hitAt5}%`);
    console.log(`Groundedness: ${report.askCourse.groundedness}%`);
    console.log(`Pass Rate: ${report.summary.passRate}%\n`);
  });
});
