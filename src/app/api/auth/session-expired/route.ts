import { deleteSessionCookie } from "@/lib/auth/cookies";
import {
  RequestSecurityError,
  assertTrustedOrigin,
} from "@/lib/auth/request-security";
import { NO_STORE_HEADERS } from "@/lib/http/responses";

export async function GET(request: Request): Promise<Response> {
  try {
    assertTrustedOrigin(request);
  } catch (error) {
    if (error instanceof RequestSecurityError) {
      return new Response(null, { status: 403, headers: NO_STORE_HEADERS });
    }
    throw error;
  }

  await deleteSessionCookie();
  return new Response(null, {
    status: 303,
    headers: {
      ...NO_STORE_HEADERS,
      Location: new URL("/login?expired=1", request.url).toString(),
    },
  });
}
