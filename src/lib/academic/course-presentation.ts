import type { Course } from "@/lib/moodle/types";

export type CourseThemeVariant =
  | "academic"
  | "math-finance"
  | "economics"
  | "accounting"
  | "law"
  | "administration"
  | "information-systems"
  | "marketing"
  | "technical-english"
  | "theology"
  | "ethics"
  | "tax";

export type CoursePresentation = {
  displayName: string;
  displaySubtitle?: string;
  themeVariant: CourseThemeVariant;
};

type CourseNameInput = Pick<Course, "name"> &
  Partial<Pick<Course, "id" | "shortName">>;

type CoursePresentationOverride = {
  match: RegExp;
  displayName: string;
  themeVariant?: CourseThemeVariant;
};

/**
 * Strong, reviewable exceptions for Moodle names whose useful academic name
 * cannot be inferred safely from separators alone.
 */
export const COURSE_PRESENTATION_OVERRIDES: readonly CoursePresentationOverride[] =
  [
    {
      match: /econom[ií]a\s+i\s*\/\s*microeconom[ií]a/iu,
      displayName: "Microeconomía",
      themeVariant: "economics",
    },
    {
      match: /econom[ií]a\s+ii\s*\/\s*macroeconom[ií]a/iu,
      displayName: "Macroeconomía",
      themeVariant: "economics",
    },
  ];

const minorWords = new Set([
  "a",
  "de",
  "del",
  "e",
  "el",
  "en",
  "la",
  "las",
  "los",
  "para",
  "por",
  "y",
]);

function normalizeSpaces(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

function stripNumericPrefix(value: string): string {
  return value.replace(/^(?:(?:\d{1,4})[-/])+(?=\p{L})/u, "");
}

function cleanSeparators(value: string): string {
  return normalizeSpaces(
    value
      .replace(/^[\s\-–—|:]+|[\s\-–—|:]+$/gu, "")
      .replace(/\s*[-–—|:]\s*/gu, " "),
  );
}

function titleCase(value: string): string {
  return value
    .split(/(\s+)/u)
    .map((token, index) => {
      if (/^\s+$/u.test(token)) return token;
      const lower = token.toLocaleLowerCase("es-AR");
      if (index > 0 && minorWords.has(lower)) return lower;
      if (/^[ivxlcdm]+$/iu.test(token)) return token.toLocaleUpperCase("es-AR");
      return lower.replace(/^\p{L}/u, (letter) =>
        letter.toLocaleUpperCase("es-AR"),
      );
    })
    .join("");
}

function normalizedSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es-AR");
}

function modalityLabel(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = normalizedSearchText(value);
  if (normalized.includes("presencial") && normalized.includes("distancia")) {
    return "Presencial y Distancia";
  }
  if (normalized.includes("presencial")) return "Presencial";
  if (normalized.includes("distancia")) return "Distancia";
  if (normalized.includes("virtual")) return "Virtual";
  return undefined;
}

function detectTheme(value: string): CourseThemeVariant {
  const normalized = normalizedSearchText(value);
  if (normalized.includes("matematica financiera")) return "math-finance";
  if (/(microeconomia|macroeconomia|economia)/u.test(normalized)) {
    return "economics";
  }
  if (/(contabilidad|balance|auditoria)/u.test(normalized)) return "accounting";
  if (normalized.includes("derecho")) return "law";
  if (/(administracion|organizacion|gestion)/u.test(normalized)) {
    return "administration";
  }
  if (
    /(sistemas de informacion|informatica|programacion|tecnologia)/u.test(
      normalized,
    )
  ) {
    return "information-systems";
  }
  if (/(comercializacion|marketing|mercadotecnia)/u.test(normalized)) {
    return "marketing";
  }
  if (normalized.includes("ingles tecnico")) return "technical-english";
  if (normalized.includes("teologia")) return "theology";
  if (/(etica profesional|deontologia)/u.test(normalized)) return "ethics";
  if (/(regimen tributario|tribut|impositivo|impuestos)/u.test(normalized)) {
    return "tax";
  }
  return "academic";
}

function extractPresentationParts(rawName: string): {
  title: string;
  subtitleParts: string[];
} {
  const withoutPrefix = stripNumericPrefix(rawName);
  const semester = withoutPrefix.match(/\b([12])\s*[°º]?\s*semestre\b/iu);
  const commission = withoutPrefix.match(
    /\bcomisi[oó]n\s*(?:n[°ºo.]?\s*)?(\d+)\b(?:\s*\([^)]*\))?/iu,
  );
  const modality = withoutPrefix.match(
    /\b(presencial\s+y\s+distancia|presencial|a\s+distancia|distancia|virtual)\b/iu,
  );

  const title = cleanSeparators(
    withoutPrefix
      .replace(/\(\s*\d{4}(?:\s*[\/-]\s*\d{4})+\s*\)/gu, "")
      .replace(commission?.[0] ?? "", "")
      .replace(/\bturno\s+(?:ma[ñn]ana|tarde|noche)\b/iu, "")
      .replace(semester?.[0] ?? "", "")
      .replace(modality?.[0] ?? "", ""),
  );

  const subtitleParts: string[] = [];
  if (commission?.[1]) subtitleParts.push(`Comisión N° ${commission[1]}`);
  if (semester?.[1]) subtitleParts.push(`${semester[1]}° semestre`);
  const modalityText = modalityLabel(modality?.[0]);
  if (modalityText) subtitleParts.push(modalityText);

  return { title, subtitleParts };
}

export function presentCourse(course: CourseNameInput): CoursePresentation {
  const rawName = normalizeSpaces(course.name);
  const withoutPrefix = stripNumericPrefix(rawName);
  const override = COURSE_PRESENTATION_OVERRIDES.find((candidate) =>
    candidate.match.test(withoutPrefix),
  );
  const parts = extractPresentationParts(rawName);
  const candidateName = override?.displayName ?? titleCase(parts.title);
  const displayName = normalizeSpaces(
    candidateName || course.shortName || rawName,
  );
  const displaySubtitle = parts.subtitleParts.length
    ? parts.subtitleParts.join(" · ")
    : displayName !== rawName
      ? rawName
      : undefined;

  return {
    displayName: displayName || "Materia",
    ...(displaySubtitle ? { displaySubtitle } : {}),
    themeVariant:
      override?.themeVariant ?? detectTheme(`${rawName} ${displayName}`),
  };
}
