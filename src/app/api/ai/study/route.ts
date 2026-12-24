import { ZodError } from "zod";

import {
  buildStudyGenerationPrompt,
  FLASHCARD_SYSTEM_PROMPT,
  PRACTICE_SYSTEM_PROMPT,
} from "@/lib/ai/prompts";
import { AIProviderError, createAIProvider } from "@/lib/ai/provider";
import {
  flashcardSetSchema,
  practiceQuizSchema,
  studyGenerationInputSchema,
} from "@/lib/ai/schemas";
import { readSessionCookie } from "@/lib/auth/cookies";
import {
  assertTrustedOrigin,
  readLimitedJson,
  RequestSecurityError,
} from "@/lib/auth/request-security";
import { getAiConfig } from "@/lib/config/server";
import { noStoreJson } from "@/lib/http/responses";
import { aiProviderErrorResponse } from "@/lib/http/ai-response";
import { getUserCourses } from "@/lib/moodle/courses";

export const maxDuration = 150;

function errorResponse(error: unknown): Response {
  if (error instanceof AIProviderError) {
    return aiProviderErrorResponse(error);
  }
  if (error instanceof RequestSecurityError || error instanceof ZodError) {
    return noStoreJson({ error: "INVALID_STUDY_INPUT" }, { status: 400 });
  }
  return noStoreJson({ error: "AI_UNAVAILABLE" }, { status: 502 });
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertTrustedOrigin(request);
    const session = await readSessionCookie();
    if (!session) return noStoreJson({ authenticated: false }, { status: 401 });
    const parsed = studyGenerationInputSchema.parse(
      await readLimitedJson(request, 180_000),
    );
    const courses = await getUserCourses(session.moodleToken, session.userId);
    if (!courses.some((course) => course.id === parsed.courseId)) {
      return noStoreJson({ error: "COURSE_NOT_AVAILABLE" }, { status: 403 });
    }
    const config = getAiConfig();
    const totalCharacters = parsed.sources.reduce(
      (total, source) => total + source.text.length,
      0,
    );
    if (totalCharacters > config.maxSourceChars) {
      throw new RequestSecurityError("BODY_TOO_LARGE");
    }
    const prompt = buildStudyGenerationPrompt(
      parsed.title,
      parsed.sources,
      parsed.count,
    );
    const sourceIds = new Set(parsed.sources.map((source) => source.id));
    const fallbackSourceId = parsed.sources[0].id;
    const provider = createAIProvider();

    if (parsed.action === "flashcards") {
      const result = await provider.generateJson(
        {
          systemPrompt: FLASHCARD_SYSTEM_PROMPT,
          userPrompt: prompt,
          maxOutputTokens: config.maxOutputTokens,
        },
        flashcardSetSchema,
      );
      return noStoreJson({
        model: config.model,
        cards: result.cards.slice(0, parsed.count).map((card) => {
          const validIds = card.sourceIds.filter((id) => sourceIds.has(id));
          return {
            ...card,
            sourceIds: validIds.length ? validIds : [fallbackSourceId],
          };
        }),
      });
    }

    const result = await provider.generateJson(
      {
        systemPrompt: PRACTICE_SYSTEM_PROMPT,
        userPrompt: prompt,
        maxOutputTokens: config.maxOutputTokens,
      },
      practiceQuizSchema,
    );
    return noStoreJson({
      model: config.model,
      questions: result.questions.slice(0, parsed.count).map((question) => {
        const validIds = question.sourceIds.filter((id) => sourceIds.has(id));
        return {
          ...question,
          sourceIds: validIds.length ? validIds : [fallbackSourceId],
        };
      }),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
