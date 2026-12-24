import { readSessionCookie } from "@/lib/auth/cookies";
import { getMoodleBaseUrl, getMoodleTimeoutMs } from "@/lib/config/server";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { NO_STORE_HEADERS, noStoreJson } from "@/lib/http/responses";
import { classifyFetchFailure } from "@/lib/moodle/errors";
import { getRawSiteInfo } from "@/lib/moodle/site";

const MAX_AVATAR_BYTES = 5 * 1_024 * 1_024;

export async function GET(): Promise<Response> {
  const session = await readSessionCookie();
  if (!session) {
    return noStoreJson({ authenticated: false }, { status: 401 });
  }

  try {
    const site = await getRawSiteInfo(session.moodleToken);
    if (!site.userpictureurl) {
      return new Response(null, { status: 404, headers: NO_STORE_HEADERS });
    }

    const avatarUrl = new URL(site.userpictureurl);
    if (avatarUrl.origin !== new URL(getMoodleBaseUrl()).origin) {
      return new Response(null, { status: 404, headers: NO_STORE_HEADERS });
    }
    if (!avatarUrl.searchParams.has("token")) {
      avatarUrl.searchParams.set("token", session.moodleToken);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), getMoodleTimeoutMs());
    let response: Response;
    try {
      response = await fetch(avatarUrl, {
        cache: "no-store",
        signal: controller.signal,
      });
    } catch (error) {
      throw classifyFetchFailure(error);
    } finally {
      clearTimeout(timeout);
    }

    const contentType = response.headers.get("content-type") ?? "";
    const declaredLength = Number(response.headers.get("content-length"));
    if (
      !response.ok ||
      !contentType.startsWith("image/") ||
      (Number.isFinite(declaredLength) && declaredLength > MAX_AVATAR_BYTES)
    ) {
      return new Response(null, { status: 404, headers: NO_STORE_HEADERS });
    }

    const body = await response.arrayBuffer();
    if (body.byteLength > MAX_AVATAR_BYTES) {
      return new Response(null, { status: 404, headers: NO_STORE_HEADERS });
    }

    return new Response(body, {
      headers: {
        ...NO_STORE_HEADERS,
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return moodleErrorResponse(error, "authenticated");
  }
}
