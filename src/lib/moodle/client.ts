import type { ZodType } from "zod";

import {
  classifyFetchFailure,
  classifyMoodleException,
  createHttpError,
  createInvalidResponseError,
  isMoodleErrorPayload,
  MoodleError,
  type MoodleRequestContext,
} from "@/lib/moodle/errors";
import { moodleTokenResponseSchema } from "@/lib/moodle/schemas";

type MoodleScalar = string | number | boolean | null | undefined;
export type MoodleParamValue =
  | MoodleScalar
  | readonly MoodleParamValue[]
  | { readonly [key: string]: MoodleParamValue };
export type MoodleParams = Readonly<Record<string, MoodleParamValue>>;

export type MoodleLogEvent = {
  operation: string;
  status: number;
  durationMs: number;
};

type MoodleClientOptions = {
  baseUrl: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
  logger?: (event: MoodleLogEvent) => void;
};

function normalizeBaseUrl(baseUrl: string): string {
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("Unsupported Moodle URL protocol");
    }

    return url.toString().replace(/\/$/u, "");
  } catch {
    throw new MoodleError("CONFIGURATION");
  }
}

function appendParam(
  body: URLSearchParams,
  key: string,
  value: MoodleParamValue,
): void {
  if (value === null || value === undefined) {
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => appendParam(body, `${key}[${index}]`, item));
    return;
  }

  if (typeof value === "object") {
    Object.entries(value).forEach(([nestedKey, nestedValue]) =>
      appendParam(body, `${key}[${nestedKey}]`, nestedValue),
    );
    return;
  }

  body.append(key, String(value));
}

function addParams(body: URLSearchParams, params: MoodleParams): void {
  Object.entries(params).forEach(([key, value]) =>
    appendParam(body, key, value),
  );
}

function defaultLogger(event: MoodleLogEvent): void {
  if (process.env.NODE_ENV === "development") {
    console.info(
      `[Moodle] ${event.operation} ${event.status} ${event.durationMs}ms`,
    );
  }
}

export function createMoodleClient(options: MoodleClientOptions) {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const fetchImpl = options.fetchImpl ?? fetch;
  const logger = options.logger ?? defaultLogger;

  async function requestJson<T>(
    path: string,
    body: URLSearchParams,
    schema: ZodType<T>,
    context: MoodleRequestContext,
    operation: string,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
    const startedAt = Date.now();

    try {
      const response = await fetchImpl(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        cache: "no-store",
        redirect: "manual",
        signal: controller.signal,
      });

      logger({
        operation,
        status: response.status,
        durationMs: Date.now() - startedAt,
      });

      if (!response.ok) {
        throw createHttpError(response.status);
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw createInvalidResponseError();
      }

      if (isMoodleErrorPayload(payload)) {
        throw classifyMoodleException(payload, context);
      }

      const parsed = schema.safeParse(payload);
      if (!parsed.success) {
        const details = parsed.error.issues
          .slice(0, 8)
          .map((issue) => {
            const item = issue as {
              path?: PropertyKey[];
              expected?: string;
              received?: string;
              message?: string;
            };
            const path = (item.path ?? []).map(String).join(".") || "root";
            return `${path}; expected=${item.expected ?? "unknown"}; received=${item.received ?? "unknown"}; message=${item.message ?? "invalid"}`;
          })
          .join(" | ");
        throw createInvalidResponseError(details);
      }

      return parsed.data;
    } catch (error) {
      throw classifyFetchFailure(error);
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    async login(username: string, password: string): Promise<string> {
      const body = new URLSearchParams({
        username,
        password,
        service: "moodle_mobile_app",
      });
      const response = await requestJson(
        "/login/token.php",
        body,
        moodleTokenResponseSchema,
        "login",
        "login/token.php",
      );

      return response.token;
    },

    async call<T>(
      token: string,
      functionName: string,
      params: MoodleParams,
      schema: ZodType<T>,
    ): Promise<T> {
      const body = new URLSearchParams({
        wstoken: token,
        wsfunction: functionName,
        moodlewsrestformat: "json",
      });
      addParams(body, params);

      return requestJson(
        "/webservice/rest/server.php",
        body,
        schema,
        "webservice",
        functionName,
      );
    },
  };
}

export type MoodleClient = ReturnType<typeof createMoodleClient>;
