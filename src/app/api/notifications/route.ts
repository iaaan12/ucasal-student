import { deleteSessionCookie, readSessionCookie } from "@/lib/auth/cookies";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson } from "@/lib/http/responses";
import { getNotifications } from "@/lib/moodle/notifications";
import { MoodleError } from "@/lib/moodle/errors";

export async function GET(): Promise<Response> {
  const session = await readSessionCookie();
  if (!session) {
    await deleteSessionCookie();
    return noStoreJson({ authenticated: false }, { status: 401 });
  }

  try {
    const notifications = await getNotifications(
      session.moodleToken,
      session.userId,
    );
    return noStoreJson({
      available: true,
      notifications,
      unreadCount: notifications.filter((notification) => !notification.read)
        .length,
    });
  } catch (error) {
    if (
      error instanceof MoodleError &&
      error.code === "FUNCTION_NOT_AVAILABLE"
    ) {
      if (process.env.NODE_ENV === "development") {
        console.warn(
          "[Moodle] feature unavailable message_popup_get_popup_notifications",
        );
      }
      return noStoreJson(
        {
          available: false,
          feature: "notifications",
          notifications: [],
          unreadCount: 0,
        },
        { status: 501 },
      );
    }
    return moodleErrorResponse(error, "authenticated");
  }
}
