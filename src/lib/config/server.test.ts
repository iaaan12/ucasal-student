import { afterEach, describe, expect, it, vi } from "vitest";

import { getAiConfig } from "@/lib/config/server";

describe("server AI limits", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses bounded configurable source, chunk and output limits", () => {
    vi.stubEnv("AI_MAX_SOURCE_CHARS", "90000");
    vi.stubEnv("AI_MAX_CHUNK_CHARS", "10000");
    vi.stubEnv("AI_MAX_OUTPUT_TOKENS", "2500");

    expect(getAiConfig()).toMatchObject({
      maxSourceChars: 90_000,
      maxChunkChars: 10_000,
      maxOutputTokens: 2_500,
    });
  });

  it("falls back when configured limits are unsafe", () => {
    vi.stubEnv("AI_MAX_SOURCE_CHARS", "99999999");
    vi.stubEnv("AI_MAX_CHUNK_CHARS", "1");
    vi.stubEnv("AI_MAX_OUTPUT_TOKENS", "0");

    expect(getAiConfig()).toMatchObject({
      maxSourceChars: 120_000,
      maxChunkChars: 12_000,
      maxOutputTokens: 4_000,
    });
  });
});
