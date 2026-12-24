import { z } from "zod";

import {
  decryptSessionValue,
  encryptSessionValue,
  SessionCryptoError,
} from "@/lib/auth/crypto";

const sessionPayloadSchema = z
  .object({
    moodleToken: z.string().min(1).max(2_048),
    userId: z.number().int().positive(),
    issuedAt: z.number().int().nonnegative(),
    expiresAt: z.number().int().positive(),
  })
  .strict()
  .refine((value) => value.expiresAt > value.issuedAt, {
    message: "Session expiration must be after issuance",
  });

export type SessionPayload = z.infer<typeof sessionPayloadSchema>;
export type SessionFailure =
  "INVALID_SECRET" | "INVALID_SESSION" | "EXPIRED_SESSION";

export class SessionError extends Error {
  constructor(readonly code: SessionFailure) {
    super(code);
    this.name = "SessionError";
  }
}

export async function sealSessionPayload(
  payload: SessionPayload,
  secret: string,
): Promise<string> {
  const parsed = sessionPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new SessionError("INVALID_SESSION");
  }

  try {
    return await encryptSessionValue(JSON.stringify(parsed.data), secret);
  } catch (error) {
    if (
      error instanceof SessionCryptoError &&
      error.code === "INVALID_SECRET"
    ) {
      throw new SessionError("INVALID_SECRET");
    }

    throw new SessionError("INVALID_SESSION");
  }
}

export async function openSessionPayload(
  sealed: string,
  secret: string,
  nowMilliseconds = Date.now(),
): Promise<SessionPayload> {
  let raw: string;

  try {
    raw = await decryptSessionValue(sealed, secret);
  } catch (error) {
    if (
      error instanceof SessionCryptoError &&
      error.code === "INVALID_SECRET"
    ) {
      throw new SessionError("INVALID_SECRET");
    }

    throw new SessionError("INVALID_SESSION");
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    throw new SessionError("INVALID_SESSION");
  }

  const parsed = sessionPayloadSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new SessionError("INVALID_SESSION");
  }

  if (parsed.data.expiresAt <= Math.floor(nowMilliseconds / 1_000)) {
    throw new SessionError("EXPIRED_SESSION");
  }

  return parsed.data;
}
