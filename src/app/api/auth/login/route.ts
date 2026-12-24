import { writeSessionCookie } from "@/lib/auth/cookies";
import {
  getClientAddress,
  InMemoryRateLimiter,
  RequestSecurityError,
  assertTrustedOrigin,
  readLimitedJson,
} from "@/lib/auth/request-security";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson } from "@/lib/http/responses";
import { loginToMoodle } from "@/lib/moodle/auth";
import { loginInputSchema } from "@/lib/validation/login";

const MAX_LOGIN_BODY_BYTES = 8 * 1_024;
const loginLimiter = new InMemoryRateLimiter({
  limit: 8,
  windowMs: 10 * 60 * 1_000,
});

export async function POST(request: Request): Promise<Response> {
  try {
    assertTrustedOrigin(request);
    const rawBody = await readLimitedJson(request, MAX_LOGIN_BODY_BYTES);
    const parsed = loginInputSchema.safeParse(rawBody);

    if (!parsed.success) {
      return noStoreJson(
        { error: "Completá usuario y contraseña correctamente." },
        { status: 400 },
      );
    }

    const rateLimit = loginLimiter.check(getClientAddress(request));
    if (!rateLimit.allowed) {
      return noStoreJson(
        {
          error: "Demasiados intentos. Esperá unos minutos e intentá otra vez.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        },
      );
    }

    const result = await loginToMoodle(parsed.data);
    await writeSessionCookie(result.token, result.user.id);

    return noStoreJson({ authenticated: true, user: result.user });
  } catch (error) {
    if (error instanceof RequestSecurityError) {
      const status = error.code === "BODY_TOO_LARGE" ? 413 : 403;
      return noStoreJson({ error: "Solicitud no válida." }, { status });
    }

    return moodleErrorResponse(error, "login");
  }
}
