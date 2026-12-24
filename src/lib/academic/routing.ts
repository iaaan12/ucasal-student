import { resolveMoodleHref } from "@/lib/moodle/links";

export type AcademicDestination = {
  href: string;
  target?: "_blank";
  rel?: "noopener noreferrer";
};

export function safeAcademicHref(
  value: string | undefined,
  moodleBaseUrl?: string,
): string | undefined {
  return resolveMoodleHref(value, { baseUrl: moodleBaseUrl });
}

export function resolveAcademicDestination(input: {
  url?: string;
  moodleBaseUrl?: string;
  courseId?: number;
  fallback?: string;
}): AcademicDestination | undefined {
  const href = safeAcademicHref(input.url, input.moodleBaseUrl);
  if (href) {
    return href.startsWith("/")
      ? { href }
      : { href, target: "_blank", rel: "noopener noreferrer" };
  }
  if (input.courseId && input.courseId > 0) {
    return { href: `/materias/${input.courseId}` };
  }
  const fallback = safeAcademicHref(input.fallback, input.moodleBaseUrl);
  return fallback ? { href: fallback } : undefined;
}
