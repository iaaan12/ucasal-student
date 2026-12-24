import { deleteSessionCookie, readSessionCookie } from "@/lib/auth/cookies";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson } from "@/lib/http/responses";
import { getUserCourses } from "@/lib/moodle/courses";

export async function GET(): Promise<Response> {
  const session = await readSessionCookie();
  if (!session) {
    await deleteSessionCookie();
    return noStoreJson({ authenticated: false }, { status: 401 });
  }

  try {
    const courses = await getUserCourses(session.moodleToken, session.userId);
    return noStoreJson({ courses });
  } catch (error) {
    return moodleErrorResponse(error, "authenticated");
  }
}
