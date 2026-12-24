import { readSessionCookie } from "@/lib/auth/cookies";
import {
  assertTrustedOrigin,
  readLimitedJson,
  RequestSecurityError,
} from "@/lib/auth/request-security";
import { AIProviderError } from "@/lib/ai/provider";
import { summaryInputSchema } from "@/lib/ai/schemas";
import { cleanStudyText, summarizeWithAI } from "@/lib/ai/summarize";
import { noStoreJson } from "@/lib/http/responses";
import { ZodError } from "zod";
import { getAiConfig } from "@/lib/config/server";
import { aiProviderErrorResponse } from "@/lib/http/ai-response";

export const maxDuration = 150;

function traceAiStage(stage: string, status: "OK" | "FAILED", details: string) {
  if (process.env.NODE_ENV !== "development") return;
  console.info(`[AI] ${stage} ${status} ${details}`.slice(0, 1_000));
}

function safeErrorDetail(error: unknown): string {
  if (error instanceof ZodError) {
    return error.issues
      .slice(0, 8)
      .map((issue) => {
        const path = issue.path.length ? issue.path.join(".") : "<root>";
        return `${path} ${issue.code}: ${issue.message}`;
      })
      .join(" | ")
      .slice(0, 900);
  }
  return error instanceof Error ? error.name : "UNKNOWN_ERROR";
}

function errorResponse(error: unknown): Response {
  if (error instanceof RequestSecurityError) {
    traceAiStage("request", "FAILED", error.code);
    return noStoreJson({ error: "INVALID_REQUEST" }, { status: 400 });
  }
  if (error instanceof AIProviderError) {
    traceAiStage("provider", "FAILED", error.code);
    return aiProviderErrorResponse(error);
  }
  traceAiStage("input", "FAILED", safeErrorDetail(error));
  return noStoreJson({ error: "INVALID_SUMMARY_INPUT" }, { status: 400 });
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertTrustedOrigin(request);
    const session = await readSessionCookie();
    if (!session) {
      traceAiStage("auth", "FAILED", "NO_SESSION");
      return noStoreJson({ authenticated: false }, { status: 401 });
    }

    const body = await readLimitedJson(request, 100_000);
    const parsed = summaryInputSchema.parse(body);
    const input = {
      ...parsed,
      sources: parsed.sources.map((source) => ({
        ...source,
        text: cleanStudyText(source.text),
      })),
    };
    const sourceCharacters = input.sources.reduce(
      (total, source) => total + source.text.length,
      0,
    );
    if (sourceCharacters > getAiConfig().maxSourceChars) {
      throw new RequestSecurityError("BODY_TOO_LARGE");
    }
    traceAiStage(
      "input",
      "OK",
      `sources=${input.sources.length} chars=${sourceCharacters}`,
    );
    const summary = await summarizeWithAI(input);
    traceAiStage("summarize", "OK", `sources=${summary.sourceCount}`);
    return noStoreJson({
      available: true,
      summary,
      model: getAiConfig().model,
    });
  } catch (error) {
    if (
      error instanceof RequestSecurityError ||
      error instanceof AIProviderError
    ) {
      return errorResponse(error);
    }
    return errorResponse(error);
  }
}
