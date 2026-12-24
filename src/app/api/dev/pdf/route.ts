import { ZodError } from "zod";

import { deleteSessionCookie, readSessionCookie } from "@/lib/auth/cookies";
import {
  readLimitedJson,
  RequestSecurityError,
  assertTrustedOrigin,
} from "@/lib/auth/request-security";
import { getUserCourses } from "@/lib/moodle/courses";
import { MoodleError } from "@/lib/moodle/errors";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson } from "@/lib/http/responses";
import {
  analyzePdfForDevelopment,
  listPdfDiagnosticFiles,
  pdfDiagnosticInputSchema,
  runPdfCompatibilityForDevelopment,
} from "@/lib/pdf/dev-diagnostic";

export const dynamic = "force-dynamic";

function parseCourseId(value: string | null): number | undefined {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

async function authenticatedCourse(courseId: number) {
  const session = await readSessionCookie();
  if (!session) return { session: null, course: null };
  const courses = await getUserCourses(session.moodleToken, session.userId);
  const course = courses.find((candidate) => candidate.id === courseId);
  return { session, course: course ?? null };
}

export async function GET(request: Request): Promise<Response> {
  if (process.env.NODE_ENV !== "development")
    return new Response(null, { status: 404 });
  const courseId = parseCourseId(
    new URL(request.url).searchParams.get("courseId"),
  );
  if (courseId === undefined) {
    return noStoreJson({ error: "INVALID_COURSE" }, { status: 400 });
  }

  try {
    const { session, course } = await authenticatedCourse(courseId);
    if (!session) {
      await deleteSessionCookie();
      return noStoreJson({ authenticated: false }, { status: 401 });
    }
    if (!course)
      return noStoreJson({ error: "COURSE_NOT_AVAILABLE" }, { status: 403 });
    const result = await listPdfDiagnosticFiles(session.moodleToken, courseId);
    return noStoreJson({
      userId: session.userId,
      course: { id: course.id, name: course.name },
      files: result.files,
    });
  } catch (error) {
    return moodleErrorResponse(error, "authenticated");
  }
}

export async function POST(request: Request): Promise<Response> {
  if (process.env.NODE_ENV !== "development")
    return new Response(null, { status: 404 });

  try {
    assertTrustedOrigin(request);
    const session = await readSessionCookie();
    if (!session) {
      await deleteSessionCookie();
      return noStoreJson({ authenticated: false }, { status: 401 });
    }
    const body = await readLimitedJson(request, 80_000);
    const parsed = pdfDiagnosticInputSchema.parse(body);
    const courses = await getUserCourses(session.moodleToken, session.userId);
    const course = courses.find(
      (candidate) => candidate.id === parsed.courseId,
    );
    if (!course)
      return noStoreJson({ error: "COURSE_NOT_AVAILABLE" }, { status: 403 });

    if (parsed.action === "compatibility") {
      const report = await runPdfCompatibilityForDevelopment({
        token: session.moodleToken,
        course,
      });
      return noStoreJson(report);
    }

    const report = await analyzePdfForDevelopment({
      token: session.moodleToken,
      userId: session.userId,
      course,
      moduleId: parsed.moduleId,
      contentIndex: parsed.contentIndex,
      ...(parsed.query ? { query: parsed.query } : {}),
      ...(parsed.question ? { question: parsed.question } : {}),
      ...(parsed.indexedDocumentIds
        ? { indexedDocumentIds: parsed.indexedDocumentIds }
        : {}),
    });
    return noStoreJson(report);
  } catch (error) {
    if (error instanceof RequestSecurityError || error instanceof ZodError) {
      return noStoreJson(
        { error: "INVALID_DIAGNOSTIC_INPUT" },
        { status: 400 },
      );
    }
    if (error instanceof MoodleError) {
      return moodleErrorResponse(error, "authenticated");
    }
    return noStoreJson({ error: "PDF_DIAGNOSTIC_FAILED" }, { status: 500 });
  }
}
