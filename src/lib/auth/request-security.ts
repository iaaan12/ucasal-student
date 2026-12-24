export type RequestSecurityFailure =
  "UNTRUSTED_ORIGIN" | "BODY_TOO_LARGE" | "INVALID_JSON";

export class RequestSecurityError extends Error {
  constructor(readonly code: RequestSecurityFailure) {
    super(code);
    this.name = "RequestSecurityError";
  }
}

export function assertTrustedOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");

  if (!origin) {
    if (fetchSite === "cross-site") {
      throw new RequestSecurityError("UNTRUSTED_ORIGIN");
    }
    return;
  }

  try {
    if (new URL(origin).origin !== new URL(request.url).origin) {
      throw new RequestSecurityError("UNTRUSTED_ORIGIN");
    }
  } catch (error) {
    if (error instanceof RequestSecurityError) {
      throw error;
    }
    throw new RequestSecurityError("UNTRUSTED_ORIGIN");
  }
}

export async function readLimitedJson(
  request: Request,
  maxBytes: number,
): Promise<unknown> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new RequestSecurityError("BODY_TOO_LARGE");
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new RequestSecurityError("BODY_TOO_LARGE");
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new RequestSecurityError("INVALID_JSON");
  }
}

type RateLimitOptions = {
  limit: number;
  windowMs: number;
  maxEntries?: number;
};

type RateLimitEntry = {
  count: number;
  windowStartedAt: number;
};

export type RateLimitResult =
  | { allowed: true; retryAfterSeconds: 0 }
  | { allowed: false; retryAfterSeconds: number };

export class InMemoryRateLimiter {
  private readonly entries = new Map<string, RateLimitEntry>();
  private readonly maxEntries: number;

  constructor(private readonly options: RateLimitOptions) {
    this.maxEntries = options.maxEntries ?? 5_000;
  }

  check(key: string, now = Date.now()): RateLimitResult {
    const existing = this.entries.get(key);

    if (!existing || now - existing.windowStartedAt >= this.options.windowMs) {
      this.ensureCapacity(now);
      this.entries.set(key, { count: 1, windowStartedAt: now });
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (existing.count >= this.options.limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil(
            (existing.windowStartedAt + this.options.windowMs - now) / 1_000,
          ),
        ),
      };
    }

    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  private ensureCapacity(now: number): void {
    if (this.entries.size < this.maxEntries) {
      return;
    }

    for (const [key, entry] of this.entries) {
      if (now - entry.windowStartedAt >= this.options.windowMs) {
        this.entries.delete(key);
      }
    }

    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value as string | undefined;
      if (oldestKey) {
        this.entries.delete(oldestKey);
      }
    }
  }
}

export function getClientAddress(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}
