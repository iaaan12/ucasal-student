import { describe, expect, it } from "vitest";

import {
  SessionError,
  openSessionPayload,
  sealSessionPayload,
  type SessionPayload,
} from "@/lib/auth/session";

const SECRET = "a-production-grade-secret-with-more-than-32-bytes";

const payload: SessionPayload = {
  moodleToken: "moodle-token-value",
  userId: 42,
  issuedAt: 1_800_000_000,
  expiresAt: 1_800_003_600,
};

const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function tamperSegment(
  sealed: string,
  segmentIndex: number,
  byteIndex: number,
): { tampered: string; original: Uint8Array; modified: Uint8Array } {
  const segments = sealed.split(".");
  const original = Uint8Array.from(
    Buffer.from(segments[segmentIndex], "base64url"),
  );
  const modified = Uint8Array.from(original);
  modified[byteIndex] ^= 0x01;
  segments[segmentIndex] = Buffer.from(modified).toString("base64url");

  return { tampered: segments.join("."), original, modified };
}

function nonCanonicalBase64UrlAlias(value: string): string {
  const remainder = value.length % 4;
  if (remainder !== 2 && remainder !== 3) {
    throw new Error("Test fixture does not have implicit Base64URL padding");
  }

  const lastCharacter = value.at(-1);
  if (!lastCharacter) {
    throw new Error("Test fixture is empty");
  }

  const lastIndex = BASE64URL_ALPHABET.indexOf(lastCharacter);
  if (lastIndex < 0) {
    throw new Error("Test fixture is not Base64URL");
  }

  const aliasCharacter = BASE64URL_ALPHABET[lastIndex ^ 0x01];
  return `${value.slice(0, -1)}${aliasCharacter}`;
}

describe("encrypted session", () => {
  it("round-trips a valid minimal payload", async () => {
    const sealed = await sealSessionPayload(payload, SECRET);

    await expect(
      openSessionPayload(sealed, SECRET, payload.issuedAt * 1_000),
    ).resolves.toEqual(payload);
  });

  it("uses a fresh 96-bit IV for every encryption", async () => {
    const first = await sealSessionPayload(payload, SECRET);
    const second = await sealSessionPayload(payload, SECRET);

    expect(first).not.toBe(second);
    expect(Buffer.from(first.split(".")[1], "base64url")).toHaveLength(12);
    expect(Buffer.from(second.split(".")[1], "base64url")).toHaveLength(12);
  });

  it("rejects a ciphertext byte modified after encryption", async () => {
    const sealed = await sealSessionPayload(payload, SECRET);
    // Replacing the final Base64URL character is not a reliable mutation:
    // its low padding bits may be ignored and decode to the original bytes.
    const ciphertext = Buffer.from(sealed.split(".")[2], "base64url");
    const { tampered, original, modified } = tamperSegment(
      sealed,
      2,
      Math.floor(ciphertext.length / 2),
    );

    expect(modified).not.toEqual(original);

    await expect(
      openSessionPayload(tampered, SECRET, payload.issuedAt * 1_000),
    ).rejects.toMatchObject({ code: "INVALID_SESSION" });
  });

  it("rejects an authentication tag byte modified after encryption", async () => {
    const sealed = await sealSessionPayload(payload, SECRET);
    const ciphertext = Buffer.from(sealed.split(".")[2], "base64url");
    const { tampered, original, modified } = tamperSegment(
      sealed,
      2,
      ciphertext.length - 1,
    );

    // Web Crypto serializes AES-GCM ciphertext and its 16-byte tag together.
    expect(modified).not.toEqual(original);

    await expect(
      openSessionPayload(tampered, SECRET, payload.issuedAt * 1_000),
    ).rejects.toMatchObject({ code: "INVALID_SESSION" });
  });

  it("rejects an IV byte modified after encryption", async () => {
    const sealed = await sealSessionPayload(payload, SECRET);
    const iv = Buffer.from(sealed.split(".")[1], "base64url");
    const { tampered, original, modified } = tamperSegment(
      sealed,
      1,
      Math.floor(iv.length / 2),
    );

    expect(modified).not.toEqual(original);

    await expect(
      openSessionPayload(tampered, SECRET, payload.issuedAt * 1_000),
    ).rejects.toMatchObject({ code: "INVALID_SESSION" });
  });

  it("rejects a non-canonical Base64URL alias of the same ciphertext bytes", async () => {
    const sealed = await sealSessionPayload(payload, SECRET);
    const segments = sealed.split(".");
    const originalCiphertext = Buffer.from(segments[2], "base64url");
    const alias = nonCanonicalBase64UrlAlias(segments[2]);
    const aliasedCiphertext = Buffer.from(alias, "base64url");

    expect(aliasedCiphertext).toEqual(originalCiphertext);
    segments[2] = alias;

    await expect(
      openSessionPayload(segments.join("."), SECRET, payload.issuedAt * 1_000),
    ).rejects.toMatchObject({ code: "INVALID_SESSION" });
  });

  it("rejects an expired payload", async () => {
    const sealed = await sealSessionPayload(payload, SECRET);

    await expect(
      openSessionPayload(sealed, SECRET, payload.expiresAt * 1_000),
    ).rejects.toMatchObject({ code: "EXPIRED_SESSION" });
  });

  it("rejects a short or placeholder secret", async () => {
    await expect(sealSessionPayload(payload, "short")).rejects.toMatchObject({
      code: "INVALID_SECRET",
    });
    await expect(
      sealSessionPayload(payload, "replace-with-at-least-32-random-characters"),
    ).rejects.toMatchObject({ code: "INVALID_SECRET" });
  });

  it("reports authentication failure as an invalid session", async () => {
    const sealed = await sealSessionPayload(payload, SECRET);

    await expect(
      openSessionPayload(
        sealed,
        "another-production-secret-with-more-than-32-bytes",
        payload.issuedAt * 1_000,
      ),
    ).rejects.toMatchObject({ code: "INVALID_SESSION" });
  });
});

describe("SessionError", () => {
  it("exposes a stable machine-readable code", () => {
    expect(new SessionError("INVALID_SESSION").code).toBe("INVALID_SESSION");
  });
});
