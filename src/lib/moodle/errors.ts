export type MoodleErrorCode =
  | "INVALID_CREDENTIALS"
  | "INVALID_TOKEN"
  | "TIMEOUT"
  | "NETWORK"
  | "HTTP"
  | "MOODLE_EXCEPTION"
  | "INVALID_RESPONSE"
  | "CONFIGURATION"
  | "FUNCTION_NOT_AVAILABLE"
  | "PERMISSION_DENIED"
  | "INVALID_PARAMETER"
  | "SERVER_ERROR"
  | "UNKNOWN";

export type MoodleRequestContext = "login" | "webservice";

export class MoodleError extends Error {
  constructor(
    readonly code: MoodleErrorCode,
    readonly status?: number,
    readonly moodleCode?: string,
    readonly moodleException?: string,
    readonly details?: string,
  ) {
    super(code);
    this.name = "MoodleError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readString(
  value: Record<string, unknown>,
  key: string,
): string | undefined {
  const candidate = value[key];
  return typeof candidate === "string" ? candidate.toLowerCase() : undefined;
}

export function classifyMoodleException(
  payload: unknown,
  context: MoodleRequestContext,
): MoodleError {
  if (!isRecord(payload)) {
    return new MoodleError("INVALID_RESPONSE");
  }

  const errorCode = readString(payload, "errorcode");
  const message = readString(payload, "message");
  const debugInfo = readString(payload, "debuginfo");
  const exception = readString(payload, "exception");
  const hasException = typeof exception === "string";
  const hasLoginError = typeof payload.error === "string";

  if (
    context === "login" &&
    (hasLoginError ||
      errorCode === "invalidlogin" ||
      errorCode === "invalidcredentials" ||
      errorCode === "invaliduser")
  ) {
    return new MoodleError("INVALID_CREDENTIALS");
  }

  if (
    errorCode === "invalidtoken" ||
    errorCode === "tokenexpired" ||
    errorCode === "invalidtokenexpired" ||
    [message, debugInfo].some(
      (detail) =>
        detail?.includes("invalid token - token expired") === true ||
        detail?.includes(
          "invalid session based token - session not found or expired",
        ) === true,
    )
  ) {
    return new MoodleError("INVALID_TOKEN", undefined, errorCode, exception);
  }

  const combinedDetails = [errorCode, message, debugInfo, exception]
    .filter(Boolean)
    .join(" ");
  if (
    errorCode === "unknownfunction" ||
    errorCode === "functionnotavailable" ||
    errorCode === "servicenotavailable" ||
    /(?:unknown|invalid) function|function .* not available|not available in (?:this )?service|does not exist/iu.test(
      combinedDetails,
    )
  ) {
    return new MoodleError(
      "FUNCTION_NOT_AVAILABLE",
      undefined,
      errorCode,
      exception,
    );
  }

  if (
    errorCode === "nopermissions" ||
    errorCode === "permissiondenied" ||
    /(?:not enough|missing|insufficient).*permission|permission denied|access denied/iu.test(
      combinedDetails,
    )
  ) {
    return new MoodleError(
      "PERMISSION_DENIED",
      undefined,
      errorCode,
      exception,
    );
  }

  if (
    errorCode === "invalidparameter" ||
    exception === "invalid_parameter_exception" ||
    /invalid parameter|invalid value/iu.test(combinedDetails)
  ) {
    return new MoodleError(
      "INVALID_PARAMETER",
      undefined,
      errorCode,
      exception,
    );
  }

  if (hasException || errorCode) {
    return new MoodleError("MOODLE_EXCEPTION", undefined, errorCode, exception);
  }

  return new MoodleError("INVALID_RESPONSE");
}

export function classifyFetchFailure(error: unknown): MoodleError {
  if (error instanceof MoodleError) {
    return error;
  }

  if (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  ) {
    return new MoodleError("TIMEOUT");
  }

  return new MoodleError("NETWORK");
}

export function createHttpError(status: number): MoodleError {
  return new MoodleError(status >= 500 ? "SERVER_ERROR" : "HTTP", status);
}

export function createInvalidResponseError(details?: string): MoodleError {
  return new MoodleError(
    "INVALID_RESPONSE",
    undefined,
    undefined,
    undefined,
    details,
  );
}

export function isMoodleErrorPayload(payload: unknown): boolean {
  return (
    isRecord(payload) &&
    (typeof payload.exception === "string" || typeof payload.error === "string")
  );
}
