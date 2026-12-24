import type { CourseSection } from "@/lib/moodle/types";
import type { AcademicUpdate } from "@/lib/academic/updates";

export type SearchDocumentType =
  | "course"
  | "section"
  | "module"
  | "file"
  | "assignment"
  | "quiz"
  | "forum"
  | "update"
  | "summary";

export type SearchDocument = {
  id: string;
  userId: number;
  type: SearchDocumentType;
  title: string;
  subtitle?: string;
  courseId?: number;
  courseName?: string;
  searchableText: string;
  url: string;
};

export function buildSummarySearchDocument(input: {
  id: string;
  userId: number;
  courseId: number;
  courseName: string;
  title: string;
  text: string;
}): SearchDocument {
  return {
    id: `summary:${input.id}`,
    userId: input.userId,
    type: "summary",
    title: input.title,
    subtitle: `${input.courseName} · Resumen guardado`,
    courseId: input.courseId,
    courseName: input.courseName,
    searchableText: `${input.courseName} ${input.title} ${input.text}`,
    url: `/materias/${input.courseId}?tab=study`,
  };
}

type CourseSearchInput = {
  userId: number;
  courseId: number;
  courseName: string;
  courseDisplayName?: string;
  courseDisplaySubtitle?: string;
  courseUrl: string;
  sections: readonly CourseSection[];
};

function plainText(value: string | undefined): string {
  return (value ?? "")
    .replace(/<[^>]*>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es-AR")
    .replace(/\s+/gu, " ")
    .trim();
}

export function buildCourseSearchDocuments(
  input: CourseSearchInput,
): SearchDocument[] {
  const displayName = input.courseDisplayName ?? input.courseName;
  const displaySubtitle = input.courseDisplaySubtitle ?? input.courseName;
  const courseSearchText = `${input.courseName} ${displayName} ${displaySubtitle}`;
  const documents: SearchDocument[] = [
    {
      id: `course:${input.courseId}`,
      userId: input.userId,
      type: "course",
      title: displayName,
      subtitle: displaySubtitle,
      courseId: input.courseId,
      courseName: input.courseName,
      searchableText: courseSearchText,
      url: input.courseUrl,
    },
  ];

  input.sections.forEach((section) => {
    const sectionText = section.modules
      .flatMap((module) => [module.name, plainText(module.description)])
      .join(" ");
    documents.push({
      id: `section:${input.courseId}:${section.id}`,
      userId: input.userId,
      type: "section",
      title: section.name,
      subtitle: displayName,
      courseId: input.courseId,
      courseName: input.courseName,
      searchableText: `${courseSearchText} ${section.name} ${plainText(section.summary)} ${sectionText}`,
      url: `${input.courseUrl}#section-${section.id}`,
    });

    section.modules.forEach((module) => {
      const moduleType: SearchDocumentType =
        module.type === "assign"
          ? "assignment"
          : module.type === "quiz"
            ? "quiz"
            : module.type === "forum"
              ? "forum"
              : "module";
      const moduleText = `${courseSearchText} ${section.name} ${module.name} ${plainText(module.description)} ${module.contents
        .map((content) => `${content.filename} ${plainText(content.content)}`)
        .join(" ")}`;
      documents.push({
        id: `module:${input.courseId}:${module.id}`,
        userId: input.userId,
        type: moduleType,
        title: module.name,
        subtitle: `${displayName} · ${section.name}`,
        courseId: input.courseId,
        courseName: input.courseName,
        searchableText: moduleText,
        url: module.url ?? `${input.courseUrl}#module-${module.id}`,
      });

      module.contents.forEach((content) => {
        documents.push({
          id: `file:${input.courseId}:${module.id}:${content.index}`,
          userId: input.userId,
          type: "file",
          title: content.filename,
          subtitle: `${displayName} · ${section.name}`,
          courseId: input.courseId,
          courseName: input.courseName,
          searchableText: `${moduleText} ${content.filename} ${plainText(content.content)}`,
          url: content.downloadPath ?? `${input.courseUrl}#module-${module.id}`,
        });
      });
    });
  });

  return documents;
}

export function buildUpdateSearchDocuments(
  userId: number,
  updates: readonly AcademicUpdate[],
): SearchDocument[] {
  return updates
    .filter((update) => update.userId === userId)
    .map((update) => ({
      id: `update:${update.id}`,
      userId,
      type: "update" as const,
      title: update.description ?? update.title,
      subtitle: update.courseName ?? "Campus UCASAL",
      ...(update.courseId ? { courseId: update.courseId } : {}),
      ...(update.courseName ? { courseName: update.courseName } : {}),
      searchableText: `${update.title} ${update.description ?? ""} ${update.courseName ?? ""}`,
      url: update.url ?? "/novedades",
    }));
}

export function mergeSearchDocuments(
  existing: readonly SearchDocument[],
  incoming: readonly SearchDocument[],
): SearchDocument[] {
  const byId = new Map(
    existing.map((document) => [`${document.userId}:${document.id}`, document]),
  );
  incoming.forEach((document) => {
    byId.set(`${document.userId}:${document.id}`, document);
  });
  return Array.from(byId.values());
}

export function replaceCourseSearchDocuments(
  existing: readonly SearchDocument[],
  userId: number,
  courseId: number,
  replacement: readonly SearchDocument[],
): SearchDocument[] {
  return [
    ...existing.filter(
      (document) =>
        document.userId !== userId || document.courseId !== courseId,
    ),
    ...replacement,
  ];
}

function documentScore(document: SearchDocument, query: string): number {
  const title = normalizeSearchText(document.title);
  const subtitle = normalizeSearchText(document.subtitle ?? "");
  const course = normalizeSearchText(document.courseName ?? "");
  const body = normalizeSearchText(document.searchableText);
  const words = query.split(" ").filter(Boolean);
  if (!words.length || !words.every((word) => body.includes(word))) return 0;

  let score = 10;
  if (title === query) score += 100;
  else if (title.startsWith(query)) score += 80;
  else if (title.includes(query)) score += 65;
  score += words.filter((word) => title.includes(word)).length * 18;
  score += words.filter((word) => course.includes(word)).length * 9;
  score += words.filter((word) => subtitle.includes(word)).length * 5;
  if (["module", "assignment", "quiz", "forum"].includes(document.type)) {
    score += 4;
  }
  return score;
}

export function searchDocuments(
  documents: readonly SearchDocument[],
  rawQuery: string,
  userId: number,
  limit = 20,
): SearchDocument[] {
  const query = normalizeSearchText(rawQuery);
  if (!query) return [];
  return documents
    .filter((document) => document.userId === userId)
    .map((document) => ({ document, score: documentScore(document, query) }))
    .filter((result) => result.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.document.title.localeCompare(right.document.title, "es-AR"),
    )
    .slice(0, limit)
    .map((result) => result.document);
}
