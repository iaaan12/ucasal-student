const sensitiveMoodleQueryParameters = new Set([
  "token",
  "wstoken",
  "privatetoken",
]);

export type MoodleHrefOptions = {
  baseUrl?: string;
  stripMoodleSecrets?: boolean;
  allowMailto?: boolean;
};

function originOf(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).origin;
  } catch {
    return undefined;
  }
}

/** Resolve a Moodle-provided href without rewriting external URLs. */
export function resolveMoodleHref(
  value: string | undefined,
  options: MoodleHrefOptions = {},
): string | undefined {
  const raw = value?.trim();
  if (!raw || raw.startsWith("//")) return undefined;
  const relative = raw.startsWith("/") || raw.startsWith("#");
  const explicitProtocol = /^[a-z][a-z\d+.-]*:/iu.test(raw);
  if (!options.baseUrl && !relative && !explicitProtocol) return undefined;
  if (relative && !options.baseUrl) return raw;

  try {
    const parsed = new URL(raw, options.baseUrl ?? "https://ucasal.invalid");
    const protocols = options.allowMailto
      ? ["http:", "https:", "mailto:"]
      : ["http:", "https:"];
    if (!protocols.includes(parsed.protocol)) return undefined;

    const baseOrigin = originOf(options.baseUrl);
    if (
      options.stripMoodleSecrets !== false &&
      baseOrigin &&
      parsed.origin === baseOrigin
    ) {
      for (const parameter of sensitiveMoodleQueryParameters) {
        parsed.searchParams.delete(parameter);
      }
    }

    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function isMoodleOriginUrl(
  value: string,
  moodleBaseUrl?: string,
): boolean {
  const href = resolveMoodleHref(value, {
    baseUrl: moodleBaseUrl,
    stripMoodleSecrets: false,
  });
  return Boolean(
    href && moodleBaseUrl && originOf(href) === originOf(moodleBaseUrl),
  );
}

export function isSafeHttpUrl(value: string | undefined): boolean {
  return Boolean(resolveMoodleHref(value, { stripMoodleSecrets: false }));
}
