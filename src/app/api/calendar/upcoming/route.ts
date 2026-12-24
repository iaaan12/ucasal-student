import { deleteSessionCookie, readSessionCookie } from "@/lib/auth/cookies";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson } from "@/lib/http/responses";
import { getUpcomingEvents } from "@/lib/moodle/calendar";
import { MoodleError } from "@/lib/moodle/errors";

export async function GET(): Promise<Response> {
  const session = await readSessionCookie();
  if (!session) {
    await deleteSessionCookie();
    return noStoreJson({ authenticated: false }, { status: 401 });
  }

  try {
    const events = await getUpcomingEvents(session.moodleToken, session.userId);
    return noStoreJson({ available: true, events });
  } catch (error) {
    if (
      error instanceof MoodleError &&
      error.code === "FUNCTION_NOT_AVAILABLE"
    ) {
      if (process.env.NODE_ENV === "development") {
        console.warn(
          "[Moodle] feature unavailable core_calendar_get_calendar_events",
        );
      }
      return noStoreJson(
        { available: false, feature: "calendar", events: [] },
        { status: 501 },
      );
    }
    return moodleErrorResponse(error, "authenticated");
  }
}
