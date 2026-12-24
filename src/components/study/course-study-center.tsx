"use client";

import {
  BookOpenCheck,
  Brain,
  FileQuestion,
  Layers3,
  LoaderCircle,
  MessageSquareText,
  RotateCcw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  buildStudyMaterialSources,
  type StudyMaterialSource,
} from "@/lib/ai/study-sources";
import {
  FlashcardsStudyTool,
  PracticeStudyTool,
  SummaryStudyTool,
  type PreparedStudySource,
} from "@/components/study/course-study-generators";
import type { CourseSection } from "@/lib/moodle/types";
import {
  getAcademicSnapshot,
  putAcademicSnapshot,
} from "@/lib/storage/academic-store";
import { readAiPreference } from "@/lib/ai/preference";
import { AskComposer } from "@/components/study/ask-composer";
import { AskSourceControl } from "@/components/study/ask-source-control";
import { AskSourceSheet } from "@/components/study/ask-source-sheet";

type StudyMode = "ask" | "summaries" | "flashcards" | "practice" | "plan";

type AnswerSource = {
  id: string;
  title: string;
  type: string;
  url?: string;
  page?: number;
};

type ChatMessage =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; text: string; sources: AnswerSource[] };

type PdfTextSnapshot = {
  text: string;
  pages: number;
  hasText: boolean;
  contentHash?: string;
};

const modeItems: Array<{
  value: StudyMode;
  label: string;
  icon: typeof Brain;
}> = [
  { value: "ask", label: "Preguntar", icon: MessageSquareText },
  { value: "summaries", label: "Resumir", icon: BookOpenCheck },
  { value: "flashcards", label: "Flashcards", icon: Layers3 },
  { value: "practice", label: "Practicar", icon: FileQuestion },
  { value: "plan", label: "Plan", icon: Brain },
];

const errorMessages: Record<string, string> = {
  AI_DISABLED: "Las funciones con IA están desactivadas.",
  AI_NOT_CONFIGURED: "La IA todavía no está configurada.",
  AI_TIMEOUT: "La respuesta tardó más de dos minutos.",
  AI_INVALID_RESPONSE: "El modelo devolvió una respuesta inválida.",
  AI_INVALID_KEY: "La clave del proveedor de IA no es válida.",
  AI_RATE_LIMIT: "El proveedor alcanzó su límite. Probá nuevamente más tarde.",
  AI_MODEL_UNAVAILABLE: "El modelo configurado no está disponible.",
  AI_UNAVAILABLE: "El proveedor de IA no está disponible.",
  INSUFFICIENT_CONTENT:
    "El material disponible no alcanza para responder esa pregunta.",
  INVALID_QUESTION_INPUT: "Revisá la pregunta y las fuentes seleccionadas.",
};

async function loadSourceText(
  source: StudyMaterialSource,
  userId: number,
  courseId: number,
  signal: AbortSignal,
): Promise<StudyMaterialSource | null> {
  if (source.text) return source;
  if (!source.textEndpoint) return null;
  const scope = `${courseId}:${source.id}`;
  const cached = await getAcademicSnapshot<PdfTextSnapshot>(
    userId,
    "pdf-text",
    scope,
  );
  if (cached?.hasText && cached.text) return { ...source, text: cached.text };
  const response = await fetch(source.textEndpoint, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) return null;
  const extracted = (await response.json()) as PdfTextSnapshot;
  await putAcademicSnapshot(userId, "pdf-text", extracted, scope);
  return extracted.hasText && extracted.text
    ? { ...source, text: extracted.text }
    : null;
}

