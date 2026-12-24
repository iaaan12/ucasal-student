import { describe, expect, it } from "vitest";

import {
  InMemoryRateLimiter,
  RequestSecurityError,
  assertTrustedOrigin,
  readLimitedJson,
} from "@/lib/auth/request-security";

function requestWithHeaders(headers: HeadersInit): Request {
  return new Request("https://student.example.com/api/auth/login", { headers });
}

describe("assertTrustedOrigin", () => {
  it("accepts the same origin", () => {
    expect(() =>
      assertTrustedOrigin(
        requestWithHeaders({ origin: "https://student.example.com" }),
      ),
    ).not.toThrow();
  });

  it("rejects a cross-site origin", () => {
    expect(() =>
      assertTrustedOrigin(
        requestWithHeaders({ origin: "https://evil.example" }),
      ),
    ).toThrowError(RequestSecurityError);
  });
});

describe("readLimitedJson", () => {
  it("reads JSON below the configured byte limit", async () => {
    const request = new Request("https://student.example.com/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "ian", password: "secret" }),
    });

    await expect(readLimitedJson(request, 1_024)).resolves.toEqual({
      username: "ian",
      password: "secret",
    });
  });

  it("rejects a body larger than the configured byte limit", async () => {
    const request = new Request("https://student.example.com/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password: "x".repeat(2_000) }),
    });

    await expect(readLimitedJson(request, 1_024)).rejects.toMatchObject({
      code: "BODY_TOO_LARGE",
    });
  });
});

describe("InMemoryRateLimiter", () => {
  it("blocks attempts beyond the limit and resets after its window", () => {
    const limiter = new InMemoryRateLimiter({ limit: 2, windowMs: 10_000 });

    expect(limiter.check("127.0.0.1", 1_000).allowed).toBe(true);
    expect(limiter.check("127.0.0.1", 2_000).allowed).toBe(true);
    expect(limiter.check("127.0.0.1", 3_000)).toEqual({
      allowed: false,
      retryAfterSeconds: 8,
    });
    expect(limiter.check("127.0.0.1", 11_001).allowed).toBe(true);
  });
});
