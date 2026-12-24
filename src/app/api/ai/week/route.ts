import { ZodError } from "zod";

import { buildPendingItems, visiblePendingItems } from "@/lib/academic/pending";
import {
  buildWeeklyPlanPrompt,
  WEEKLY_PLAN_SYSTEM_PROMPT,
} from "@/lib/ai/prompts";
import { AIProviderError, createAIProvider } from "@/lib/ai/provider";
import { weeklyPlanInputSchema, weeklyStudyPlanSchema } from "@/lib/ai/schemas";
import { sanitizeWeeklyPlan } from "@/lib/ai/weekly-plan";
import { readSessionCookie } from "@/lib/auth/cookies";
import {
  assertTrustedOrigin,
  readLimitedJson,
  RequestSecurityError,
} from "@/lib/auth/request-security";
import { getAiConfig } from "@/lib/config/server";
import { noStoreJson } from "@/lib/http/responses";
import { aiProviderErrorResponse } from "@/lib/http/ai-response";
import { getUpcomingEvents } from "@/lib/moodle/calendar";
import { filterVisibleCourseScoped } from "@/lib/academic/course-visibility";

export const maxDuration = 150;

function errorResponse(error: unknown): Response {
  if (error instanceof AIProviderError) {
    return aiProviderErrorResponse(error);
  }
  if (error instanceof RequestSecurityError || error instanceof ZodError) {
    return noStoreJson({ error: "INVALID_WEEK_INPUT" }, { status: 400 });
  }
  return noStoreJson({ error: "AI_UNAVAILABLE" }, { status: 502 });
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertTrustedOrigin(request);
    const session = await readSessionCookie();
    if (!session) return noStoreJson({ authenticated: false }, { status: 401 });
    const input = weeklyPlanInputSchema.parse(
      await readLimitedJson(request, 2_000),
    );
    const events = await getUpcomingEvents(session.moodleToken, session.userId);
    const pending = visiblePendingItems(
      filterVisibleCourseScoped(
        buildPendingItems(events),
        input.hiddenCourseIds.map((courseId) => ({
          userId: session.userId,
          courseId,
          hiddenAt: 0,
        })),
        session.userId,
      ),
      {
        filter: "all",
      },
    );
    if (!pending.length) {
      return noStoreJson({ error: "NO_PENDING_ITEMS" }, { status: 422 });
    }
    const config = getAiConfig();
    const raw = await createAIProvider().generateJson(
      {
        systemPrompt: WEEKLY_PLAN_SYSTEM_PROMPT,
        userPrompt: buildWeeklyPlanPrompt(pending, input.dailyMinutes),
        maxOutputTokens: config.maxOutputTokens,
      },
      weeklyStudyPlanSchema,
    );
    const plan = sanitizeWeeklyPlan(raw, pending, input.dailyMinutes);
    return noStoreJson({ plan, model: config.model });
  } catch (error) {
    return errorResponse(error);
  }
}
