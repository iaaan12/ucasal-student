const allowedFilePrefixes = [
  "/pluginfile.php/",
  "/webservice/pluginfile.php/",
  "/tokenpluginfile.php/",
];

export type MoodleFileProxyFailure = "UNSAFE_URL" | "INVALID_REFERENCE";

export type MoodleFileFetchDiagnostics = {
  status: number;
  contentType?: string;
  contentLength?: number;
  bytes: Uint8Array;
  requestedHostname: string;
  redirected: boolean;
  redirectHostname?: string;
};

export class MoodleFileProxyError extends Error {
  constructor(readonly code: MoodleFileProxyFailure) {
    super(code);
    this.name = "MoodleFileProxyError";
  }
}

export function validateMoodleFileUrl(value: string, baseUrl: string): URL {
  let candidate: URL;
  let base: URL;

  try {
    base = new URL(baseUrl);
    candidate = new URL(value, base);
  } catch {
    throw new MoodleFileProxyError("UNSAFE_URL");
  }

  const allowedProtocol = candidate.protocol === base.protocol;
  const allowedOrigin = candidate.origin === base.origin;
  const allowedPath = allowedFilePrefixes.some((prefix) =>
    candidate.pathname.startsWith(prefix),
  );

  if (!allowedProtocol || !allowedOrigin || !allowedPath) {
    throw new MoodleFileProxyError("UNSAFE_URL");
  }

  candidate.hash = "";
  return candidate;
}

export function isSafeMoodleFileUrl(value: string, baseUrl: string): boolean {
  try {
    validateMoodleFileUrl(value, baseUrl);
    return true;
  } catch {
    return false;
  }
}

export function buildMoodleFileRequestUrl(
  fileUrl: string,
  token: string,
  baseUrl: string,
): URL {
  if (!token) {
    throw new MoodleFileProxyError("INVALID_REFERENCE");
  }

  const url = validateMoodleFileUrl(fileUrl, baseUrl);
  url.searchParams.delete("wstoken");
  url.searchParams.delete("privatetoken");
  url.searchParams.set("token", token);
  return url;
}

export async function fetchMoodleFileDiagnostics(input: {
  fileUrl: string;
  token: string;
  baseUrl: string;
  timeoutMs: number;
  maxBytes: number;
}): Promise<MoodleFileFetchDiagnostics> {
  const requestUrl = buildMoodleFileRequestUrl(
    input.fileUrl,
    input.token,
    input.baseUrl,
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs);
  let response: Response;
  try {
    response = await fetch(requestUrl, {
      method: "GET",
      cache: "no-store",
      redirect: "manual",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  const contentLengthHeader = response.headers.get("content-length");
  const contentLength = contentLengthHeader
    ? Number(contentLengthHeader)
    : undefined;
  if (contentLength !== undefined && Number.isFinite(contentLength)) {
    if (contentLength > input.maxBytes) {
      throw new MoodleFileProxyError("INVALID_REFERENCE");
    }
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > input.maxBytes) {
    throw new MoodleFileProxyError("INVALID_REFERENCE");
  }

  const location = response.headers.get("location");
  let redirectHostname: string | undefined;
  if (location) {
    try {
      redirectHostname = new URL(location, requestUrl).hostname;
    } catch {
      redirectHostname = undefined;
    }
  }

  return {
    status: response.status,
    ...(response.headers.get("content-type")
      ? { contentType: response.headers.get("content-type") ?? undefined }
      : {}),
    ...(contentLength !== undefined && Number.isFinite(contentLength)
      ? { contentLength }
      : {}),
    bytes,
    requestedHostname: requestUrl.hostname,
    redirected: response.status >= 300 && response.status < 400,
    ...(redirectHostname ? { redirectHostname } : {}),
  };
}
