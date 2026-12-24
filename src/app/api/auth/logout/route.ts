import { deleteSessionCookie } from "@/lib/auth/cookies";
import {
  RequestSecurityError,
  assertTrustedOrigin,
} from "@/lib/auth/request-security";
import { noStoreJson } from "@/lib/http/responses";

export async function POST(request: Request): Promise<Response> {
  try {
    assertTrustedOrigin(request);
  } catch (error) {
    if (error instanceof RequestSecurityError) {
      return noStoreJson({ error: "Solicitud no válida." }, { status: 403 });
    }
    throw error;
  }

  await deleteSessionCookie();
  return noStoreJson({ authenticated: false });
}
