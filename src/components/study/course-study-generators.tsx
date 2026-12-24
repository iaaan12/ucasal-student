"use client";

import { ArrowRight, Brain, LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";

import {
  studySourceHash,
  isSavedArtifactStale,
  upsertSavedArtifact,
  type SavedStudyArtifact,
} from "@/lib/ai/saved-study";
import { studySummarySchema } from "@/lib/ai/schemas";
import type { StudySummary } from "@/lib/ai/types";
import {
  getAcademicSnapshot,
  putAcademicSnapshot,
  type AcademicSnapshotCollection,
} from "@/lib/storage/academic-store";
import { indexSavedSummary } from "@/lib/search/search-store";

export type PreparedStudySource = {
  id: string;
  title: string;
  type: "section" | "module" | "file" | "assignment" | "summary";
  text: string;
  url?: string;
};

type Flashcard = {
  id: string;
  front: string;
  back: string;
  sourceIds: string[];
};

type PracticeQuestion = {
  id: string;
  type: "multiple_choice" | "true_false" | "short_answer";
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  sourceIds: string[];
};

function errorText(code: string): string {
  if (code === "AI_TIMEOUT") return "La respuesta tardó más de dos minutos.";
  if (code === "AI_DISABLED") return "Las funciones con IA están desactivadas.";
  if (code === "AI_NOT_CONFIGURED") return "La IA todavía no está configurada.";
  if (code === "AI_INVALID_KEY")
    return "La clave del proveedor de IA no es válida.";
  if (code === "AI_RATE_LIMIT")
    return "El proveedor alcanzó su límite. Probá más tarde.";
  if (code === "AI_MODEL_UNAVAILABLE")
    return "El modelo configurado no está disponible.";
  if (code === "INVALID_STUDY_INPUT")
    return "Las fuentes seleccionadas no son válidas.";
  return "No pudimos generar este material de estudio.";
}

async function saveArtifact(
  collection: AcademicSnapshotCollection,
  artifact: SavedStudyArtifact,
): Promise<void> {
  const current =
    (await getAcademicSnapshot<SavedStudyArtifact[]>(
      artifact.userId,
      collection,
    )) ?? [];
  await putAcademicSnapshot(
    artifact.userId,
    collection,
    upsertSavedArtifact(current, artifact),
  );
}

export function SummaryStudyTool({
  userId,
  courseId,
  title,
  selectedCount,
  prepareSources,
}: {
  userId: number;
  courseId: number;
  title: string;
  selectedCount: number;
  prepareSources: () => Promise<PreparedStudySource[]>;
}) {
  const [summary, setSummary] = useState<StudySummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedArtifact, setSavedArtifact] = useState<SavedStudyArtifact | null>(
    null,
  );
  const [stale, setStale] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    void getAcademicSnapshot<SavedStudyArtifact[]>(userId, "summaries").then(
      (artifacts) => {
        const latest = artifacts?.find(
          (artifact) =>
            artifact.userId === userId && artifact.courseId === courseId,
        );
        const parsed = latest
          ? studySummarySchema.safeParse(latest.payload)
          : null;
        if (active && latest && parsed?.success) {
          setSavedArtifact(latest);
          setSummary(parsed.data);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [courseId, userId]);

  async function checkForChanges(): Promise<void> {
    if (!savedArtifact || loading) return;
    setLoading(true);
    setError(null);
    try {
      const sources = await prepareSources();
      const contentHash = await studySourceHash(sources);
      setStale(isSavedArtifactStale(savedArtifact, contentHash));
    } catch {
      setError("No pudimos comprobar las fuentes seleccionadas.");
    } finally {
      setLoading(false);
    }
  }

  async function generate(): Promise<void> {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const sources = await prepareSources();
      if (!sources.length) throw new Error("INVALID_STUDY_INPUT");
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
        model?: string;
        error?: string;
      };
      if (!response.ok || !payload.summary) {
        throw new Error(payload.error ?? "AI_UNAVAILABLE");
      }
      const contentHash = await studySourceHash(sources);
      const sourceSetHash = await studySourceHash(
        sources.map((source) => ({ id: source.id, text: "" })),
      );
      const artifact: SavedStudyArtifact = {
        id: `summary:${courseId}:${sourceSetHash}`,
        userId,
        courseId,
        kind: "summary",
        title,
        sourceIds: sources.map((source) => source.id),
        contentHash,
        model: payload.model ?? "configured-model",
        createdAt: Date.now(),
        payload: payload.summary,
      };
      await saveArtifact("summaries", artifact);
      await indexSavedSummary({
        id: artifact.id,
        userId,
        courseId,
        courseName: title,
        title: payload.summary.title,
        text: [
          payload.summary.overview,
          ...payload.summary.keyConcepts.flatMap((item) => [
            item.concept,
            item.explanation,
          ]),
          ...payload.summary.importantPoints,
        ].join(" "),
      });
      setSavedArtifact(artifact);
      setStale(false);
      setSummary(payload.summary);
    } catch (generationError) {
      setError(
        errorText(
          generationError instanceof Error
            ? generationError.message
            : "AI_UNAVAILABLE",
        ),
      );
    } finally {
      setLoading(false);
    }
  }

  if (summary) {
    return (
      <article className="generated-summary">
        <div className="study-result-heading">
          <div>
            <p className="eyebrow">Resumen guardado</p>
            <h3>{summary.title}</h3>
          </div>
          <button type="button" onClick={() => setSummary(null)}>
            <RotateCcw size={15} /> Actualizar resumen
          </button>
        </div>
        {stale === true ? (
          <p className="study-stale" role="status">
            El contenido cambió desde que generaste este resumen.
          </p>
        ) : stale === false ? (
          <p className="study-current" role="status">
            Las fuentes seleccionadas no cambiaron.
          </p>
        ) : null}
        {savedArtifact ? (
          <button
            type="button"
            className="study-check-sources"
            disabled={loading}
            onClick={() => void checkForChanges()}
          >
            {loading ? "Comprobando…" : "Comprobar cambios en las fuentes"}
          </button>
        ) : null}
        {error ? (
          <p className="study-error" role="alert">
            {error}
          </p>
        ) : null}
        <h4>Idea central</h4>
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
        {summary.importantRelations?.length ? (
          <>
            <h4>Relaciones importantes</h4>
            <ul>
              {summary.importantRelations.map((relation) => (
                <li key={relation}>{relation}</li>
              ))}
            </ul>
          </>
        ) : null}
        {summary.possibleQuestions?.length ? (
          <>
            <h4>Posibles preguntas</h4>
            <ol>
              {summary.possibleQuestions.map((question) => (
                <li key={question}>{question}</li>
              ))}
            </ol>
          </>
        ) : null}
      </article>
    );
  }

  return (
    <GeneratorStart
      title="Resumir selección"
      description={`${selectedCount} fuentes seleccionadas`}
      loading={loading}
      error={error}
      onGenerate={generate}
    />
  );
}

