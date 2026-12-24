"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";

import {
  CAPABILITY_STATUS_LABEL,
  type CapabilityCategory,
  type CapabilityStatus,
  type MoodleAuditReport,
  type MoodleCapabilityResult,
} from "@/lib/moodle/capabilities";

const categoryLabels: Record<CapabilityCategory, string> = {
  core: "Core Moodle",
  academic: "Académico",
  modules: "Módulos",
  read: "Lecturas de detalle",
};

const categoryOrder: CapabilityCategory[] = [
  "core",
  "academic",
  "modules",
  "read",
];

/**
 * Keep the server and browser output identical during hydration.
 *
 * `toLocaleString()` without an explicit timezone is environment-dependent:
 * the server uses its own timezone while the browser uses the user's. The
 * diagnostics report is a server snapshot, so format it with the campus
 * timezone on both sides instead.
 */
function formatGeneratedAt(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Fecha no disponible";
  }

  return new Intl.DateTimeFormat("es-AR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Argentina/Salta",
  }).format(date);
}

function statusClass(status: CapabilityStatus): string {
  return `diagnostics-status diagnostics-status--${status.replace("_", "-")}`;
}

function resultDetail(result: MoodleCapabilityResult): string {
  if (result.status === "empty")
    return "La función respondió correctamente, sin elementos visibles.";
  if (result.status === "unsupported")
    return "La función no está expuesta por este servicio Moodle.";
  if (result.status === "forbidden")
    return "La función existe, pero la cuenta no tiene permiso.";
  if (result.status === "not_tested")
    return result.message ?? "Todavía no se pudo probar.";
  return result.message ?? "Consulta completada.";
}

