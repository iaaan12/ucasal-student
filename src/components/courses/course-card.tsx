import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import type { Course } from "@/lib/moodle/types";
import { presentCourse } from "@/lib/academic/course-presentation";
import {
  CourseVisibilityMenu,
  useHiddenCoursePreferences,
} from "@/components/courses/course-visibility";

export function CourseCard({
  course,
  userId,
}: {
  course: Course;
  userId: number;
}) {
  const { hiddenCourseIds } = useHiddenCoursePreferences(userId);
  const [hiddenLocally, setHiddenLocally] = useState(false);
  if (hiddenLocally || hiddenCourseIds.has(course.id)) return null;
  const progress =
    course.progress === undefined ? undefined : Math.round(course.progress);
  const presentation = presentCourse(course);

  return (
    <article className={`course-row course-row--${presentation.themeVariant}`}>
      <Link
        href={`/materias/${course.id}`}
        className="course-row__body"
        title={course.name}
      >
        <span className="course-row__short-name">{course.shortName}</span>
        <strong>{presentation.displayName}</strong>
        {presentation.displaySubtitle ? (
          <span className="course-row__subtitle">
            {presentation.displaySubtitle}
          </span>
        ) : null}
        {progress !== undefined ? (
          <span className="course-row__progress-group">
            <span
              className="course-row__progress"
              role="progressbar"
              aria-label={`Progreso de ${course.name}`}
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ width: `${progress}%` }} />
            </span>
            <span className="tabular-number">{progress}%</span>
          </span>
        ) : null}
      </Link>
      <Link
        href={`/materias/${course.id}`}
        className="course-row__arrow"
        aria-label={`Abrir ${presentation.displayName}`}
      >
        <ArrowRight size={19} />
      </Link>
      <CourseVisibilityMenu
        userId={userId}
        courseId={course.id}
        courseName={course.name}
        onHidden={() => setHiddenLocally(true)}
      />
    </article>
  );
}
