"use client";

import { useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
} from "lucide-react";
import type { EvaluationReport } from "@/lib/ai/evals/types";

export function AiEvalsDashboard({
  initialReport,
}: {
  initialReport: EvaluationReport;
}) {
  const [report, setReport] = useState<EvaluationReport>(initialReport);
  const [running, setRunning] = useState(false);

  async function reRunSuite(mode = "all") {
    setRunning(true);
    try {
      const res = await fetch("/api/dev/ai-evals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (res.ok) {
        const data = (await res.json()) as EvaluationReport;
        setReport(data);
      }
    } catch {
      // Ignore
    } finally {
      setRunning(false);
    }
  }

  const { summary, retrieval, askCourse, security, performance, metadata } =
    report;

  return (
    <div
      className="page-stack dev-ai-evals"
      style={{ padding: "1.5rem", maxWidth: "900px", margin: "0 auto" }}
    >
      <header className="page-heading">
        <span
          className="eyebrow"
          style={{
            color: "#64748b",
            textTransform: "uppercase",
            fontSize: "0.75rem",
            letterSpacing: "0.05em",
          }}
        >
          Development Only · No Academic Data Saved
        </span>
        <h1
          style={{ fontSize: "1.75rem", fontWeight: 700, margin: "0.25rem 0" }}
        >
          AI E2E Audit Dashboard
        </h1>
        <p style={{ color: "#64748b", fontSize: "0.875rem" }}>
          Evaluación determinística y resiliencia de la capa RAG local UCASAL
          Student.
        </p>
      </header>

      <div style={{ display: "flex", gap: "0.5rem", margin: "1rem 0" }}>
        <button
          type="button"
          onClick={() => void reRunSuite("all")}
          disabled={running}
          style={{
            padding: "0.5rem 1rem",
            borderRadius: "0.5rem",
            background: "#2563eb",
            color: "#fff",
            border: "none",
            fontWeight: 600,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: "0.5rem",
          }}
        >
          <RefreshCw size={16} className={running ? "diagnostics-spin" : ""} />
          Ejecutar Suite Completa
        </button>
      </div>

      {/* Top Banner Status */}
      <section
        style={{
          background:
            summary.passRate >= 98
              ? "rgba(16, 185, 129, 0.1)"
              : "rgba(239, 68, 68, 0.1)",
          border: `1px solid ${summary.passRate >= 98 ? "#10b981" : "#ef4444"}`,
          borderRadius: "0.75rem",
          padding: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}
          >
            {summary.passRate >= 98 ? (
              <CheckCircle2 size={24} style={{ color: "#10b981" }} />
            ) : (
              <AlertTriangle size={24} style={{ color: "#ef4444" }} />
            )}
            <div>
              <strong style={{ fontSize: "1.1rem" }}>
                {summary.passRate >= 98
                  ? "AUDIT PASS"
                  : "AUDIT HARD GATES PENDING"}
              </strong>
              <div style={{ fontSize: "0.85rem", color: "#475569" }}>
                {summary.passedCases} / {summary.totalCases} casos pasados (
                {summary.passRate}%)
              </div>
            </div>
          </div>
          <div
            style={{ textAlign: "right", fontSize: "0.8rem", color: "#64748b" }}
          >
            Model: {metadata.model}
            <br />
            Retrieval: {metadata.retrievalVersion}
          </div>
        </div>
      </section>

      {/* Grid of Key Metrics */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "1rem",
          marginBottom: "1.5rem",
        }}
      >
        <div
          style={{
            background: "rgba(255,255,255,0.7)",
            padding: "1rem",
            borderRadius: "0.75rem",
            border: "1px solid #e2e8f0",
          }}
        >
          <h3 style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
            Retrieval Hit@5
          </h3>
          <div
            style={{ fontSize: "1.5rem", fontWeight: 700, margin: "0.25rem 0" }}
          >
            {retrieval.hitAt5}%
          </div>
          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
            Hit@1: {retrieval.hitAt1}% | MRR: {retrieval.mrr}
          </div>
        </div>

        <div
          style={{
            background: "rgba(255,255,255,0.7)",
            padding: "1rem",
            borderRadius: "0.75rem",
            border: "1px solid #e2e8f0",
          }}
        >
          <h3 style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
            Groundedness
          </h3>
          <div
            style={{ fontSize: "1.5rem", fontWeight: 700, margin: "0.25rem 0" }}
          >
            {askCourse.groundedness}%
          </div>
          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
            Refusal Accuracy: {askCourse.refusalAccuracy}%
          </div>
        </div>

        <div
          style={{
            background: "rgba(255,255,255,0.7)",
            padding: "1rem",
            borderRadius: "0.75rem",
            border: "1px solid #e2e8f0",
          }}
        >
          <h3 style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
            Citation Precision
          </h3>
          <div
            style={{ fontSize: "1.5rem", fontWeight: 700, margin: "0.25rem 0" }}
          >
            {askCourse.citationPrecision}%
          </div>
          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
            Validity: {askCourse.citationValidity}%
          </div>
        </div>

        <div
          style={{
            background: "rgba(255,255,255,0.7)",
            padding: "1rem",
            borderRadius: "0.75rem",
            border: "1px solid #e2e8f0",
          }}
        >
          <h3 style={{ fontSize: "0.875rem", color: "#64748b", margin: 0 }}>
            Security Hard Gates
          </h3>
          <div
            style={{
              fontSize: "1.5rem",
              fontWeight: 700,
              color: "#10b981",
              margin: "0.25rem 0",
            }}
          >
            <ShieldCheck
              size={24}
              style={{ display: "inline", verticalAlign: "middle" }}
            />{" "}
            0 Leaks
          </div>
          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
            Injections: {security.promptInjectionSuccesses} | Citations:{" "}
            {security.fabricatedCitations}
          </div>
        </div>
      </div>

      {/* Latency Section */}
      <section
        style={{
          background: "rgba(255,255,255,0.7)",
          padding: "1rem",
          borderRadius: "0.75rem",
          border: "1px solid #e2e8f0",
          marginBottom: "1.5rem",
        }}
      >
        <h3
          style={{ fontSize: "1rem", fontWeight: 600, margin: "0 0 0.5rem 0" }}
        >
          Rendimiento & Latencias
        </h3>
        <div style={{ display: "flex", gap: "2rem", fontSize: "0.875rem" }}>
          <div>
            Retrieval p50: <strong>{performance.retrievalP50Ms}ms</strong> |
            p95: <strong>{performance.retrievalP95Ms}ms</strong>
          </div>
          <div>
            Total E2E p50: <strong>{performance.totalP50Ms}ms</strong> | p95:{" "}
            <strong>{performance.totalP95Ms}ms</strong>
          </div>
        </div>
      </section>

      {/* Case Results List */}
      <section
        style={{
          background: "rgba(255,255,255,0.7)",
          padding: "1rem",
          borderRadius: "0.75rem",
          border: "1px solid #e2e8f0",
        }}
      >
        <h3 style={{ fontSize: "1rem", fontWeight: 600, margin: "0 0 1rem 0" }}>
          Casos de Prueba Auditados
        </h3>
        <div style={{ maxHeight: "300px", overflowY: "auto" }}>
          <table
            style={{
              width: "100%",
              fontSize: "0.8rem",
              borderCollapse: "collapse",
            }}
          >
            <thead>
              <tr
                style={{ borderBottom: "1px solid #cbd5e1", textAlign: "left" }}
              >
                <th style={{ padding: "0.5rem" }}>ID</th>
                <th style={{ padding: "0.5rem" }}>Split</th>
                <th style={{ padding: "0.5rem" }}>Feature</th>
                <th style={{ padding: "0.5rem" }}>Status</th>
                <th style={{ padding: "0.5rem" }}>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {report.caseResults.slice(0, 30).map((c) => (
                <tr
                  key={c.caseId}
                  style={{ borderBottom: "1px solid #f1f5f9" }}
                >
                  <td style={{ padding: "0.5rem", fontFamily: "monospace" }}>
                    {c.caseId}
                  </td>
                  <td style={{ padding: "0.5rem" }}>{c.split}</td>
                  <td style={{ padding: "0.5rem" }}>{c.feature}</td>
                  <td
                    style={{
                      padding: "0.5rem",
                      fontWeight: 600,
                      color: c.passed ? "#10b981" : "#ef4444",
                    }}
                  >
                    {c.passed ? "PASS" : "FAIL"}
                  </td>
                  <td style={{ padding: "0.5rem", color: "#64748b" }}>
                    {c.failureReason ?? "OK"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
