import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  buildCourseQuestionPrompt,
  buildStudyGenerationPrompt,
  buildSummaryPrompt,
  COURSE_QA_SYSTEM_PROMPT,
  FLASHCARD_SYSTEM_PROMPT,
  PRACTICE_SYSTEM_PROMPT,
  SUMMARY_SYSTEM_PROMPT,
} from "@/lib/ai/prompts";
import {
  AIProviderError,
  createAIProvider,
  OpenAICompatibleProvider,
} from "@/lib/ai/provider";
import { chunkText, contentHash } from "@/lib/ai/summarize";
import {
  courseQuestionInputSchema,
  flashcardSetSchema,
  practiceQuizSchema,
  studySummarySchema,
} from "@/lib/ai/schemas";

describe("study summaries", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds a source-grounded prompt", () => {
    const prompt = buildSummaryPrompt({
      title: "Unidad VI",
      sources: [{ id: "section-6", title: "Costos", text: "Costo fijo" }],
    });
    expect(SUMMARY_SYSTEM_PROMPT).toContain(
      "únicamente la información proporcionada",
    );
    expect(prompt).toContain("FUENTE 1");
    expect(prompt).toContain("Costo fijo");
  });

  it("builds course questions with explicit source ids and strict grounding", () => {
    const prompt = buildCourseQuestionPrompt("¿Qué es el costo marginal?", [
      {
        id: "module:1",
        title: "Unidad VI",
        text: "Definición incluida en la fuente.",
      },
    ]);

    expect(COURSE_QA_SYSTEM_PROMPT).toContain(
      "únicamente utilizando las fuentes proporcionadas",
    );
    expect(prompt).toContain("[FUENTE module:1]");
    expect(prompt).toContain("¿Qué es el costo marginal?");
  });

  it("grounds flashcard and practice prompts in selected source ids", () => {
    const prompt = buildStudyGenerationPrompt(
      "Unidad VI",
      [{ id: "module:1", title: "Costos", text: "Costo marginal" }],
      5,
    );

    expect(FLASHCARD_SYSTEM_PROMPT).toContain("únicamente");
    expect(PRACTICE_SYSTEM_PROMPT).toContain("únicamente");
    expect(prompt).toContain("Cantidad solicitada: 5");
    expect(prompt).toContain("[FUENTE module:1]");
  });

  it("chunks large text without changing its content", () => {
    const source = "a".repeat(17);
    const chunks = chunkText(source, 8);
    expect(chunks).toEqual(["aaaaaaaa", "aaaaaaaa", "a"]);
    expect(chunks.join("")).toBe(source);
  });

  it("produces stable content hashes", () => {
    expect(contentHash("same")).toBe(contentHash("same"));
    expect(contentHash("same")).not.toBe(contentHash("changed"));
  });

  it("validates the study summary contract", () => {
    expect(
      studySummarySchema.parse({
        title: "Unidad VI",
        overview: "Idea principal",
        keyConcepts: [
          {
            concept: "Costo fijo",
            explanation: "No cambia en el corto plazo.",
          },
        ],
        importantPoints: ["Punto"],
        possibleQuestions: ["¿Qué es un costo fijo?"],
        sourceCount: 1,
      }).sourceCount,
    ).toBe(1);
  });

  it("keeps AI disabled by default", () => {
    vi.stubEnv("AI_ENABLED", "false");
    expect(() => createAIProvider()).toThrowError(
      new AIProviderError("DISABLED"),
    );
  });

  it("classifies upstream and timeout failures without exposing secrets", async () => {
    const provider = new OpenAICompatibleProvider(
      "https://ai.example",
      "secret",
      "model",
      1,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("no", { status: 500 })),
    );
    await expect(
      provider.summarize({
        title: "Tema",
        sources: [{ id: "1", title: "Fuente", text: "Texto" }],
      }),
    ).rejects.toMatchObject({ code: "UPSTREAM" });
    const abortingFetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) => {
        init?.signal?.dispatchEvent(new Event("abort"));
        return Promise.reject(
          Object.assign(new Error("aborted"), { name: "AbortError" }),
        );
      },
    );
    vi.stubGlobal("fetch", abortingFetch);
    await expect(
      provider.summarize({
        title: "Tema",
        sources: [{ id: "1", title: "Fuente", text: "Texto" }],
      }),
    ).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it.each([
    [401, "AUTHENTICATION"],
    [429, "RATE_LIMIT"],
    [404, "MODEL_UNAVAILABLE"],
  ] as const)("classifies provider status %s as %s", async (status, code) => {
    const provider = new OpenAICompatibleProvider(
      "https://ai.example",
      "secret",
      "model",
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("redacted", { status })),
    );
    await expect(
      provider.summarize({
        title: "Tema",
        sources: [{ id: "1", title: "Fuente", text: "Texto" }],
      }),
    ).rejects.toMatchObject({ code });
  });

  it("accepts compatible JSON content parts and fenced model output", async () => {
    const provider = new OpenAICompatibleProvider(
      "https://ai.example",
      "secret",
      "model",
      1_000,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: [
                    {
                      type: "text",
                      text: '```JSON\n{"title":"Tema","overview":"Idea","keyConcepts":[],"importantPoints":[],"possibleQuestions":[],"sourceCount":1}\n```',
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(
      provider.summarize({
        title: "Tema",
        sources: [{ id: "1", title: "Fuente", text: "Texto" }],
      }),
    ).resolves.toMatchObject({ title: "Tema", sourceCount: 1 });
  });

  it("normalizes string key concepts from compatible providers", async () => {
    const provider = new OpenAICompatibleProvider(
      "https://ai.example",
      "secret",
      "model",
      1_000,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    title: "Tema",
                    overview: "Idea",
                    keyConcepts: ["Costo fijo"],
                    importantPoints: ["Punto"],
                    possibleQuestions: null,
                    sourceCount: 1,
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(
      provider.summarize({
        title: "Tema",
        sources: [{ id: "1", title: "Fuente", text: "Texto" }],
      }),
    ).resolves.toMatchObject({
      keyConcepts: [
        {
          concept: "Costo fijo",
          explanation: expect.any(String),
        },
      ],
    });
  });

  it("validates generic structured generations with a caller schema", async () => {
    const provider = new OpenAICompatibleProvider(
      "https://ai.example",
      "secret",
      "model",
      1_000,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({ answer: "Según la fuente." }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(
      provider.generateJson(
        {
          systemPrompt: "Usá las fuentes.",
          userPrompt: "Pregunta",
          maxOutputTokens: 500,
        },
        z.object({ answer: z.string() }),
      ),
    ).resolves.toEqual({ answer: "Según la fuente." });
  });

  it("reports response metadata without exposing provider content", async () => {
    const provider = new OpenAICompatibleProvider(
      "https://ai.example",
      "secret",
      "model",
      1_000,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [
              { message: { content: JSON.stringify({ answer: "OK" }) } },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );
    const metadata: Array<{
      status: number;
      responseCharacters: number;
      parsed: boolean;
    }> = [];

    await provider.generateJson(
      { systemPrompt: "JSON", userPrompt: "OK" },
      z.object({ answer: z.string() }),
      undefined,
      (value) => metadata.push(value),
    );

    expect(metadata).toEqual([
      { status: 200, responseCharacters: 15, parsed: true },
    ]);
  });

  it("validates flashcards and rejects malformed cards", () => {
    expect(
      flashcardSetSchema.parse({
        cards: [
          {
            id: "card-1",
            front: "¿Qué es costo marginal?",
            back: "Variación del costo total.",
            sourceIds: ["module:1"],
          },
        ],
      }).cards,
    ).toHaveLength(1);
    expect(() =>
      flashcardSetSchema.parse({ cards: [{ front: "Sin respuesta" }] }),
    ).toThrow();
  });

  it("validates practice questions and rejects incomplete choices", () => {
    expect(
      practiceQuizSchema.parse({
        questions: [
          {
            id: "q1",
            type: "multiple_choice",
            question: "¿Cuál corresponde?",
            options: ["A", "B"],
            correctAnswer: "A",
            explanation: "La fuente indica A.",
            sourceIds: ["module:1"],
          },
        ],
      }).questions,
    ).toHaveLength(1);
    expect(() =>
      practiceQuizSchema.parse({
        questions: [
          {
            id: "q1",
            type: "multiple_choice",
            question: "Pregunta",
            correctAnswer: "A",
            explanation: "Explicación",
            sourceIds: [],
          },
        ],
      }),
    ).toThrow();
  });

  it("validates courseQuestionInputSchema for Auto Mode (empty sources) and Strict Mode", () => {
    const autoInput = courseQuestionInputSchema.parse({
      courseId: 1510,
      question: "¿Cómo define el material la demanda agregada?",
      sources: [],
    });
    expect(autoInput.sources).toEqual([]);
    expect(autoInput.courseId).toBe(1510);

    const strictInput = courseQuestionInputSchema.parse({
      courseId: 1510,
      question: "¿Cómo define el material la demanda agregada?",
      sources: [
        {
          id: "file:1510:58516:0",
          title: "Demanda Agregada y Oferta Agregada.pdf",
          type: "file",
          text: "Texto de la fuente.",
        },
      ],
    });
    expect(strictInput.sources).toHaveLength(1);

    expect(() =>
      courseQuestionInputSchema.parse({
        courseId: 1510,
        question: "  ",
        sources: [],
      }),
    ).toThrow();
  });
});
