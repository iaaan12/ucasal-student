import { cookies } from "next/headers";

import {
  getSessionCookieName,
  getSessionCookieOptions,
} from "@/lib/auth/cookie-config";
import {
  openSessionPayload,
  sealSessionPayload,
  SessionError,
  type SessionPayload,
} from "@/lib/auth/session";
import { getSessionSecret, getSessionTtlSeconds } from "@/lib/config/server";

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

export async function writeSessionCookie(
  moodleToken: string,
  userId: number,
): Promise<void> {
  const now = Math.floor(Date.now() / 1_000);
  const ttl = getSessionTtlSeconds();
  const payload: SessionPayload = {
    moodleToken,
    userId,
    issuedAt: now,
    expiresAt: now + ttl,
  };
  const value = await sealSessionPayload(payload, getSessionSecret());
  const store = await cookies();

  store.set(
    getSessionCookieName(isProduction()),
    value,
    getSessionCookieOptions(isProduction(), ttl),
  );
}

export async function readSessionCookie(): Promise<SessionPayload | null> {
  const store = await cookies();
  const value = store.get(getSessionCookieName(isProduction()))?.value;
  if (!value) {
    return null;
  }

  try {
    return await openSessionPayload(value, getSessionSecret());
  } catch (error) {
    if (error instanceof SessionError && error.code !== "INVALID_SECRET") {
      return null;
    }
    throw error;
  }
}

export async function deleteSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(getSessionCookieName(isProduction()));
}
