import { deleteSessionCookie, readSessionCookie } from "@/lib/auth/cookies";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson } from "@/lib/http/responses";
import { getSiteInfo } from "@/lib/moodle/site";

export async function GET(): Promise<Response> {
  const session = await readSessionCookie();
  if (!session) {
    await deleteSessionCookie();
    return noStoreJson({ authenticated: false }, { status: 401 });
  }

  try {
    const user = await getSiteInfo(session.moodleToken);
    return noStoreJson({ authenticated: true, user });
  } catch (error) {
    return moodleErrorResponse(error, "authenticated");
  }
}
