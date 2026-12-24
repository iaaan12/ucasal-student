import type { CourseSection } from "@/lib/moodle/types";
import { createAcademicSourceId } from "@/lib/ai/source-id";

export type StudyMaterialSource = {
  id: string;
  title: string;
  section?: string;
  type: "section" | "module" | "file" | "assignment" | "summary";
  text?: string;
  url?: string;
  textEndpoint?: string;
};

function cleanText(value: string | undefined): string {
  return (value ?? "")
    .replace(/<[^>]*>/gu, " ")
    .replace(/&nbsp;/gu, " ")
    .replace(/&amp;/gu, "&")
    .replace(/\s+/gu, " ")
    .trim();
}

export function buildStudyMaterialSources(
  courseId: number,
  sections: readonly CourseSection[],
): StudyMaterialSource[] {
  const sources: StudyMaterialSource[] = [];
  sections.forEach((section) => {
    const summary = cleanText(section.summary);
    if (summary) {
      sources.push({
        id: createAcademicSourceId({
          type: "section",
          courseId,
          sectionId: section.id,
        }),
        title: section.name,
        type: "section",
        text: summary,
        url: `/materias/${courseId}#section-${section.id}`,
      });
    }

    section.modules.forEach((module) => {
      const moduleText = cleanText(
        [
          module.description ?? "",
          ...module.contents.map((content) => content.content ?? ""),
        ].join(" "),
      );
      if (moduleText) {
        sources.push({
          id: createAcademicSourceId({
            type: module.type === "assign" ? "assignment" : "module",
            courseId,
            moduleId: module.id,
          }),
          title: module.name,
          section: section.name,
          type: module.type === "assign" ? "assignment" : "module",
          text: moduleText,
          url: module.url ?? `/materias/${courseId}#module-${module.id}`,
        });
      }

      module.contents.forEach((content) => {
        const isPdf =
          content.mimeType === "application/pdf" ||
          content.filename.toLocaleLowerCase("es-AR").endsWith(".pdf");
        const text = cleanText(content.content);
        if (!isPdf && !text) return;
        sources.push({
          id: createAcademicSourceId({
            type: "file",
            courseId,
            moduleId: module.id,
            contentIndex: content.index,
          }),
          title: content.filename,
          section: section.name,
          type: "file",
          text: text || undefined,
          ...(content.downloadPath ? { url: content.downloadPath } : {}),
          ...(isPdf && content.downloadPath
            ? { textEndpoint: `${content.downloadPath}/text` }
            : {}),
        });
      });
    });
  });
  return sources;
}
