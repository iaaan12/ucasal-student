"use client";

import { Brain, LoaderCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { GlassSheet } from "@/components/glass/glass-sheet";
import type { StudySummary, SummarySource } from "@/lib/ai/types";
import { readAiPreference } from "@/lib/ai/preference";

type SummaryButtonProps = {
  userId: number;
  title: string;
  sources: SummarySource[];
};

function SummaryResult({ summary }: { summary: StudySummary }) {
  return (
    <div className="summary-result">
      <p className="eyebrow">Resumen</p>
      <h3>{summary.title}</h3>
      <h4>Idea principal</h4>
      <p>{summary.overview}</p>
      {summary.keyConcepts.length ? (
        <>
          <h4>Conceptos clave</h4>
          <dl>
            {summary.keyConcepts.map((item) => (
              <div key={item.concept}>
                <dt>{item.concept}</dt>
                <dd>{item.explanation}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      {summary.importantPoints.length ? (
        <>
          <h4>Puntos importantes</h4>
          <ul>
            {summary.importantPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </>
      ) : null}
      {summary.possibleQuestions?.length ? (
        <>
          <h4>Preguntas para repasar</h4>
          <ol>
            {summary.possibleQuestions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ol>
        </>
      ) : null}
      <small>Fuentes utilizadas · {summary.sourceCount}</small>
    </div>
  );
}

export function SummaryButton({ userId, title, sources }: SummaryButtonProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<StudySummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    void readAiPreference(userId).then(setEnabled);
  }, [userId]);

  async function generate(): Promise<void> {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/ai/summarize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ title, sources }),
      });
      const payload = (await response.json()) as {
        summary?: StudySummary;
        error?: string;
      };
      if (!response.ok || !payload.summary) {
        throw new Error(payload.error ?? "AI_UNAVAILABLE");
      }
      setSummary(payload.summary);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "AI_UNAVAILABLE",
      );
    } finally {
      setLoading(false);
    }
  }

  if (enabled !== true) return null;

  return (
    <>
      <button
        type="button"
        className="summary-trigger"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Brain size={15} aria-hidden="true" /> Resumir unidad
      </button>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="summary-overlay"
              role="dialog"
              aria-modal="true"
              aria-label="Resumen con IA"
            >
              <button
                className="summary-overlay__backdrop"
                type="button"
                aria-label="Cerrar resumen"
                onClick={() => setOpen(false)}
              />
              <GlassSheet className="summary-sheet" aria-label="Resumen con IA">
                <div className="summary-sheet__header">
                  <div>
                    <p className="eyebrow">Estudio asistido</p>
                    <h2>{summary ? "Resumen listo" : title}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Cerrar resumen"
                  >
                    <X size={19} aria-hidden="true" />
                  </button>
                </div>
                {summary ? (
                  <SummaryResult summary={summary} />
                ) : (
                  <>
                    <p className="summary-privacy">
                      Los resúmenes con IA envían únicamente el contenido
                      seleccionado al proveedor configurado. No se envían
                      contraseña, token, cookies ni perfil.
                    </p>
                    <p className="summary-source-count">
                      Fuentes seleccionadas · {sources.length}
                    </p>
                    {error ? (
                      <p className="summary-error">
                        No se pudo generar el resumen ({error}). La IA puede
                        estar desactivada o no disponible.
                      </p>
                    ) : null}
                    <button
                      type="button"
                      className="summary-generate"
                      onClick={() => void generate()}
                      disabled={loading || !sources.length}
                    >
                      {loading ? (
                        <>
                          <LoaderCircle
                            size={17}
                            className="spin"
                            aria-hidden="true"
                          />{" "}
                          Generando…
                        </>
                      ) : (
                        <>
                          <Brain size={17} aria-hidden="true" /> Generar resumen
                        </>
                      )}
                    </button>
                  </>
                )}
              </GlassSheet>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
