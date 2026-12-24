import { deleteSessionCookie, readSessionCookie } from "@/lib/auth/cookies";
import {
  RequestSecurityError,
  assertTrustedOrigin,
} from "@/lib/auth/request-security";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson } from "@/lib/http/responses";
import { MoodleError } from "@/lib/moodle/errors";
import { markNotificationRead } from "@/lib/moodle/notifications";

function parseId(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    assertTrustedOrigin(request);
  } catch (error) {
    if (error instanceof RequestSecurityError) {
      return noStoreJson({ error: "Solicitud no válida." }, { status: 403 });
    }
    throw error;
  }

  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (id === undefined) {
    return noStoreJson({ error: "Notificación no válida." }, { status: 400 });
  }

  const session = await readSessionCookie();
  if (!session) {
    await deleteSessionCookie();
    return noStoreJson({ authenticated: false }, { status: 401 });
  }

  try {
    await markNotificationRead(session.moodleToken, id);
    return noStoreJson({ readOnMoodle: true, seenLocally: true });
  } catch (error) {
    if (error instanceof MoodleError && error.code === "MOODLE_EXCEPTION") {
      return noStoreJson(
        {
          readOnMoodle: false,
          seenLocally: true,
          message: "Moodle no permite marcar esta notificación desde la app.",
        },
        { status: 501 },
      );
    }
    return moodleErrorResponse(error, "authenticated");
  }
}
