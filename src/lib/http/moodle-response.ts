import { deleteSessionCookie } from "@/lib/auth/cookies";
import { noStoreJson } from "@/lib/http/responses";
import { MoodleError } from "@/lib/moodle/errors";

type FailureContext = "login" | "authenticated";

export async function moodleErrorResponse(
  error: unknown,
  context: FailureContext,
): Promise<Response> {
  if (!(error instanceof MoodleError)) {
    return noStoreJson(
      { error: "No pudimos completar la solicitud." },
      { status: 500 },
    );
  }

  if (error.code === "INVALID_TOKEN") {
    await deleteSessionCookie();
    return noStoreJson(
      {
        authenticated: false,
        error: "Tu sesión del campus terminó. Iniciá sesión nuevamente.",
      },
      { status: 401 },
    );
  }

  if (error.code === "INVALID_CREDENTIALS" && context === "login") {
    return noStoreJson(
      { error: "Usuario o contraseña incorrectos." },
      { status: 401 },
    );
  }

  if (error.code === "TIMEOUT") {
    return noStoreJson(
      { error: "El campus tardó demasiado en responder." },
      { status: 504 },
    );
  }

  if (error.code === "FUNCTION_NOT_AVAILABLE") {
    return noStoreJson(
      { available: false, error: "Esta función no está disponible en UCASAL." },
      { status: 501 },
    );
  }

  if (error.code === "PERMISSION_DENIED") {
    return noStoreJson(
      {
        available: false,
        error: "La cuenta no tiene permiso para consultar esta función.",
      },
      { status: 403 },
    );
  }

  if (error.code === "INVALID_PARAMETER") {
    return noStoreJson(
      { error: "La consulta enviada a UCASAL no es válida." },
      { status: 400 },
    );
  }

  if (
    error.code === "NETWORK" ||
    error.code === "HTTP" ||
    error.code === "MOODLE_EXCEPTION" ||
    error.code === "SERVER_ERROR" ||
    error.code === "UNKNOWN"
  ) {
    return noStoreJson(
      { error: "No pudimos conectarnos con UCASAL. Intentá nuevamente." },
      { status: 503 },
    );
  }

  if (error.code === "INVALID_RESPONSE") {
    return noStoreJson(
      { error: "UCASAL respondió de una forma inesperada." },
      { status: 502 },
    );
  }

  return noStoreJson(
    { error: "La aplicación no está configurada correctamente." },
    { status: 500 },
  );
}
