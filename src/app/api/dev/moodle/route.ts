import {
  assertTrustedOrigin,
  readLimitedJson,
  RequestSecurityError,
} from "@/lib/auth/request-security";
import { readSessionCookie } from "@/lib/auth/cookies";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson } from "@/lib/http/responses";
import { getUserCourses } from "@/lib/moodle/courses";
import { inspectCourseContents } from "@/lib/moodle/course-content";
import { runMoodleCapabilityAudit } from "@/lib/moodle/diagnostic";
import { getSiteInfo } from "@/lib/moodle/site";
import { z } from "zod";

const requestSchema = z.object({
  courseId: z.number().int().positive().optional(),
  inspect: z.boolean().optional(),
});

export async function POST(request: Request): Promise<Response> {
  if (process.env.NODE_ENV !== "development") {
    return noStoreJson({ error: "Not found" }, { status: 404 });
  }

  try {
    assertTrustedOrigin(request);
    const session = await readSessionCookie();
    if (!session) return noStoreJson({ authenticated: false }, { status: 401 });

    const body = requestSchema.safeParse(
      await readLimitedJson(request, 10_000),
    );
    if (!body.success) {
      return noStoreJson(
        { error: "Curso de diagnóstico no válido." },
        { status: 400 },
      );
    }

    const [user, courses] = await Promise.all([
      getSiteInfo(session.moodleToken),
      getUserCourses(session.moodleToken, session.userId),
    ]);
    if (
      body.data.courseId &&
      !courses.some((course) => course.id === body.data.courseId)
    ) {
      return noStoreJson(
        { error: "La materia no pertenece a la cuenta actual." },
        { status: 400 },
      );
    }

    const report = await runMoodleCapabilityAudit({
      token: session.moodleToken,
      userId: session.userId,
      userFullName: user.fullName,
      courses,
      ...(body.data.courseId && !body.data.inspect
        ? { selectedCourseId: body.data.courseId }
        : {}),
    });
    if (body.data.inspect && body.data.courseId) {
      report.selectedCourseId = body.data.courseId;
      report.inspection = await inspectCourseContents(
        session.moodleToken,
        body.data.courseId,
      );
    }
    return noStoreJson(report);
  } catch (error) {
    if (error instanceof RequestSecurityError) {
      return noStoreJson({ error: "Solicitud no válida." }, { status: 403 });
    }
    return moodleErrorResponse(error, "authenticated");
  }
}
