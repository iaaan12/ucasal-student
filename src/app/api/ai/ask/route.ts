import { ZodError } from "zod";

import {
  buildCourseQuestionPrompt,
  COURSE_QA_SYSTEM_PROMPT,
} from "@/lib/ai/prompts";
import { AIProviderError, createAIProvider } from "@/lib/ai/provider";
import { resolveCitedSources } from "@/lib/ai/retrieval";
import { buildAcademicContextWithDiscovery } from "@/lib/ai/canonical-rag";
import {
  courseAnswerSchema,
  courseQuestionInputSchema,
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
import { getCourseContents } from "@/lib/moodle/course-content";

export const maxDuration = 150;

export async function POST(request: Request): Promise<Response> {
  try {
    assertTrustedOrigin(request);
    const session = await readSessionCookie();
    if (!session) {
      return noStoreJson({ authenticated: false }, { status: 401 });
    }

    const body = await readLimitedJson(request, 180_000);
    const parsed = courseQuestionInputSchema.parse(body);
    const courses = await getUserCourses(session.moodleToken, session.userId);
    if (!courses.some((course) => course.id === parsed.courseId)) {
      return noStoreJson({ error: "COURSE_NOT_AVAILABLE" }, { status: 403 });
    }

    const config = getAiConfig();
    const explicitSources =
      parsed.sources.length > 0
        ? parsed.sources.map((source) => ({
            ...source,
            userId: session.userId,
            courseId: parsed.courseId,
          }))
        : undefined;

    const sections = await getCourseContents(
      session.moodleToken,
      parsed.courseId,
    );

    const context = await buildAcademicContextWithDiscovery({
      userId: session.userId,
      courseId: parsed.courseId,
      question: parsed.question,
      sections,
      moodleToken: session.moodleToken,
      explicitSources,
      maxCharacters: config.maxSourceChars,
    });

    if (!context.length) {
      return noStoreJson({ error: "INSUFFICIENT_CONTENT" }, { status: 422 });
    }

    const result = await createAIProvider().generateJson(
      {
        systemPrompt: COURSE_QA_SYSTEM_PROMPT,
        userPrompt: buildCourseQuestionPrompt(parsed.question, context),
        maxOutputTokens: config.maxOutputTokens,
      },
      courseAnswerSchema,
    );
    const cited = resolveCitedSources(result.citedSourceIds, context);
    return noStoreJson({
      answer: result.answer,
      sources: cited.map((source) => ({
        id: source.id,
        title: source.title,
        type: source.type,
        ...(source.url ? { url: source.url } : {}),
        ...(source.page ? { page: source.page } : {}),
      })),
    });
  } catch (error) {
    if (error instanceof AIProviderError) return aiProviderErrorResponse(error);
    if (error instanceof RequestSecurityError || error instanceof ZodError) {
      return noStoreJson({ error: "INVALID_QUESTION_INPUT" }, { status: 400 });
    }
    return noStoreJson({ error: "AI_UNAVAILABLE" }, { status: 502 });
  }
}
