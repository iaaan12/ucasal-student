import { deleteSessionCookie, readSessionCookie } from "@/lib/auth/cookies";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson } from "@/lib/http/responses";
import { getCourseContents } from "@/lib/moodle/course-content";
import { MoodleError } from "@/lib/moodle/errors";

function parseCourseId(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ courseId: string }> },
): Promise<Response> {
  const { courseId: rawCourseId } = await context.params;
  const courseId = parseCourseId(rawCourseId);

  if (courseId === undefined) {
    return noStoreJson({ error: "Materia no válida." }, { status: 400 });
  }

  const session = await readSessionCookie();
  if (!session) {
    await deleteSessionCookie();
    return noStoreJson({ authenticated: false }, { status: 401 });
  }

  try {
    const sections = await getCourseContents(session.moodleToken, courseId);
    return noStoreJson({ available: true, sections });
  } catch (error) {
    if (
      error instanceof MoodleError &&
      error.code === "FUNCTION_NOT_AVAILABLE"
    ) {
      if (process.env.NODE_ENV === "development") {
        console.info("[Moodle] feature unavailable core_course_get_contents");
      }
      return noStoreJson(
        {
          available: false,
          feature: "courseContents",
          message: "El contenido interno no está disponible en este servicio.",
        },
        { status: 501 },
      );
    }
    return moodleErrorResponse(error, "authenticated");
  }
}