export function FlashcardsStudyTool({
  userId,
  courseId,
  title,
  selectedCount,
  prepareSources,
}: {
  userId: number;
  courseId: number;
  title: string;
  selectedCount: number;
  prepareSources: () => Promise<PreparedStudySource[]>;
}) {
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate(): Promise<void> {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const sources = await prepareSources();
      if (!sources.length) throw new Error("INVALID_STUDY_INPUT");
      const response = await fetch("/api/ai/study", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          action: "flashcards",
          courseId,
          title,
          count: 18,
          sources,
        }),
      });
      const payload = (await response.json()) as {
        cards?: Flashcard[];
        model?: string;
        error?: string;
      };
      if (!response.ok || !payload.cards?.length)
        throw new Error(payload.error ?? "AI_UNAVAILABLE");
      const contentHash = await studySourceHash(sources);
      await saveArtifact("flashcards", {
        id: `flashcards:${courseId}:${contentHash}`,
        userId,
        courseId,
        kind: "flashcards",
        title,
        sourceIds: sources.map((source) => source.id),
        contentHash,
        model: payload.model ?? "configured-model",
        createdAt: Date.now(),
        payload: payload.cards,
      });
      setCards(payload.cards);
      setIndex(0);
      setFlipped(false);
    } catch (generationError) {
      setError(
        errorText(
          generationError instanceof Error
            ? generationError.message
            : "AI_UNAVAILABLE",
        ),
      );
    } finally {
      setLoading(false);
    }
  }

  if (!cards.length)
    return (
      <GeneratorStart
        title="Generar flashcards"
        description={`${selectedCount} fuentes seleccionadas`}
        loading={loading}
        error={error}
        onGenerate={generate}
      />
    );
  const card = cards[index];
  return (
    <div className="flashcard-session">
      <div className="flashcard-progress">
        <span>
          {index + 1} / {cards.length}
        </span>
        <button type="button" onClick={() => setCards([])}>
          <RotateCcw size={14} /> Regenerar
        </button>
      </div>
      <button
        type="button"
        className={`flashcard${flipped ? " is-flipped" : ""}`}
        onClick={() => setFlipped((current) => !current)}
      >
        <span>{flipped ? card.back : card.front}</span>
        <small>{flipped ? "Tocar para volver" : "Tocar para ver"}</small>
      </button>
      <div className="flashcard-rating">
        {["Otra vez", "Difícil", "Bien", "Fácil"].map((label) => (
          <button
            type="button"
            key={label}
            onClick={() => {
              setIndex((current) => (current + 1) % cards.length);
              setFlipped(false);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PracticeStudyTool({
  userId,
  courseId,
  title,
  selectedCount,
  prepareSources,
}: {
  userId: number;
  courseId: number;
  title: string;
  selectedCount: number;
  prepareSources: () => Promise<PreparedStudySource[]>;
}) {
  const [count, setCount] = useState(5);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate(): Promise<void> {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const sources = await prepareSources();
      if (!sources.length) throw new Error("INVALID_STUDY_INPUT");
      const response = await fetch("/api/ai/study", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          action: "practice",
          courseId,
          title,
          count,
          sources,
        }),
      });
      const payload = (await response.json()) as {
        questions?: PracticeQuestion[];
        model?: string;
        error?: string;
      };
      if (!response.ok || !payload.questions?.length)
        throw new Error(payload.error ?? "AI_UNAVAILABLE");
      const contentHash = await studySourceHash(sources);
      await saveArtifact("practice", {
        id: `practice:${courseId}:${contentHash}:${count}`,
        userId,
        courseId,
        kind: "practice",
        title,
        sourceIds: sources.map((source) => source.id),
        contentHash,
        model: payload.model ?? "configured-model",
        createdAt: Date.now(),
        payload: payload.questions,
      });
      setQuestions(payload.questions);
      setIndex(0);
      setAnswer("");
      setChecked(false);
      setScore(0);
    } catch (generationError) {
      setError(
        errorText(
          generationError instanceof Error
            ? generationError.message
            : "AI_UNAVAILABLE",
        ),
      );
    } finally {
      setLoading(false);
    }
  }

  if (!questions.length) {
    return (
      <div className="practice-start">
        <div className="practice-count">
          {[5, 10, 20].map((value) => (
            <button
              type="button"
              className={count === value ? "is-selected" : undefined}
              key={value}
              onClick={() => setCount(value)}
            >
              {value} preguntas
            </button>
          ))}
        </div>
        <GeneratorStart
          title="Crear práctica"
          description={`${selectedCount} fuentes seleccionadas`}
          loading={loading}
          error={error}
          onGenerate={generate}
        />
      </div>
    );
  }
  if (index >= questions.length) {
    return (
      <div className="practice-result">
        <Brain size={25} />
        <p className="eyebrow">Resultado</p>
        <h3>
          {score} / {questions.length}
        </h3>
        <p>
          {score / questions.length >= 0.8
            ? "Muy bien"
            : "Conviene revisar las respuestas incorrectas."}
        </p>
        <button type="button" onClick={() => setQuestions([])}>
          <RotateCcw size={15} /> Nueva práctica
        </button>
      </div>
    );
  }
  const question = questions[index];
  const options =
    question.type === "true_false" ? ["Verdadero", "Falso"] : question.options;
  const correct =
    answer.trim().toLocaleLowerCase("es-AR") ===
    question.correctAnswer.trim().toLocaleLowerCase("es-AR");
  return (
    <div className="practice-session">
      <p className="eyebrow">
        Pregunta {index + 1} de {questions.length}
      </p>
      <h3>{question.question}</h3>
      {options?.length ? (
        <div className="practice-options">
          {options.map((option) => (
            <button
              type="button"
              className={answer === option ? "is-selected" : undefined}
              disabled={checked}
              key={option}
              onClick={() => setAnswer(option)}
            >
              {option}
            </button>
          ))}
        </div>
      ) : (
        <input
          value={answer}
          disabled={checked}
          onChange={(event) => setAnswer(event.target.value)}
          placeholder="Escribí tu respuesta"
        />
      )}
      {checked ? (
        <div
          className={`practice-feedback ${correct ? "is-correct" : "is-incorrect"}`}
        >
          <strong>{correct ? "Correcto" : "Incorrecto"}</strong>
          <p>{question.explanation}</p>
        </div>
      ) : null}
      <div className="practice-actions">
        <button
          type="button"
          disabled={!answer.trim()}
          onClick={() => {
            if (!checked) {
              setChecked(true);
              if (correct) setScore((current) => current + 1);
            } else {
              setIndex((current) => current + 1);
              setAnswer("");
              setChecked(false);
            }
          }}
        >
          {checked ? (
            <>
              Siguiente <ArrowRight size={15} />
            </>
          ) : (
            "Comprobar"
          )}
        </button>
      </div>
    </div>
  );
}

function GeneratorStart({
  title,
  description,
  loading,
  error,
  onGenerate,
}: {
  title: string;
  description: string;
  loading: boolean;
  error: string | null;
  onGenerate: () => Promise<void>;
}) {
  return (
    <div className="study-generator-start">
      <Brain size={25} aria-hidden="true" />
      <h3>{title}</h3>
      <p>{description}</p>
      {error ? <span role="alert">{error}</span> : null}
      <button
        type="button"
        disabled={loading}
        onClick={() => void onGenerate()}
      >
        {loading ? (
          <>
            <LoaderCircle className="spin" size={17} /> Generando…
          </>
        ) : (
          "Generar"
        )}
      </button>
    </div>
  );
}
