import { describe, expect, it } from "vitest";

import {
  getSessionCookieName,
  getSessionCookieOptions,
} from "@/lib/auth/cookie-config";

describe("session cookie configuration", () => {
  it("uses the __Host- prefix and Secure in production", () => {
    expect(getSessionCookieName(true)).toBe("__Host-ucasal-session");
    expect(getSessionCookieOptions(true, 3_600)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 3_600,
      priority: "high",
    });
    expect(getSessionCookieOptions(true, 3_600)).not.toHaveProperty("domain");
  });

  it("uses a localhost-compatible cookie in development", () => {
    expect(getSessionCookieName(false)).toBe("ucasal-session");
    expect(getSessionCookieOptions(false, 3_600).secure).toBe(false);
  });
});
