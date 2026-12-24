export type AcademicSourceType =
  | "pdf"
  | "file"
  | "html"
  | "page"
  | "assignment"
  | "forum"
  | "summary"
  | "section"
  | "module"
  | "other";

export function createAcademicSourceId(input: {
  type: AcademicSourceType;
  courseId: number;
  moduleId?: number;
  contentIndex?: number;
  sectionId?: number;
  hash?: string;
}): string {
  if (input.type === "file" || input.type === "pdf") {
    const modId = input.moduleId ?? 0;
    const idx = input.contentIndex ?? 0;
    return `file:${input.courseId}:${modId}:${idx}`;
  }
  if (
    input.type === "module" ||
    input.type === "assignment" ||
    input.type === "forum"
  ) {
    return `module:${input.courseId}:${input.moduleId ?? 0}`;
  }
  if (input.type === "section") {
    return `section:${input.courseId}:${input.sectionId ?? 0}`;
  }
  if (input.type === "summary") {
    return `summary:${input.courseId}:${input.hash ?? "default"}`;
  }
  return `source:${input.courseId}:${input.type}:${input.moduleId ?? input.sectionId ?? 0}`;
}

export function createAcademicChunkId(
  sourceId: string,
  chunkIndex: number,
): string {
  return `${sourceId}:chunk:${chunkIndex}`;
}
