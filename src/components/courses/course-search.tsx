"use client";

import { Search, X } from "lucide-react";
import { useDeferredValue, useState } from "react";

import { CourseCard } from "@/components/courses/course-card";
import type { Course } from "@/lib/moodle/types";
import { filterVisibleCourses } from "@/lib/academic/course-visibility";
import { presentCourse } from "@/lib/academic/course-presentation";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";

export function CourseSearch({
  courses,
  userId,
}: {
  courses: Course[];
  userId: number;
}) {
  const { preferences } = useHiddenCoursePreferences(userId);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(
    query.trim().toLocaleLowerCase("es-AR"),
  );
  const activeCourses = filterVisibleCourses(courses, preferences, userId);
  const visibleCourses = deferredQuery
    ? activeCourses.filter((course) => {
        const presentation = presentCourse(course);
        return `${course.name} ${course.shortName} ${presentation.displayName} ${presentation.displaySubtitle ?? ""}`
          .toLocaleLowerCase("es-AR")
          .includes(deferredQuery);
      })
    : activeCourses;

  return (
    <>
      <label className="search-field">
        <Search size={19} aria-hidden="true" />
        <span className="sr-only">Buscar materias</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar materias"
          autoComplete="off"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Limpiar búsqueda"
          >
            <X size={16} />
          </button>
        ) : null}
      </label>

      <div className="course-list" aria-live="polite">
        {visibleCourses.length ? (
          visibleCourses.map((course) => (
            <CourseCard key={course.id} course={course} userId={userId} />
          ))
        ) : (
          <div className="search-empty">
            <Search size={22} aria-hidden="true" />
            <p>No encontramos materias con ese nombre.</p>
          </div>
        )}
      </div>
    </>
  );
}
