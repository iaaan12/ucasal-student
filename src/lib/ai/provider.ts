import { getAiConfig } from "@/lib/config/server";
import { buildSummaryPrompt, SUMMARY_SYSTEM_PROMPT } from "@/lib/ai/prompts";
import { studySummarySchema } from "@/lib/ai/schemas";
import type { AIProvider, StudySummary, SummaryInput } from "@/lib/ai/types";
import type { ZodType } from "zod";

export class AIProviderError extends Error {
  constructor(
    readonly code:
      | "DISABLED"
      | "CONFIGURATION"
      | "TIMEOUT"
      | "AUTHENTICATION"
      | "RATE_LIMIT"
      | "MODEL_UNAVAILABLE"
      | "UPSTREAM"
      | "INVALID_RESPONSE",
  ) {
    super(code);
    this.name = "AIProviderError";
  }
}

export type AIResponseMetadata = {
  status: number;
  responseCharacters: number;
  parsed: boolean;
};

function endpoint(baseUrl: string): string {
  return `${baseUrl.replace(/\/$/u, "")}/chat/completions`;
}

function traceProvider(
  stage: string,
  status: "OK" | "FAILED",
  details: string,
) {
  if (process.env.NODE_ENV !== "development") return;
  console.info(`[AI provider] ${stage} ${status} ${details}`.slice(0, 1_000));
}

function readContent(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices.length) return undefined;
  const message = choices[0] as {
    message?: { content?: unknown };
  };
  const content = message.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const text = content
      .map((part) => {
        if (!part || typeof part !== "object") return "";
        const value = (part as { text?: unknown }).text;
        return typeof value === "string" ? value : "";
      })
      .join("");
    return text || undefined;
  }
  return undefined;
}

function parseJsonCandidate(content: string): unknown {
  const cleaned = content
    .replace(/^```(?:json)?\s*/iu, "")
    .replace(/\s*```$/u, "")
    .trim();

  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("JSON_OBJECT_NOT_FOUND");
    return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
  }
}

function normalizeModelOutput(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }

  const record = value as Record<string, unknown>;
  const normalized = { ...record };

  // Some OpenAI-compatible models serialize the requested concept objects as
  // plain strings. Preserve the model's source-grounded text while adapting
  // that equivalent representation to our typed response contract.
  if (Array.isArray(record.keyConcepts)) {
    normalized.keyConcepts = record.keyConcepts.map((concept) =>
      typeof concept === "string"
        ? {
            concept,
            explanation: "Concepto identificado como relevante en la fuente.",
          }
        : concept,
    );
  }

  // `possibleQuestions` is optional in our contract. Treat an explicit null
  // as the omitted value instead of rejecting an otherwise valid summary.
  if (record.possibleQuestions === null) {
    delete normalized.possibleQuestions;
  }

  return normalized;
}

function parseStructuredJson<T>(
  content: string,
  schema: ZodType<T>,
  normalize: (value: unknown) => unknown = (value) => value,
): T {
  let parsed: unknown;
  try {
    parsed = parseJsonCandidate(content);
  } catch {
    traceProvider("json", "FAILED", `contentChars=${content.trim().length}`);
    throw new AIProviderError("INVALID_RESPONSE");
  }

  const result = schema.safeParse(normalize(parsed));
  if (!result.success) {
    const detail = result.error.issues
      .slice(0, 8)
      .map((issue) => {
        const path = issue.path.length ? issue.path.join(".") : "<root>";
        return `${path} ${issue.code}: ${issue.message}`;
      })
      .join(" | ");
    traceProvider("schema", "FAILED", detail);
    throw new AIProviderError("INVALID_RESPONSE");
  }
  return result.data;
}

export class OpenAICompatibleProvider implements AIProvider {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly model: string,
    private readonly timeoutMs = 120_000,
    private readonly maxOutputTokens = 4_000,
  ) {}

  async summarize(input: SummaryInput): Promise<StudySummary> {
    return this.generateJson(
      {
        systemPrompt: SUMMARY_SYSTEM_PROMPT,
        userPrompt: buildSummaryPrompt(input),
      },
      studySummarySchema,
      normalizeModelOutput,
    );
  }

  async generateJson<T>(
    request: {
      systemPrompt: string;
      userPrompt: string;
      maxOutputTokens?: number;
    },
    schema: ZodType<T>,
    normalize?: (value: unknown) => unknown,
    onResponse?: (metadata: AIResponseMetadata) => void,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(endpoint(this.baseUrl), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.1,
          response_format: { type: "json_object" },
          max_tokens: request.maxOutputTokens ?? this.maxOutputTokens,
          messages: [
            { role: "system", content: request.systemPrompt },
            { role: "user", content: request.userPrompt },
          ],
        }),
        signal: controller.signal,
        redirect: "error",
      });
      if (!response.ok) {
        onResponse?.({
          status: response.status,
          responseCharacters: 0,
          parsed: false,
        });
        traceProvider(
          "http",
          "FAILED",
          `status=${response.status} contentType=${response.headers.get("content-type") ?? "unknown"}`,
        );
        const code =
          response.status === 401 || response.status === 403
            ? "AUTHENTICATION"
            : response.status === 429
              ? "RATE_LIMIT"
              : response.status === 404
                ? "MODEL_UNAVAILABLE"
                : "UPSTREAM";
        throw new AIProviderError(code);
      }
      const payload = (await response.json()) as unknown;
      const content = readContent(payload);
      if (!content) {
        onResponse?.({
          status: response.status,
          responseCharacters: 0,
          parsed: false,
        });
        const choices =
          payload && typeof payload === "object"
            ? (payload as { choices?: unknown }).choices
            : undefined;
        traceProvider(
          "response",
          "FAILED",
          `choices=${Array.isArray(choices) ? choices.length : 0}`,
        );
        throw new AIProviderError("INVALID_RESPONSE");
      }
      traceProvider("response", "OK", `contentChars=${content.length}`);
      try {
        const parsed = parseStructuredJson(content, schema, normalize);
        onResponse?.({
          status: response.status,
          responseCharacters: content.length,
          parsed: true,
        });
        return parsed;
      } catch (error) {
        onResponse?.({
          status: response.status,
          responseCharacters: content.length,
          parsed: false,
        });
        throw error;
      }
    } catch (error) {
      if (error instanceof AIProviderError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new AIProviderError("TIMEOUT");
      }
      throw new AIProviderError("UPSTREAM");
    } finally {
      clearTimeout(timeout);
    }
  }
}

export function createAIProvider(): OpenAICompatibleProvider {
  const config = getAiConfig();
  if (!config.enabled) throw new AIProviderError("DISABLED");
  if (!config.baseUrl || !config.apiKey || !config.model) {
    throw new AIProviderError("CONFIGURATION");
  }
  return new OpenAICompatibleProvider(
    config.baseUrl,
    config.apiKey,
    config.model,
    config.timeoutMs,
    config.maxOutputTokens,
  );
}
