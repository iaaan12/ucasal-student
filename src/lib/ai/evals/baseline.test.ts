import { describe, expect, it } from "vitest";
import { runEvaluationSuite } from "./runner";
import { saveEvaluationResults, formatReportMarkdown } from "./reporter";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

describe("AI Baseline Capture", () => {
  it("captures baseline metrics and saves ai-eval-baseline.json", async () => {
    const report = await runEvaluationSuite({ seed: 42 });
    const baselinePath = saveEvaluationResults(report, true);
    expect(baselinePath).toContain("ai-eval-baseline.json");

    const mdReport = formatReportMarkdown(report);
    writeFileSync(
      join(process.cwd(), "AI_E2E_AUDIT_REPORT.md"),
      mdReport,
      "utf-8",
    );

    console.log("\n--- BASELINE AUDIT CAPTURED ---");
    console.log(`Hit@5: ${report.retrieval.hitAt5}%`);
    console.log(`Groundedness: ${report.askCourse.groundedness}%`);
    console.log(`Pass Rate: ${report.summary.passRate}%\n`);
  });
});
