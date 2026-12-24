import { ZodError, z } from "zod";

import {
  assertTrustedOrigin,
  readLimitedJson,
  RequestSecurityError,
} from "@/lib/auth/request-security";
import { deleteSessionCookie, readSessionCookie } from "@/lib/auth/cookies";
import { AIProviderError, createAIProvider } from "@/lib/ai/provider";
import { getAiConfig } from "@/lib/config/server";
import { noStoreJson } from "@/lib/http/responses";

export const dynamic = "force-dynamic";

const inputSchema = z.object({ action: z.literal("connection") });

export async function GET(): Promise<Response> {
  if (process.env.NODE_ENV !== "development")
    return new Response(null, { status: 404 });
  const session = await readSessionCookie();
  if (!session) return noStoreJson({ authenticated: false }, { status: 401 });
  const config = getAiConfig();
  return noStoreJson({
    enabled: config.enabled,
    providerConfigured: Boolean(
      config.baseUrl && config.apiKey && config.model,
    ),
    model: config.model ?? null,
    apiKeyConfigured: Boolean(config.apiKey),
  });
}

export async function POST(request: Request): Promise<Response> {
  if (process.env.NODE_ENV !== "development")
    return new Response(null, { status: 404 });
  try {
    assertTrustedOrigin(request);
    const session = await readSessionCookie();
    if (!session) {
      await deleteSessionCookie();
      return noStoreJson({ authenticated: false }, { status: 401 });
    }
    const parsed = inputSchema.parse(await readLimitedJson(request, 2_000));
    if (parsed.action !== "connection")
      return noStoreJson({ error: "INVALID_ACTION" }, { status: 400 });

    let providerMetadata:
      | { status: number; responseCharacters: number; parsed: boolean }
      | undefined;
    const result = await createAIProvider().generateJson(
      {
        systemPrompt:
          "Respondé únicamente JSON válido con una propiedad answer.",
        userPrompt: "Respondé exactamente con: OK",
        maxOutputTokens: 100,
      },
      z.object({ answer: z.string().trim().min(1).max(40) }),
      undefined,
      (metadata) => {
        providerMetadata = metadata;
      },
    );
    return noStoreJson({
      status: "OK",
      response: result.answer,
      providerHttpStatus: providerMetadata?.status ?? null,
      responseCharacters:
        providerMetadata?.responseCharacters ?? result.answer.length,
      parsed: providerMetadata?.parsed ?? true,
    });
  } catch (error) {
    if (error instanceof RequestSecurityError || error instanceof ZodError) {
      return noStoreJson(
        { error: "INVALID_AI_DIAGNOSTIC_INPUT" },
        { status: 400 },
      );
    }
    if (error instanceof AIProviderError) {
      return noStoreJson(
        {
          status: "FAILED",
          error: error.code,
        },
        { status: 502 },
      );
    }
    return noStoreJson(
      { status: "FAILED", error: "AI_DIAGNOSTIC_FAILED" },
      { status: 500 },
    );
  }
}
