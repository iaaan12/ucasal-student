import { Check, CircleAlert, CircleX, FileText } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { getDashboardData, requireLocalSession } from "@/lib/auth/private-data";
import { MoodleError } from "@/lib/moodle/errors";
import { runCourseQaAudit } from "@/lib/qa/course-qa";

export const dynamic = "force-dynamic";

export default async function CourseQaPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  const session = await requireLocalSession();
  const dashboard = await getDashboardData();
  let report;
  try {
    report = await runCourseQaAudit(
      session.moodleToken,
      session.userId,
      dashboard.courses,
    );
  } catch (error) {
    if (error instanceof MoodleError && error.code === "INVALID_TOKEN") {
      redirect("/api/auth/session-expired");
    }
    throw error;
  }

  return (
    <div className="page-stack dev-qa">
      <header className="page-heading">
        <span className="eyebrow">Development · read only</span>
        <h1>QA global de cursos</h1>
        <p>
          Verifica contenido, normalización, archivos y enriquecimientos sin
          modificar Moodle.
        </p>
      </header>

      <div className="dev-qa__summary" aria-label="Resumen del análisis">
        <strong>{report.total} cursos</strong>
        <span>{report.ok} OK</span>
        <span>{report.partialExpected} parciales esperados</span>
        <span>{report.partial} parciales</span>
        <span>{report.failed} con error</span>
        <span>
          Dead actionable cards:{" "}
          {report.courses.reduce(
            (total, course) => total + course.deadActionableModules.length,
            0,
          )}
        </span>
      </div>

      <div className="dev-qa__courses">
        {report.courses.map((course) => {
          const StatusIcon =
            course.status === "ok"
              ? Check
              : course.status === "partial_expected" ||
                  course.status === "partial"
                ? CircleAlert
                : CircleX;
          return (
            <article className="dev-qa__course" key={course.courseId}>
              <div className="dev-qa__course-heading">
                <StatusIcon aria-hidden="true" size={20} />
                <div>
                  <strong>{course.courseName}</strong>
                  <span>Curso {course.courseId}</span>
                </div>
                <Link href={`/materias/${course.courseId}`}>Abrir</Link>
              </div>
              {course.content ? (
                <div className="dev-qa__metrics">
                  <span>{course.sections} secciones</span>
                  <span>{course.modules} módulos</span>
                  <span>{course.files} archivos</span>
                  <span>{course.assignments} tareas</span>
                  <span>{course.quizzes} quizzes</span>
                  <span>{course.forums} foros</span>
                  {course.expectedFallbacks ? (
                    <span>{course.expectedFallbacks} fallback externo</span>
                  ) : null}
                  {course.unknownModules ? (
                    <span>{course.unknownModules} unknown real</span>
                  ) : null}
                </div>
              ) : (
                <p>No se pudo leer el contenido ({course.errorCode}).</p>
              )}
              <div className="dev-qa__types">
                <FileText size={14} aria-hidden="true" />
                {Object.entries(course.moduleTypes).map(([type, count]) => (
                  <span key={type}>
                    {type} {count}
                  </span>
                ))}
              </div>
              <div className="dev-qa__actions">
                <strong>MODULE ACTION COVERAGE</strong>
                {Object.entries(course.actionCoverage).map(
                  ([type, coverage]) => (
                    <span key={type}>
                      {type}: {coverage.actionable}/{coverage.total} accionables
                    </span>
                  ),
                )}
                <span>
                  Dead actionable cards: {course.deadActionableModules.length}
                </span>
              </div>
              {course.fallbackModules.length ? (
                <div className="dev-qa__fallbacks">
                  <strong>Módulos especiales detectados</strong>
                  {course.fallbackModules.map((module) => (
                    <details key={`${module.courseId}:${module.moduleId}`}>
                      <summary>
                        {module.name} · {module.modname ?? "modname ausente"} ·{" "}
                        {module.normalizedType}
                      </summary>
                      <dl>
                        <div>
                          <dt>courseId</dt>
                          <dd>{module.courseId}</dd>
                        </div>
                        <div>
                          <dt>sectionId</dt>
                          <dd>{module.sectionId}</dd>
                        </div>
                        <div>
                          <dt>cmid / module id</dt>
                          <dd>{module.moduleId}</dd>
                        </div>
                        <div>
                          <dt>instance id</dt>
                          <dd>{module.instanceId ?? "—"}</dd>
                        </div>
                        <div>
                          <dt>modname original</dt>
                          <dd>{module.modname ?? "—"}</dd>
                        </div>
                        <div>
                          <dt>name</dt>
                          <dd>{module.name}</dd>
                        </div>
                        <div>
                          <dt>url</dt>
                          <dd>{module.url ?? "—"}</dd>
                        </div>
                        <div>
                          <dt>visible</dt>
                          <dd>{String(module.visible ?? "—")}</dd>
                        </div>
                        <div>
                          <dt>availability</dt>
                          <dd>{JSON.stringify(module.availability ?? null)}</dd>
                        </div>
                        <div>
                          <dt>completion</dt>
                          <dd>{JSON.stringify(module.completion ?? null)}</dd>
                        </div>
                        <div>
                          <dt>Object.keys</dt>
                          <dd>{module.objectKeys.join(", ")}</dd>
                        </div>
                      </dl>
                    </details>
                  ))}
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}
