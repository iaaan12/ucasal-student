import { readSessionCookie } from "@/lib/auth/cookies";
import { noStoreJson } from "@/lib/http/responses";
import { getUserCourses } from "@/lib/moodle/courses";
import { syncGlobalAcademicState } from "@/lib/sync/global-academic-sync";

export async function GET(): Promise<Response> {
  if (process.env.NODE_ENV !== "development") {
    return noStoreJson({ error: "NOT_FOUND" }, { status: 404 });
  }

  const session = await readSessionCookie();
  if (!session) {
    return noStoreJson({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const courses = await getUserCourses(session.moodleToken, session.userId);
    const result = await syncGlobalAcademicState({
      userId: session.userId,
      courses: courses.map((c) => ({ id: c.id, name: c.name })),
      trigger: "dev_diagnostic",
      bypassCooldown: true,
    });
    return noStoreJson(result);
  } catch (error) {
    return noStoreJson(
      { error: error instanceof Error ? error.message : "SYNC_FAILED" },
      { status: 500 },
    );
  }
}

export async function POST(): Promise<Response> {
  return GET();
}
