import { MoodleError } from "@/lib/moodle/errors";

const DEFAULT_MOODLE_BASE_URL =
  "https://economia-administracion.campusvirtual.ucasal.edu.ar";
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_AI_TIMEOUT_MS = 120_000;
const DEFAULT_AI_MAX_SOURCE_CHARS = 120_000;
const DEFAULT_AI_MAX_CHUNK_CHARS = 12_000;
const DEFAULT_AI_MAX_OUTPUT_TOKENS = 4_000;
const DEFAULT_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

function boundedInteger(
  raw: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  const value = Number(raw);
  return Number.isInteger(value) && value >= minimum && value <= maximum
    ? value
    : fallback;
}

export function getMoodleBaseUrl(): string {
  const configured = process.env.MOODLE_BASE_URL ?? DEFAULT_MOODLE_BASE_URL;

  try {
    const url = new URL(configured);
    if (url.protocol !== "https:" && url.hostname !== "localhost") {
      throw new Error("Moodle must use HTTPS");
    }
    return url.toString().replace(/\/$/u, "");
  } catch {
    throw new MoodleError("CONFIGURATION");
  }
}

export function getMoodleTimeoutMs(): number {
  return boundedInteger(
    process.env.MOODLE_REQUEST_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MS,
    1_000,
    30_000,
  );
}

export function getSessionTtlSeconds(): number {
  return boundedInteger(
    process.env.SESSION_TTL_SECONDS,
    DEFAULT_SESSION_TTL_SECONDS,
    900,
    30 * 24 * 60 * 60,
  );
}

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("SESSION_SECRET is not configured");
  }
  return secret;
}

export function getAiConfig(): {
  enabled: boolean;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  timeoutMs: number;
  maxSourceChars: number;
  maxChunkChars: number;
  maxOutputTokens: number;
} {
  return {
    enabled: process.env.AI_ENABLED === "true",
    baseUrl: process.env.AI_BASE_URL?.trim() || undefined,
    apiKey: process.env.AI_API_KEY?.trim() || undefined,
    model: process.env.AI_MODEL?.trim() || undefined,
    timeoutMs: boundedInteger(
      process.env.AI_TIMEOUT_MS,
      DEFAULT_AI_TIMEOUT_MS,
      5_000,
      120_000,
    ),
    maxSourceChars: boundedInteger(
      process.env.AI_MAX_SOURCE_CHARS,
      DEFAULT_AI_MAX_SOURCE_CHARS,
      10_000,
      200_000,
    ),
    maxChunkChars: boundedInteger(
      process.env.AI_MAX_CHUNK_CHARS,
      DEFAULT_AI_MAX_CHUNK_CHARS,
      2_000,
      20_000,
    ),
    maxOutputTokens: boundedInteger(
      process.env.AI_MAX_OUTPUT_TOKENS,
      DEFAULT_AI_MAX_OUTPUT_TOKENS,
      500,
      8_000,
    ),
  };
}
