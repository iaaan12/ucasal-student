import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CourseContentView } from "@/components/courses/course-content-view";
import { CourseHiddenNotice } from "@/components/courses/course-hidden-notice";
import { GlassSurface } from "@/components/glass/glass-surface";
import {
  getAcademicOverviewData,
  getDashboardData,
  requireLocalSession,
} from "@/lib/auth/private-data";
import { getCourseContents } from "@/lib/moodle/course-content";
import { getCourseAcademicData } from "@/lib/moodle/course-academic";
import { enrichCourseModules } from "@/lib/moodle/enrichment";
import { MoodleError } from "@/lib/moodle/errors";
import { traceCourseStage } from "@/lib/moodle/development-trace";
import type { CourseSection } from "@/lib/moodle/types";
import type { CourseAcademicData } from "@/lib/moodle/course-academic";

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }, dashboard, academic] = await Promise.all([
    params,
    getDashboardData(),
    getAcademicOverviewData(),
  ]);
  const { courses, user } = dashboard;
  const courseId = Number(id);
  const course = Number.isInteger(courseId)
    ? courses.find((item) => item.id === courseId)
    : undefined;

  if (!course) {
    notFound();
  }

  let sections: CourseSection[] | undefined;
  let academicData: CourseAcademicData | undefined;
  let contentState: "empty" | "feature" | "temporary" = "empty";
  try {
    const session = await requireLocalSession();
    const [contentResult, academicResult] = await Promise.allSettled([
      getCourseContents(session.moodleToken, course.id),
      getCourseAcademicData(session.moodleToken, course.id, session.userId),
    ]);
    if (contentResult.status === "rejected") throw contentResult.reason;
    sections = contentResult.value;
    if (academicResult.status === "fulfilled") {
      academicData = academicResult.value;
      sections = enrichCourseModules({
        courseContents: sections,
        assignments: academicData.assignments,
        quizzes: academicData.quizzes,
        forums: academicData.forums,
        moduleRecords: academicData.moduleRecords,
        capabilities: academicData.capabilities,
      });
      traceCourseStage(
        course.id,
        "enrichment",
        "OK",
        `sections=${sections.length} modules=${sections.reduce((total, section) => total + section.modules.length, 0)}`,
      );
    } else if (
      academicResult.reason instanceof MoodleError &&
      academicResult.reason.code === "INVALID_TOKEN"
    )
      throw academicResult.reason;
  } catch (error) {
    if (error instanceof MoodleError && error.code === "INVALID_TOKEN") {
      redirect("/api/auth/session-expired");
    }
    contentState =
      error instanceof MoodleError &&
      (error.code === "FUNCTION_NOT_AVAILABLE" ||
        error.code === "PERMISSION_DENIED")
        ? "feature"
        : "temporary";
  }

  if (sections?.length) {
    traceCourseStage(
      course.id,
      "render",
      "OK",
      `sections=${sections.length} modules=${sections.reduce((total, section) => total + section.modules.length, 0)}`,
    );
  }

  const progress =
    course.progress === undefined ? undefined : Math.round(course.progress);
  const dateFormat = new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "America/Argentina/Salta",
  });

  return (
    <div className="course-detail page-enter">
      <Link href="/materias" className="back-link">
        <ArrowLeft size={18} aria-hidden="true" />
        Materias
      </Link>

      <header className="course-detail__header">
        <CourseHiddenNotice userId={user.id} courseId={course.id} />
        <p className="eyebrow">{course.shortName}</p>
        <h1>{course.name}</h1>
        {progress !== undefined ? (
          <div className="course-detail__progress">
            <div>
              <span>Progreso informado por Moodle</span>
              <strong className="tabular-number">{progress}%</strong>
            </div>
            <span
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <i style={{ width: `${progress}%` }} />
            </span>
          </div>
        ) : null}
      </header>

      <GlassSurface className="course-detail__summary" elevated>
        <div>
          <p className="eyebrow">Información disponible</p>
          <dl>
            {course.startDate ? (
              <div>
                <dt>Inicio</dt>
                <dd>{dateFormat.format(new Date(course.startDate))}</dd>
              </div>
            ) : null}
            {course.endDate ? (
              <div>
                <dt>Fin</dt>
                <dd>{dateFormat.format(new Date(course.endDate))}</dd>
              </div>
            ) : null}
            {course.categoryId !== undefined ? (
              <div>
                <dt>Categoría Moodle</dt>
                <dd className="tabular-number">{course.categoryId}</dd>
              </div>
            ) : null}
          </dl>
        </div>
        <a
          className="external-campus-link"
          href={course.moodleUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Abrir en Moodle <ExternalLink size={17} aria-hidden="true" />
        </a>
      </GlassSurface>

      {sections?.length ? (
        <CourseContentView
          courseId={course.id}
          userId={user.id}
          courseName={course.name}
          courseShortName={course.shortName}
          moodleUrl={course.moodleUrl}
          sections={sections}
          events={academic.events.filter(
            (event) => event.courseId === course.id,
          )}
          assignments={academicData?.assignments}
          quizzes={academicData?.quizzes}
          forums={academicData?.forums}
          grades={academicData?.grades}
          capabilities={academicData?.capabilities}
        />
      ) : (
        <GlassSurface className="course-feature-fallback">
          <p className="eyebrow">
            {contentState === "feature"
              ? "Función Moodle no disponible"
              : contentState === "temporary"
                ? "Campus temporalmente no disponible"
                : "Contenido vacío"}
          </p>
          <h2>La materia sigue disponible en Moodle.</h2>
          <p>
            {contentState === "temporary"
              ? "No pudimos consultar el contenido en este momento. Podés reintentar desde la materia o continuar en el campus original."
              : "Este servicio todavía no expone el contenido interno para esta cuenta. Podés continuar desde el campus original sin perder la información real de la materia."}
          </p>
          <a
            className="external-campus-link"
            href={course.moodleUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir en Moodle <ExternalLink size={17} aria-hidden="true" />
          </a>
        </GlassSurface>
      )}
    </div>
  );
}
