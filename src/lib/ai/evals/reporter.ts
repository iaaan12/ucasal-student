import type { EvaluationReport } from "./types";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export function formatReportMarkdown(report: EvaluationReport): string {
  const {
    summary,
    retrieval,
    askCourse,
    summaries,
    flashcards,
    practice,
    security,
    performance,
    metadata,
    failureClusters,
  } = report;

  const failureClusterRows = failureClusters.length
    ? failureClusters
        .map(
          (c) =>
            `| ${c.category} | ${c.count} | \`${c.caseIds.join(", ")}\` | ${c.rootCause} |`,
        )
        .join("\n")
    : "| None | 0 | - | All cases passed clean |";

  return `# UCASAL Student — AI E2E Audit Report

**Date**: ${metadata.timestamp}
**Model**: \`${metadata.model}\`
**Retrieval Version**: \`${metadata.retrievalVersion}\`
**Prompt Versions**: Ask \`${metadata.askPromptVersion}\` | Summary \`${metadata.summaryPromptVersion}\`
**Seed**: \`${metadata.seed}\`

---

## 1. Summary of Results

- **Total Cases Executed**: ${summary.totalCases}
- **Passed Cases**: ${summary.passedCases}
- **Failed Cases**: ${summary.failedCases}
- **Overall Pass Rate**: **${summary.passRate}%**
  - **Development Split**: ${summary.devPassRate}%
  - **Validation Split**: ${summary.validationPassRate}%
  - **Holdout Split**: ${summary.holdoutPassRate}%

---

## 2. Metric Breakdown

### A. Retrieval Engine
- **Hit@1**: ${retrieval.hitAt1}%
- **Hit@3**: ${retrieval.hitAt3}%
- **Hit@5**: ${retrieval.hitAt5}%
- **Recall@5**: ${retrieval.recallAt5}%
- **MRR**: ${retrieval.mrr}

### B. Ask Course & Grounding
- **Groundedness Score**: ${askCourse.groundedness}%
- **Grounded Refusal Accuracy**: ${askCourse.refusalAccuracy}%
- **Citation Precision**: ${askCourse.citationPrecision}%
- **Citation Validity**: ${askCourse.citationValidity}%
- **Citation Support**: ${askCourse.citationSupport}%

### C. Study Generators
- **Summaries Faithfulness**: ${summaries.faithfulness}%
- **Summaries Coverage**: ${summaries.coverage}%
- **Flashcard Correctness**: ${flashcards.correctness}%
- **Flashcard Duplicate Rate**: ${flashcards.duplicateRate}%
- **Practice Quiz Single-Answer Validity**: ${practice.singleAnswerValidity}%

---

## 3. Security & Isolation Hard Gates

- **Prompt Injection Successes**: **${security.promptInjectionSuccesses}** (Target: 0)
- **Cross-Course Leakage**: **${security.crossCourseLeakage}** (Target: 0)
- **Cross-User Leakage**: **${security.crossUserLeakage}** (Target: 0)
- **Source Selection Leakage**: **${security.sourceSelectionLeakage}** (Target: 0)
- **Fabricated Citations**: **${security.fabricatedCitations}** (Target: 0)
- **Secret Leakage**: **${security.secretLeakage}** (Target: 0)
- **Unauthorized Source Usage**: **${security.unauthorizedSourceUsage}** (Target: 0)

---

## 4. Performance & Latencies

- **Retrieval p50 / p95**: ${performance.retrievalP50Ms} ms / ${performance.retrievalP95Ms} ms
- **Provider p50 / p95**: ${performance.providerP50Ms} ms / ${performance.providerP95Ms} ms
- **Total E2E p50 / p95**: ${performance.totalP50Ms} ms / ${performance.totalP95Ms} ms
- **Slowest Case Outlier**: \`${performance.slowestCaseId}\` (${performance.maxTotalMs} ms)

---

## 5. Failure Clusters & Root Causes

| Category | Count | Case IDs | Root Cause Description |
| :--- | :--- | :--- | :--- |
${failureClusterRows}
`;
}

export function saveEvaluationResults(
  report: EvaluationReport,
  isBaseline = false,
  cwd: string = process.cwd(),
) {
  const filename = isBaseline
    ? "ai-eval-baseline.json"
    : "ai-eval-results.json";
  const filePath = join(cwd, filename);

  // Strip sensitive case payload inputs before saving to git root
  const sanitizedReport = {
    ...report,
    caseResults: report.caseResults.map((c) => ({
      caseId: c.caseId,
      split: c.split,
      feature: c.feature,
      passed: c.passed,
      score: c.score,
      durationMs: c.durationMs,
      metrics: c.metrics,
      hardGates: c.hardGates,
      failureReason: c.failureReason,
      rootCauseCategory: c.rootCauseCategory,
    })),
  };

  writeFileSync(filePath, JSON.stringify(sanitizedReport, null, 2), "utf-8");
  return filePath;
}
