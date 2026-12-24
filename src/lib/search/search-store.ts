import {
  buildCourseSearchDocuments,
  replaceCourseSearchDocuments,
  type SearchDocument,
  buildSummarySearchDocument,
  mergeSearchDocuments,
} from "@/lib/search/academic-search";
import {
  getAcademicSnapshot,
  putAcademicSnapshot,
} from "@/lib/storage/academic-store";
import type { CourseSection } from "@/lib/moodle/types";

export async function readSearchIndex(
  userId: number,
): Promise<SearchDocument[]> {
  return (
    (await getAcademicSnapshot<SearchDocument[]>(userId, "search-index")) ?? []
  );
}

export async function indexSavedSummary(input: {
  id: string;
  userId: number;
  courseId: number;
  courseName: string;
  title: string;
  text: string;
}): Promise<void> {
  const current = await readSearchIndex(input.userId);
  const document = buildSummarySearchDocument(input);
  await putAcademicSnapshot(
    input.userId,
    "search-index",
    mergeSearchDocuments(current, [document]),
  );
}

export async function indexCourseContent(input: {
  userId: number;
  courseId: number;
  courseName: string;
  courseDisplayName?: string;
  courseDisplaySubtitle?: string;
  sections: CourseSection[];
}): Promise<SearchDocument[]> {
  const current = await readSearchIndex(input.userId);
  const documents = buildCourseSearchDocuments({
    userId: input.userId,
    courseId: input.courseId,
    courseName: input.courseName,
    courseDisplayName: input.courseDisplayName,
    courseDisplaySubtitle: input.courseDisplaySubtitle,
    courseUrl: `/materias/${input.courseId}`,
    sections: input.sections,
  });
  const next = replaceCourseSearchDocuments(
    current,
    input.userId,
    input.courseId,
    documents,
  );
  await putAcademicSnapshot(input.userId, "search-index", next);
  return next;
}