export function MoodleDiagnosticsView({
  initialReport,
}: {
  initialReport: MoodleAuditReport;
}) {
  const [report, setReport] = useState(initialReport);
  const [courseId, setCourseId] = useState<number | "all">(
    initialReport.selectedCourseId ?? "all",
  );
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<{
    startedAt: number;
    finishedAt: number;
    coursesTotal: number;
    coursesSynced: number;
    coursesFailed: number;
    updatesCreated: number;
    trigger: string;
    failures: Array<{ courseId: number; category: string }>;
  } | null>(null);
  const [inspecting, setInspecting] = useState<number | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);

  async function triggerGlobalSync(): Promise<void> {
    setSyncing(true);
    setRequestError(null);
    try {
      const response = await fetch("/api/dev/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
      });
      if (!response.ok) throw new Error("GLOBAL_SYNC_FAILED");
      const payload = await response.json();
      setSyncResult(payload);
    } catch (error) {
      setRequestError(
        error instanceof Error ? error.message : "GLOBAL_SYNC_FAILED",
      );
    } finally {
      setSyncing(false);
    }
  }

  async function retry(): Promise<void> {
    setLoading(true);
    setRequestError(null);
    try {
      const response = await fetch("/api/dev/moodle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(courseId === "all" ? {} : { courseId }),
        cache: "no-store",
      });
      const payload = (await response.json()) as MoodleAuditReport & {
        error?: string;
      };
      if (!response.ok)
        throw new Error(payload.error ?? "No se pudo repetir el diagnóstico.");
      setReport(payload);
    } catch (error) {
      setRequestError(
        error instanceof Error
          ? error.message
          : "No se pudo repetir el diagnóstico.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function inspectCourse(courseId: number): Promise<void> {
    setInspecting(courseId);
    setRequestError(null);
    try {
      const response = await fetch("/api/dev/moodle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, inspect: true }),
        cache: "no-store",
      });
      const payload = (await response.json()) as MoodleAuditReport & {
        error?: string;
      };
      if (!response.ok)
        throw new Error(payload.error ?? "No se pudo inspeccionar la materia.");
      setReport(payload);
      setCourseId(courseId);
    } catch (error) {
      setRequestError(
        error instanceof Error
          ? error.message
          : "No se pudo inspeccionar la materia.",
      );
    } finally {
      setInspecting(null);
    }
  }

  const grouped = categoryOrder
    .map((category) => ({
      category,
      results: report.results.filter((result) => result.category === category),
    }))
    .filter((group) => group.results.length);

  return (
    <div className="page-stack page-enter">
      <p className="eyebrow">Solo development</p>
      <div className="diagnostics-heading">
        <div>
          <h1>Diagnóstico Moodle</h1>
          <p className="diagnostics-note">
            Auditoría de lectura para la cuenta actual. No se ejecutan acciones
            de escritura.
          </p>
        </div>
        <div className="diagnostics-summary__actions">
          <button
            className="glass-button glass-button--neutral"
            type="button"
            onClick={() => void retry()}
            disabled={loading || syncing}
          >
            <RefreshCw
              size={15}
              className={loading ? "diagnostics-spin" : undefined}
            />
            Repetir auditoría
          </button>
          <button
            className="glass-button"
            type="button"
            onClick={() => void triggerGlobalSync()}
            disabled={loading || syncing}
          >
            <RefreshCw
              size={15}
              className={syncing ? "diagnostics-spin" : undefined}
            />
            Ejecutar sincronización global
          </button>
        </div>
        {syncResult ? (
          <div
            className="diagnostics-module-types"
            style={{ marginTop: "1rem" }}
          >
            <span>
              <strong>Trigger</strong> {syncResult.trigger}
            </span>
            <span>
              <strong>Duración</strong>{" "}
              {syncResult.finishedAt - syncResult.startedAt} ms
            </span>
            <span>
              <strong>Total Cursos</strong> {syncResult.coursesTotal}
            </span>
            <span>
              <strong>Sincronizados</strong> {syncResult.coursesSynced}
            </span>
            <span>
              <strong>Fallidos</strong> {syncResult.coursesFailed}
            </span>
            <span>
              <strong>Novedades Creadas</strong> {syncResult.updatesCreated}
            </span>
          </div>
        ) : null}
      </div>

      <div className="diagnostics-toolbar">
        <label>
          <span>Curso de prueba</span>
          <select
            value={courseId}
            onChange={(event) =>
              setCourseId(
                event.target.value === "all"
                  ? "all"
                  : Number(event.target.value),
              )
            }
          >
            <option value="all">Todos los cursos</option>
            {report.courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.name}
              </option>
            ))}
          </select>
        </label>
        <p className="diagnostics-note">
          {report.site.version || report.site.release
            ? `Moodle ${report.site.version ?? ""}${report.site.release ? ` · ${report.site.release}` : ""}`
            : "Versión no informada por Moodle"}
          {" · "}
          {formatGeneratedAt(report.generatedAt)}
        </p>
        <strong
          className={statusClass(
            report.overallStatus === "success"
              ? "supported"
              : report.overallStatus === "partial_success"
                ? "empty"
                : "error",
          )}
        >
          {report.overallStatus === "partial_success"
            ? "PARTIAL SUCCESS"
            : report.overallStatus.toUpperCase()}
        </strong>
      </div>

      {requestError ? (
        <p className="form-error" role="alert">
          {requestError}
        </p>
      ) : null}

      <section className="diagnostics-section">
        <div className="diagnostics-section__heading">
          <h2>Inspector de contenido</h2>
          <span>Comparación development-only</span>
        </div>
        <div className="diagnostics-grid">
          {report.courses.map((course) => (
            <article className="diagnostics-card" key={course.id}>
              <div className="diagnostics-card__top">
                <code>{course.id}</code>
                <strong>{course.name}</strong>
              </div>
              <p>
                Compara la respuesta base de Moodle con la normalización que
                consume UCASAL Student.
              </p>
              <div className="diagnostics-card__actions">
                <button
                  className="glass-button glass-button--neutral"
                  type="button"
                  onClick={() => void inspectCourse(course.id)}
                  disabled={inspecting !== null}
                >
                  {inspecting === course.id
                    ? "Inspeccionando…"
                    : "Inspeccionar contenido"}
                </button>
                <a href={`/materias/${course.id}`}>Abrir en UCASAL Student</a>
              </div>
            </article>
          ))}
        </div>
        {report.inspection ? (
          <div className="diagnostics-module-types">
            <span>
              <strong>Course ID</strong> {report.inspection.courseId}
            </span>
            <span>
              <strong>Secciones raw</strong> {report.inspection.rawSections}
            </span>
            <span>
              <strong>Diagnostic modules</strong> {report.inspection.rawModules}
            </span>
            <span>
              <strong>API course detail</strong>{" "}
              {report.inspection.apiCourseDetailModules}
            </span>
            <span>
              <strong>Normalizados</strong>{" "}
              {report.inspection.normalizedModules}
            </span>
            <span>
              <strong>Renderizados</strong> {report.inspection.renderedModules}
            </span>
            {Object.entries(report.inspection.moduleTypes).map(
              ([type, count]) => (
                <span key={type}>
                  <strong>{type}</strong> {count}
                </span>
              ),
            )}
          </div>
        ) : null}
      </section>

      {grouped.map(({ category, results }) => (
        <section key={category} className="diagnostics-section">
          <div className="diagnostics-section__heading">
            <h2>{categoryLabels[category]}</h2>
            <span>{results.length} funciones</span>
          </div>
          <div className="diagnostics-grid">
            {results.map((result) => (
              <article
                className="diagnostics-card"
                key={`${result.functionName}-${result.courseId ?? "all"}`}
              >
                <div className="diagnostics-card__top">
                  <code>{result.functionName}</code>
                  <strong className={statusClass(result.status)}>
                    {CAPABILITY_STATUS_LABEL[result.status]}
                  </strong>
                </div>
                <p>{resultDetail(result)}</p>
                <small>
                  {result.itemCount !== undefined
                    ? `${result.itemCount} elemento${result.itemCount === 1 ? "" : "s"}`
                    : "Sin conteo"}
                  {result.durationMs !== undefined
                    ? ` · ${result.durationMs} ms`
                    : ""}
                  {result.courseId ? ` · curso ${result.courseId}` : ""}
                </small>
                {result.moodleErrorCode ||
                result.exception ||
                result.httpStatus ? (
                  <small className="diagnostics-card__technical">
                    Código: {result.moodleErrorCode ?? "—"} · Excepción:{" "}
                    {result.exception ?? "—"} · HTTP: {result.httpStatus ?? "—"}
                  </small>
                ) : null}
              </article>
            ))}
          </div>
        </section>
      ))}

      <section className="diagnostics-section">
        <div className="diagnostics-section__heading">
          <h2>Tipos de módulos encontrados</h2>
          <span>
            {report.moduleTypes.reduce((sum, item) => sum + item.count, 0)}{" "}
            módulos
          </span>
        </div>
        {report.moduleTypes.length ? (
          <div className="diagnostics-module-types">
            {report.moduleTypes.map((item) => (
              <span key={item.type}>
                <strong>{item.type}</strong> {item.count}
                {item.names?.length
                  ? ` · ${item.names.slice(0, 3).join(", ")}`
                  : ""}
              </span>
            ))}
          </div>
        ) : (
          <p className="diagnostics-note">
            Todavía no hay módulos visibles para clasificar.
          </p>
        )}
      </section>

      <p className="diagnostics-note">
        No se muestran tokens, cookies, contraseñas ni secretos.
      </p>
    </div>
  );
}