export default function CourseStudyCenter({
  userId,
  courseId,
  courseName,
  sections,
}: {
  userId: number;
  courseId: number;
  courseName: string;
  sections: CourseSection[];
}) {
  const materials = useMemo(
    () => buildStudyMaterialSources(courseId, sections),
    [courseId, sections],
  );
  const [mode, setMode] = useState<StudyMode>("ask");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [sourceSheetOpen, setSourceSheetOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiEnabled, setAiEnabled] = useState<boolean | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    void readAiPreference(userId).then(setAiEnabled);
    const channel =
      typeof BroadcastChannel === "undefined"
        ? undefined
        : new BroadcastChannel(`ucasal:user:${userId}:sync`);
    channel?.addEventListener("message", (event: MessageEvent<unknown>) => {
      const message = event.data as { type?: string; enabled?: boolean };
      if (
        message.type === "ai-preference" &&
        typeof message.enabled === "boolean"
      ) {
        setAiEnabled(message.enabled);
      }
    });
    void getAcademicSnapshot<ChatMessage[]>(
      userId,
      "chat-history",
      String(courseId),
    ).then((stored) => {
      if (stored) setMessages(stored);
    });
    return () => {
      abortRef.current?.abort();
      channel?.close();
    };
  }, [courseId, userId]);

  const openSourceSheet = useCallback(() => setSourceSheetOpen(true), []);
  const cancelSourceSheet = useCallback(() => setSourceSheetOpen(false), []);
  const applySourceSelection = useCallback((ids: Set<string>) => {
    setSelectedIds(ids);
    setSourceSheetOpen(false);
  }, []);

  async function prepareSelectedSources(): Promise<PreparedStudySource[]> {
    const controller = new AbortController();
    const candidates = selectedIds.size
      ? materials.filter((source) => selectedIds.has(source.id))
      : materials;
    const loaded = await Promise.all(
      candidates.map((source) =>
        loadSourceText(source, userId, courseId, controller.signal),
      ),
    );
    return loaded
      .filter((source): source is StudyMaterialSource & { text: string } =>
        Boolean(source?.text),
      )
      .map((source) => ({
        id: source.id,
        title: source.title,
        type: source.type,
        text: source.text,
        ...(source.url ? { url: source.url } : {}),
      }));
  }

  async function ask(): Promise<void> {
    const trimmed = question.trim();
    if (!aiEnabled || loading || trimmed.length < 3) return;
    const currentRequest = requestId.current + 1;
    requestId.current = currentRequest;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const loaded =
        selectedIds.size > 0
          ? await Promise.all(
              materials
                .filter((source) => selectedIds.has(source.id))
                .map((source) =>
                  loadSourceText(source, userId, courseId, controller.signal),
                ),
            )
          : [];
      const sources = loaded.filter(
        (source): source is StudyMaterialSource & { text: string } =>
          Boolean(source?.text),
      );
      if (selectedIds.size > 0 && !sources.length) {
        throw new Error("INSUFFICIENT_CONTENT");
      }

      const response = await fetch("/api/ai/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          courseId,
          question: trimmed,
          sources: sources.map((source) => ({
            id: source.id,
            title: source.title,
            type: source.type,
            text: source.text,
            ...(source.url ? { url: source.url } : {}),
          })),
        }),
        signal: controller.signal,
      });
      const payload = (await response.json()) as {
        answer?: string;
        sources?: AnswerSource[];
        error?: string;
      };
      if (!response.ok || !payload.answer) {
        throw new Error(payload.error ?? "AI_UNAVAILABLE");
      }
      if (requestId.current !== currentRequest) return;
      const next: ChatMessage[] = [
        ...messages,
        { id: `question:${currentRequest}`, role: "user", text: trimmed },
        {
          id: `answer:${currentRequest}`,
          role: "assistant",
          text: payload.answer,
          sources: payload.sources ?? [],
        },
      ];
      setMessages(next);
      setQuestion("");
      await putAcademicSnapshot(
        userId,
        "chat-history",
        next.slice(-40),
        String(courseId),
      );
    } catch (requestError) {
      if (requestError instanceof Error && requestError.name === "AbortError") {
        return;
      }
      const code =
        requestError instanceof Error ? requestError.message : "AI_UNAVAILABLE";
      setError(errorMessages[code] ?? errorMessages.AI_UNAVAILABLE);
    } finally {
      if (requestId.current === currentRequest) setLoading(false);
    }
  }

  async function newConversation(): Promise<void> {
    requestId.current += 1;
    abortRef.current?.abort();
    setMessages([]);
    setQuestion("");
    setError(null);
    setLoading(false);
    await putAcademicSnapshot(userId, "chat-history", [], String(courseId));
  }

  return (
    <div className="study-center">
      {aiEnabled === false ? (
        <div className="study-disabled" role="status">
          <Brain size={22} aria-hidden="true" />
          <div>
            <strong>Las funciones con IA están desactivadas</strong>
            <p>Podés activarlas desde Perfil cuando quieras estudiar con IA.</p>
          </div>
        </div>
      ) : null}
      <div className="study-center__heading">
        <div>
          <p className="eyebrow" title={courseName}>
            {courseName}
          </p>
          <h2>{mode === "ask" ? "Preguntar" : "Estudiar"}</h2>
        </div>
        {messages.length ? (
          <button type="button" onClick={() => void newConversation()}>
            <RotateCcw size={15} aria-hidden="true" /> Nueva conversación
          </button>
        ) : null}
      </div>

      <div
        className="study-mode-tabs"
        role="tablist"
        aria-label="Herramientas de estudio"
      >
        {modeItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              type="button"
              role="tab"
              aria-selected={mode === item.value}
              className={mode === item.value ? "is-selected" : undefined}
              disabled={aiEnabled === false}
              key={item.value}
              onClick={() => setMode(item.value)}
            >
              <Icon size={15} aria-hidden="true" /> {item.label}
            </button>
          );
        })}
      </div>

      {aiEnabled !== false && mode !== "plan" ? (
        <AskSourceControl
          selectedCount={selectedIds.size}
          disabled={loading}
          open={sourceSheetOpen}
          onOpen={openSourceSheet}
        />
      ) : null}

      {sourceSheetOpen ? (
        <AskSourceSheet
          open
          sources={materials}
          selectedIds={selectedIds}
          onApply={applySourceSelection}
          onCancel={cancelSourceSheet}
        />
      ) : null}

      {aiEnabled === false ? null : mode === "ask" ? (
        <div className="course-chat">
          <div className="course-chat__history" aria-live="polite">
            {messages.length ? (
              messages.map((message) => (
                <article
                  className={`chat-message chat-message--${message.role}`}
                  key={message.id}
                >
                  <p>{message.text}</p>
                  {message.role === "assistant" && message.sources.length ? (
                    <div className="chat-sources">
                      <strong>Fuentes</strong>
                      {message.sources.map((source) =>
                        source.url ? (
                          <a href={source.url} key={source.id}>
                            {source.title}
                            {source.page ? ` · pág. ${source.page}` : ""}
                          </a>
                        ) : (
                          <span key={source.id}>{source.title}</span>
                        ),
                      )}
                    </div>
                  ) : null}
                </article>
              ))
            ) : (
              <div className="course-chat__empty">
                <MessageSquareText size={26} aria-hidden="true" />
                <h3>Preguntale a esta materia</h3>
                <p>
                  Podés pedir explicaciones, comparar conceptos o consultar tus
                  materiales.
                </p>
                <div className="course-chat__suggestions">
                  <button
                    type="button"
                    onClick={() =>
                      setQuestion(
                        "Explicame los conceptos principales de esta materia",
                      )
                    }
                  >
                    Conceptos principales
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQuestion("¿Qué tengo que saber de la primera unidad?")
                    }
                  >
                    Primera unidad
                  </button>
                </div>
              </div>
            )}
          </div>

          {error ? (
            <p className="study-error" role="alert">
              {error}
            </p>
          ) : null}
          {loading ? (
            <p className="study-loading" role="status">
              <LoaderCircle className="spin" size={15} aria-hidden="true" />
              Buscando en tus materiales…
            </p>
          ) : null}
          <AskComposer
            question={question}
            loading={loading}
            onChange={setQuestion}
            onSubmit={() => void ask()}
          />
        </div>
      ) : mode === "summaries" ? (
        <SummaryStudyTool
          userId={userId}
          courseId={courseId}
          title={courseName}
          selectedCount={selectedIds.size}
          prepareSources={prepareSelectedSources}
        />
      ) : mode === "flashcards" ? (
        <FlashcardsStudyTool
          userId={userId}
          courseId={courseId}
          title={courseName}
          selectedCount={selectedIds.size}
          prepareSources={prepareSelectedSources}
        />
      ) : mode === "practice" ? (
        <PracticeStudyTool
          userId={userId}
          courseId={courseId}
          title={courseName}
          selectedCount={selectedIds.size}
          prepareSources={prepareSelectedSources}
        />
      ) : (
        <div className="study-tool-placeholder">
          <Brain size={24} aria-hidden="true" />
          <h3>Preparar mi semana</h3>
          <p>
            Organizá prioridades usando pendientes y fechas reales de Moodle.
          </p>
          <a href="/semana">Abrir planificación semanal</a>
        </div>
      )}
    </div>
  );
}
