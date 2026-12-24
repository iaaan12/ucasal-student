import { AIProviderError } from "@/lib/ai/provider";
import { noStoreJson } from "@/lib/http/responses";

const publicCode = {
  DISABLED: "AI_DISABLED",
  CONFIGURATION: "AI_NOT_CONFIGURED",
  TIMEOUT: "AI_TIMEOUT",
  AUTHENTICATION: "AI_INVALID_KEY",
  RATE_LIMIT: "AI_RATE_LIMIT",
  MODEL_UNAVAILABLE: "AI_MODEL_UNAVAILABLE",
  INVALID_RESPONSE: "AI_INVALID_RESPONSE",
  UPSTREAM: "AI_UNAVAILABLE",
} as const;

export function aiProviderErrorResponse(error: AIProviderError): Response {
  const status =
    error.code === "DISABLED" || error.code === "CONFIGURATION"
      ? 503
      : error.code === "TIMEOUT"
        ? 504
        : error.code === "AUTHENTICATION"
          ? 502
          : error.code === "RATE_LIMIT"
            ? 429
            : error.code === "MODEL_UNAVAILABLE"
              ? 503
              : 502;
  return noStoreJson({ error: publicCode[error.code] }, { status });
}
