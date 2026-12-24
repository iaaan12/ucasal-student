"use client";

import { CourseCard } from "@/components/courses/course-card";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";
import { filterVisibleCourses } from "@/lib/academic/course-visibility";
import type { Course } from "@/lib/moodle/types";
import { EmptyState } from "@/components/ui/empty-state";

export function DashboardCourseList({
  userId,
  courses,
}: {
  userId: number;
  courses: Course[];
}) {
  const { preferences } = useHiddenCoursePreferences(userId);
  const visibleCourses = filterVisibleCourses(courses, preferences, userId);
  if (!visibleCourses.length) {
    return (
      <EmptyState
        title="No hay materias activas"
        description="Podés restaurarlas desde tu perfil cuando quieras."
      />
    );
  }
  return (
    <div className="course-list">
      {visibleCourses.slice(0, 4).map((course) => (
        <CourseCard key={course.id} course={course} userId={userId} />
      ))}
    </div>
  );
}
