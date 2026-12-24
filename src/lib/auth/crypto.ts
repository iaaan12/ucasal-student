const TOKEN_VERSION = "v1";
const IV_LENGTH_BYTES = 12;
const MIN_SECRET_BYTES = 32;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const derivationSalt = encoder.encode("ucasal-student/session-salt/v1");
const derivationInfo = encoder.encode("ucasal-student/session-encryption/v1");
const additionalData = encoder.encode(TOKEN_VERSION);

export type CryptoFailure = "INVALID_SECRET" | "AUTHENTICATION_FAILED";

export class SessionCryptoError extends Error {
  constructor(readonly code: CryptoFailure) {
    super(code);
    this.name = "SessionCryptoError";
  }
}

function validateSecret(secret: string): void {
  const bytes = encoder.encode(secret);

  if (
    bytes.byteLength < MIN_SECRET_BYTES ||
    secret === "replace-with-at-least-32-random-characters"
  ) {
    throw new SessionCryptoError("INVALID_SECRET");
  }
}

async function deriveEncryptionKey(secret: string): Promise<CryptoKey> {
  validateSecret(secret);

  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    "HKDF",
    false,
    ["deriveKey"],
  );

  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: derivationSalt,
      info: derivationInfo,
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function toBase64Url(value: Uint8Array): string {
  return Buffer.from(value).toString("base64url");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/u.test(value)) {
    throw new Error("Malformed Base64URL");
  }

  const decoded = Buffer.from(value, "base64url");
  if (decoded.byteLength === 0 || toBase64Url(decoded) !== value) {
    throw new Error("Non-canonical Base64URL");
  }

  return new Uint8Array(
    decoded.buffer.slice(
      decoded.byteOffset,
      decoded.byteOffset + decoded.byteLength,
    ),
  );
}

export async function encryptSessionValue(
  plaintext: string,
  secret: string,
): Promise<string> {
  const key = await deriveEncryptionKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH_BYTES));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData, tagLength: 128 },
    key,
    encoder.encode(plaintext),
  );

  return [
    TOKEN_VERSION,
    toBase64Url(iv),
    toBase64Url(new Uint8Array(ciphertext)),
  ].join(".");
}

export async function decryptSessionValue(
  sealed: string,
  secret: string,
): Promise<string> {
  const key = await deriveEncryptionKey(secret);
  const [version, encodedIv, encodedCiphertext, extra] = sealed.split(".");

  if (
    version !== TOKEN_VERSION ||
    !encodedIv ||
    !encodedCiphertext ||
    extra !== undefined
  ) {
    throw new SessionCryptoError("AUTHENTICATION_FAILED");
  }

  try {
    const iv = fromBase64Url(encodedIv);
    const ciphertext = fromBase64Url(encodedCiphertext);

    if (iv.byteLength !== IV_LENGTH_BYTES || ciphertext.byteLength < 17) {
      throw new Error("Malformed encrypted session");
    }

    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData, tagLength: 128 },
      key,
      ciphertext,
    );

    return decoder.decode(plaintext);
  } catch {
    throw new SessionCryptoError("AUTHENTICATION_FAILED");
  }
}
