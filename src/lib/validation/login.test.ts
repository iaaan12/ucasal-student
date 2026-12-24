import { describe, expect, it } from "vitest";

import { loginInputSchema } from "@/lib/validation/login";

describe("loginInputSchema", () => {
  it("accepts a valid Moodle username and password", () => {
    expect(
      loginInputSchema.parse({ username: "  alumno  ", password: "secreto" }),
    ).toEqual({ username: "alumno", password: "secreto" });
  });

  it("rejects empty credentials", () => {
    expect(
      loginInputSchema.safeParse({ username: "", password: "" }).success,
    ).toBe(false);
  });

  it("rejects oversized credential fields", () => {
    expect(
      loginInputSchema.safeParse({
        username: "u".repeat(255),
        password: "p".repeat(513),
      }).success,
    ).toBe(false);
  });

  it("rejects non-string values", () => {
    expect(
      loginInputSchema.safeParse({ username: 123, password: true }).success,
    ).toBe(false);
  });
});
