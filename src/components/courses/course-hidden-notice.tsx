"use client";

import { Eye } from "lucide-react";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";

export function CourseHiddenNotice({
  userId,
  courseId,
}: {
  userId: number;
  courseId: number;
}) {
  const { hiddenCourseIds, restore } = useHiddenCoursePreferences(userId);
  if (!hiddenCourseIds.has(courseId)) return null;
  return (
    <div className="course-hidden-notice" role="status">
      <span>Esta materia está oculta en tus vistas principales.</span>
      <button type="button" onClick={() => void restore(courseId)}>
        <Eye size={15} aria-hidden="true" /> Volver a mostrar
      </button>
    </div>
  );
}
