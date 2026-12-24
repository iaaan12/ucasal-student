"use client";

import { CheckCircle2, LoaderCircle, PlugZap } from "lucide-react";
import { useState } from "react";

type AiStatus = {
  enabled: boolean;
  providerConfigured: boolean;
  model: string | null;
  apiKeyConfigured: boolean;
};

export function AiDiagnosticView({
  initialStatus,
}: {
  initialStatus: AiStatus;
}) {
  const [status] = useState(initialStatus);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function testConnection(): Promise<void> {
    setTesting(true);
    setResult(null);
    setError(null);
    try {
      const response = await fetch("/api/dev/ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ action: "connection" }),
        cache: "no-store",
      });
      const payload = (await response.json()) as {
        response?: string;
        error?: string;
        providerHttpStatus?: number | null;
      };
      if (!response.ok)
        throw new Error(payload.error ?? "AI_DIAGNOSTIC_FAILED");
      setResult(
        `${payload.response ?? "—"} · HTTP ${payload.providerHttpStatus ?? "—"}`,
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "AI_DIAGNOSTIC_FAILED",
      );
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="page-stack dev-ai">
      <header className="page-heading">
        <span className="eyebrow">Development · no academic content</span>
        <h1>Diagnóstico IA</h1>
        <p>Comprueba configuración y conexión sin mostrar la API key.</p>
      </header>
      <section className="glass-surface dev-ai__card">
        <dl className="dev-pdf__facts">
          <div>
            <dt>AI enabled</dt>
            <dd>{status.enabled ? "YES" : "NO"}</dd>
          </div>
          <div>
            <dt>Provider config</dt>
            <dd>{status.providerConfigured ? "OK" : "INCOMPLETE"}</dd>
          </div>
          <div>
            <dt>Model</dt>
            <dd>{status.model ?? "—"}</dd>
          </div>
          <div>
            <dt>API key</dt>
            <dd>{status.apiKeyConfigured ? "configured" : "missing"}</dd>
          </div>
        </dl>
        <button
          type="button"
          className="glass-button"
          disabled={testing}
          onClick={() => void testConnection()}
        >
          {testing ? (
            <LoaderCircle className="diagnostics-spin" size={16} />
          ) : (
            <PlugZap size={16} />
          )}
          Probar conexión IA
        </button>
        {result ? (
          <p className="dev-ai__result">
            <CheckCircle2 size={17} /> Connection OK · {result}
          </p>
        ) : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
      </section>
    </div>
  );
}
