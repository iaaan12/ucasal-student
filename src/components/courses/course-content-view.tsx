"use client";

import {
  BookOpen,
  Check,
  ChevronDown,
  Circle,
  CircleHelp,
  ClipboardCheck,
  FileText,
  Folder,
  HelpCircle,
  Link2,
  MessageCircle,
  PlaySquare,
  SquareArrowOutUpRight,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";

import type {
  AcademicEvent,
  CourseSection,
  CourseModule,
  MoodleModuleType,
} from "@/lib/moodle/types";
import type {
  AcademicAssignment,
  AcademicForum,
  AcademicGradeItem,
  AcademicQuiz,
} from "@/lib/moodle/academic-details";
import type { MoodleCapabilityResult } from "@/lib/moodle/capabilities";
import { getCourseAcademicTabs } from "@/lib/moodle/course-tabs";
import { indexCourseContent } from "@/lib/search/search-store";
import { SummaryButton } from "@/components/summaries/summary-button";
import { OfflineFileButton } from "@/components/offline/offline-file-button";
import { getAcademicSnapshot } from "@/lib/storage/academic-store";
import {
  DEFAULT_ACADEMIC_INTERVAL_MS,
  nextBackoffDelay,
} from "@/lib/sync/live-academic-sync";
import { syncCourseAcademicState } from "@/lib/sync/global-academic-sync";
import { ModulePrimaryAction } from "@/components/courses/module-primary-action";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";
import { MoodleHtml } from "@/components/moodle/moodle-html";
import { presentCourse } from "@/lib/academic/course-presentation";

type CourseContentViewProps = {
  courseId: number;
  userId: number;
  courseName: string;
  courseShortName: string;
  moodleUrl: string;
  sections: CourseSection[];
  events?: AcademicEvent[];
  assignments?: AcademicAssignment[];
  quizzes?: AcademicQuiz[];
  forums?: AcademicForum[];
  grades?: AcademicGradeItem[];
  capabilities?: MoodleCapabilityResult[];
};

type ContentTab =
  | "content"
  | "study"
  | "next"
  | "info"
  | "assignments"
  | "quizzes"
  | "forums"
  | "grades";

const CourseStudyCenter = dynamic(
  () => import("@/components/study/course-study-center"),
  {
    loading: () => (
      <p className="course-content-empty">Cargando herramientas de estudio…</p>
    ),
  },
);

const moduleIcon: Record<MoodleModuleType, typeof BookOpen> = {
  resource: FileText,
  page: BookOpen,
  url: Link2,
  folder: Folder,
  label: BookOpen,
  assign: ClipboardCheck,
  quiz: CircleHelp,
  forum: MessageCircle,
  book: BookOpen,
  choice: CircleHelp,
  feedback: MessageCircle,
  lesson: PlaySquare,
  h5pactivity: PlaySquare,
  lti: SquareArrowOutUpRight,
  external: Link2,
  unknown: HelpCircle,
};

const moduleLabel: Record<MoodleModuleType, string> = {
  resource: "Recurso",
  page: "Contenido",
  url: "Enlace",
  folder: "Carpeta",
  label: "Texto",
  assign: "Entrega",
  quiz: "Cuestionario",
  forum: "Foro",
  book: "Libro",
  choice: "Consulta",
  feedback: "Encuesta",
  lesson: "Lección",
  h5pactivity: "Actividad interactiva",
  lti: "Herramienta externa",
  external: "Herramienta externa",
  unknown: "Actividad Moodle",
};

function storageKey(userId: number, courseId: number): string {
  return `ucasal:user:${userId}:course:${courseId}:sections`;
}

function formatFileSize(bytes: number | undefined): string | undefined {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return undefined;
  }

  return new Intl.NumberFormat("es-AR", {
    style: "unit",
    unit: "byte",
    unitDisplay: "narrow",
    maximumFractionDigits: 1,
  }).format(bytes);
}

function safeText(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

function preserveEnrichment(
  nextSections: CourseSection[],
  previousSections: CourseSection[],
): CourseSection[] {
  const previousModules = new Map(
    previousSections.flatMap((section) =>
      section.modules.map((module) => [module.id, module] as const),
    ),
  );
  return nextSections.map((section) => ({
    ...section,
    modules: section.modules.map((module) => {
      const previous = previousModules.get(module.id);
      return previous
        ? {
            ...module,
            ...(previous.openAt ? { openAt: previous.openAt } : {}),
            ...(previous.dueAt ? { dueAt: previous.dueAt } : {}),
            ...(previous.closeAt ? { closeAt: previous.closeAt } : {}),
            ...(previous.grade !== undefined ? { grade: previous.grade } : {}),
            ...(previous.sourceCapabilities
              ? { sourceCapabilities: previous.sourceCapabilities }
              : {}),
          }
        : module;
    }),
  }));
}

function ModuleState({ module }: { module: CourseModule }) {
  if (
    module.completion?.state === "complete" ||
    module.completion?.state === "passed"
  ) {
    return (
      <span
        className="course-module__state course-module__state--complete"
        aria-label="Completado"
      >
        <Check size={16} aria-hidden="true" />
      </span>
    );
  }

  return (
    <span className="course-module__state" aria-hidden="true">
      <Circle size={15} />
    </span>
  );
}

function ModuleRow({
  module,
  userId,
  courseId,
  moodleBaseUrl,
}: {
  module: CourseModule;
  userId: number;
  courseId: number;
  moodleBaseUrl?: string;
}) {
  const Icon = moduleIcon[module.type];
  const label = moduleLabel[module.type];
  const isUnavailable = !module.available;

  if (module.type === "label") {
    return (
      <div
        className="course-module course-module--label"
        id={`module-${module.id}`}
      >
        {module.description ? (
          <MoodleHtml html={module.description} />
        ) : (
          <strong>{module.name}</strong>
        )}
      </div>
    );
  }

  return (
    <article
      className={`course-module${isUnavailable ? " is-unavailable" : ""}`}
      id={`module-${module.id}`}
    >
      <ModuleState module={module} />
      <span className="course-module__icon" aria-hidden="true">
        <Icon size={18} strokeWidth={1.8} />
      </span>
      <div className="course-module__body">
        <div className="course-module__meta">
          <span>{label}</span>
          {!module.available ? <span>Restringida</span> : null}
        </div>
        <strong>{module.name}</strong>
        {module.description ? (
          <MoodleHtml
            html={module.description}
            className="course-module__description"
          />
        ) : null}
        {module.description ||
        module.contents.some((content) => content.content) ? (
          <SummaryButton
            userId={userId}
            title={module.name}
            sources={[
              {
                id: `module:${module.id}`,
                title: module.name,
                text: [
                  module.description ?? "",
                  ...module.contents
                    .filter(
                      (content) =>
                        content.mimeType?.startsWith("text/") ||
                        content.type === "content",
                    )
                    .map((content) => content.content ?? ""),
                ].join(" "),
              },
            ]}
          />
        ) : null}
        {module.contents.length ? (
          <div className="course-module__files">
            {module.contents.map((content) => {
              const size = formatFileSize(content.fileSize);
              return (
                <span
                  className="course-file"
                  key={`${content.index}-${content.filename}`}
                >
                  <FileText size={14} aria-hidden="true" />
                  <span>{content.filename}</span>
                  {size ? <small>{size}</small> : null}
                  {content.downloadPath ? (
                    <span className="course-file__actions">
                      <a
                        href={content.downloadPath}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Abrir ${content.filename}`}
                      >
                        Ver
                      </a>
                      <a
                        href={content.downloadPath}
                        download={content.filename}
                      >
                        Descargar
                      </a>
                      <OfflineFileButton
                        userId={userId}
                        courseId={courseId}
                        moduleId={module.id}
                        contentIndex={content.index}
                        filename={content.filename}
                        mimeType={content.mimeType}
                        downloadPath={content.downloadPath}
                      />
                    </span>
                  ) : null}
                </span>
              );
            })}
          </div>
        ) : null}
        {module.type === "unknown" || module.type === "external" ? (
          <p className="course-module__fallback">
            Esta actividad se abre en el campus.
          </p>
        ) : null}
      </div>
      <ModulePrimaryAction
        module={module}
        courseId={courseId}
        moodleBaseUrl={moodleBaseUrl}
      />
    </article>
  );
}

export function CourseContentView({
  courseId,
  userId,
  courseName,
  courseShortName,
  moodleUrl,
  sections,
  events = [],
  assignments = [],
  quizzes = [],
  forums = [],
  grades = [],
  capabilities = [],
}: CourseContentViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { hiddenCourseIds, loaded: visibilityLoaded } =
    useHiddenCoursePreferences(userId);
  const [currentSections, setCurrentSections] = useState(sections);
  const sectionsRef = useRef(sections);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const inFlight = useRef(false);
  const [activeTab, setActiveTab] = useState<ContentTab>(() =>
    searchParams.get("tab") === "study" ? "study" : "content",
  );
  const [query, setQuery] = useState("");
  const presentation = presentCourse({
    name: courseName,
    shortName: courseShortName,
  });
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(sections.map((section) => [String(section.id), true])),
  );

  useEffect(() => {
    let channel: BroadcastChannel | undefined;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel(`ucasal:user:${userId}:sync`);
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!event.data || typeof event.data !== "object") return;
        const data = event.data as {
          type?: string;
          courseId?: number;
          sections?: CourseSection[];
        };
        if (data.type === "logout") router.replace("/login");
        if (
          data.type === "course-content" &&
          data.courseId === courseId &&
          Array.isArray(data.sections)
        ) {
          const next = preserveEnrichment(data.sections, sectionsRef.current);
          sectionsRef.current = next;
          setCurrentSections(next);
          setUpdatedAt(new Date());
        }
      };
    }

    const refresh = async (): Promise<"success" | "skipped" | "failure"> => {
      if (!visibilityLoaded) return "skipped";
      if (visibilityLoaded && hiddenCourseIds.has(courseId)) return "skipped";
      if (
        inFlight.current ||
        document.visibilityState === "hidden" ||
        !navigator.onLine
      ) {
        return "skipped";
      }
      inFlight.current = true;
      try {
        const result = await syncCourseAcademicState({
          userId,
          courseId,
          courseName,
        });
        if (!result.success)
          throw new Error(result.error ?? "COURSE_CONTENT_UNAVAILABLE");

        const snapshot = await getAcademicSnapshot<CourseSection[]>(
          userId,
          "course-content",
          String(courseId),
        );
        if (snapshot) {
          const next = preserveEnrichment(snapshot, sectionsRef.current);
          sectionsRef.current = next;
          setCurrentSections(next);
          setUpdatedAt(new Date());
        }
        return "success";
      } catch {
        const snapshot = await getAcademicSnapshot<CourseSection[]>(
          userId,
          "course-content",
          String(courseId),
        );
        if (snapshot) {
          const next = preserveEnrichment(snapshot, sectionsRef.current);
          sectionsRef.current = next;
          setCurrentSections(next);
        }
        return "failure";
      } finally {
        inFlight.current = false;
      }
    };

    let pollTimer: number | undefined;
    let failureCount = 0;
    let stopped = false;
    const schedulePoll = (delay: number) => {
      if (stopped) return;
      pollTimer = window.setTimeout(async () => {
        const result = await refresh();
        if (stopped) return;
        if (result === "success") failureCount = 0;
        else if (result === "skipped") {
          schedulePoll(DEFAULT_ACADEMIC_INTERVAL_MS);
          return;
        } else failureCount += 1;
        schedulePoll(
          nextBackoffDelay(failureCount, DEFAULT_ACADEMIC_INTERVAL_MS),
        );
      }, delay);
    };

    const initialFrame = window.requestAnimationFrame(() => {
      void refresh();
      schedulePoll(DEFAULT_ACADEMIC_INTERVAL_MS);
    });
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("online", refreshWhenVisible);
    return () => {
      window.cancelAnimationFrame(initialFrame);
      stopped = true;
      if (pollTimer !== undefined) window.clearTimeout(pollTimer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("online", refreshWhenVisible);
      channel?.close();
    };
  }, [courseId, courseName, hiddenCourseIds, router, userId, visibilityLoaded]);

  useEffect(() => {
    void indexCourseContent({
      userId,
      courseId,
      courseName,
      courseDisplayName: presentation.displayName,
      courseDisplaySubtitle: presentation.displaySubtitle,
      sections: currentSections,
    });
  }, [
    courseId,
    courseName,
    currentSections,
    presentation.displayName,
    presentation.displaySubtitle,
    userId,
  ]);

  useEffect(() => {
    let frame = 0;
    try {
      const stored = localStorage.getItem(storageKey(userId, courseId));
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (parsed && typeof parsed === "object") {
          frame = window.requestAnimationFrame(() => {
            setExpanded((current) => ({ ...current, ...parsed }));
          });
        }
      }
    } catch {
      // Local UI state is optional; a blocked or corrupt storage must not break content.
    }

    return () => window.cancelAnimationFrame(frame);
  }, [courseId, userId]);

  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey(userId, courseId),
        JSON.stringify(expanded),
      );
    } catch {
      // Private browsing and storage quotas are valid environments.
    }
  }, [courseId, expanded, userId]);

  const normalizedQuery = safeText(query).toLocaleLowerCase("es-AR");
  const visibleSections = useMemo(() => {
    if (!normalizedQuery) {
      return currentSections;
    }

    return currentSections
      .map((section) => ({
        ...section,
        modules: section.modules.filter((module) =>
          [section.name, module.name, module.type, module.description]
            .filter(Boolean)
            .some((value) =>
              safeText(value ?? "")
                .toLocaleLowerCase("es-AR")
                .includes(normalizedQuery),
            ),
        ),
      }))
      .filter((section) => section.modules.length > 0);
  }, [currentSections, normalizedQuery]);

  function toggleSection(sectionId: number): void {
    setExpanded((current) => ({
      ...current,
      [String(sectionId)]: !(current[String(sectionId)] ?? true),
    }));
  }

  function academicEmpty(
    title: string,
    description: string,
    functionPrefix: string,
  ) {
    const capability = capabilities.find((item) =>
      item.functionName.startsWith(functionPrefix),
    );
    const fallback =
      capability &&
      ["unsupported", "forbidden", "error"].includes(capability.status)
        ? title === "Notas"
          ? "Las calificaciones oficiales no están disponibles mediante el servicio móvil de este campus."
          : `Esta consulta no está habilitada para esta cuenta. ${title} se consultan en Moodle.`
        : description;
    return (
      <div className="course-tab-empty">
        <CircleHelp size={28} aria-hidden="true" />
        <h2>{title}</h2>
        <p>{fallback}</p>
        <a href={moodleUrl} target="_blank" rel="noopener noreferrer">
          Ver en Moodle <SquareArrowOutUpRight size={15} aria-hidden="true" />
        </a>
      </div>
    );
  }

  const nextAssignment = assignments
    .filter((assignment) => assignment.dueAt)
    .sort((left, right) =>
      (left.dueAt ?? "").localeCompare(right.dueAt ?? ""),
    )[0];
  const nextQuiz = quizzes
    .filter((quiz) => quiz.closeAt || quiz.openAt)
    .sort((left, right) =>
      (left.closeAt ?? left.openAt ?? "").localeCompare(
        right.closeAt ?? right.openAt ?? "",
      ),
    )[0];
  const moduleCount = currentSections.reduce(
    (total, section) => total + section.modules.length,
    0,
  );
  const academicTabs = getCourseAcademicTabs({
    assignmentsCount: assignments.length,
    quizzesCount: quizzes.length,
    forumsCount: forums.length,
    gradesCount: grades.length,
    capabilities,
  });

  return (
    <div className="course-content-view">
      <div
        className="course-content-tabs"
        role="tablist"
        aria-label="Vista de la materia"
      >
        {(
          [
            ["content", "Contenido"],
            ["study", "Estudiar"],
            ["next", "Próximo"],
            ...academicTabs,
            ["info", "Resumen"],
          ] as const
        ).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            className={activeTab === tab ? "is-selected" : undefined}
            onClick={() => setActiveTab(tab)}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="course-content-updated">
        {updatedAt
          ? `Actualizado a las ${new Intl.DateTimeFormat("es-AR", {
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "America/Argentina/Salta",
            }).format(updatedAt)}`
          : "Contenido real de Moodle"}
      </p>

      {activeTab === "content" ? (
        <>
          <label className="search-field course-content-search">
            <span className="sr-only">Buscar dentro de la materia</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar en esta materia"
              type="search"
            />
          </label>

          <div className="course-sections" aria-live="polite">
            {visibleSections.length ? (
              visibleSections.map((section) => {
                const sectionKey = String(section.id);
                const isExpanded = expanded[sectionKey] ?? true;
                return (
                  <section
                    className="course-section"
                    id={`section-${section.id}`}
                    key={sectionKey}
                  >
                    <button
                      className="course-section__heading"
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleSection(section.id)}
                    >
                      <span>
                        <small>Unidad {section.position + 1}</small>
                        <strong>{section.name}</strong>
                      </span>
                      <span className="course-section__count">
                        {section.modules.length}
                        <ChevronDown
                          size={18}
                          aria-hidden="true"
                          className={isExpanded ? "is-expanded" : undefined}
                        />
                      </span>
                    </button>
                    {isExpanded ? (
                      <div className="course-section__body">
                        {section.summary ? (
                          <MoodleHtml
                            html={section.summary}
                            className="course-section__summary"
                          />
                        ) : null}
                        <SummaryButton
                          userId={userId}
                          title={section.name}
                          sources={[
                            {
                              id: `section:${section.id}`,
                              title: section.name,
                              section: section.name,
                              text: [
                                section.summary ?? "",
                                ...section.modules.flatMap((item) => [
                                  item.name,
                                  item.description ?? "",
                                  ...item.contents
                                    .filter(
                                      (content) =>
                                        content.mimeType?.startsWith("text/") ||
                                        content.type === "content",
                                    )
                                    .map((content) => content.content ?? ""),
                                ]),
                              ].join(" "),
                            },
                          ]}
                        />
                        {section.modules.map((module) => (
                          <ModuleRow
                            key={module.id}
                            module={module}
                            userId={userId}
                            courseId={courseId}
                            moodleBaseUrl={moodleUrl}
                          />
                        ))}
                      </div>
                    ) : null}
                  </section>
                );
              })
            ) : (
              <p className="course-content-empty">
                No encontramos elementos que coincidan con tu búsqueda.
              </p>
            )}
          </div>
        </>
      ) : null}

      {activeTab === "next" ? (
        events.length ? (
          <div className="course-upcoming-list">
            <p className="eyebrow">Calendario real de Moodle</p>
            {events.slice(0, 8).map((event) => (
              <article className="course-upcoming-item" key={event.id}>
                <time dateTime={event.startAt}>
                  {new Intl.DateTimeFormat("es-AR", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "America/Argentina/Salta",
                  }).format(new Date(event.startAt))}
                </time>
                <strong>{event.title}</strong>
                <small>{event.type}</small>
              </article>
            ))}
          </div>
        ) : (
          <div className="course-tab-empty">
            <CircleHelp size={28} aria-hidden="true" />
            <h2>Próximas fechas</h2>
            <p>Moodle no devolvió fechas próximas para esta materia.</p>
          </div>
        )
      ) : null}

      {activeTab === "study" ? (
        <CourseStudyCenter
          userId={userId}
          courseId={courseId}
          courseName={courseName}
          sections={currentSections}
        />
      ) : null}

      {activeTab === "assignments" ? (
        assignments.length ? (
          <div className="course-academic-list">
            {assignments.map((assignment) => (
              <article className="course-academic-item" key={assignment.id}>
                <span className="eyebrow">Tarea</span>
                <h2>{assignment.name}</h2>
                {assignment.description ? (
                  <MoodleHtml html={assignment.description} />
                ) : null}
                {assignment.dueAt ? (
                  <small>
                    Entrega:{" "}
                    {new Intl.DateTimeFormat("es-AR", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(assignment.dueAt))}
                  </small>
                ) : (
                  <small>Sin fecha de entrega informada.</small>
                )}
                {(() => {
                  const moduleMatch = currentSections
                    .flatMap((section) => section.modules)
                    .find(
                      (candidate) =>
                        candidate.type === "assign" &&
                        (candidate.instanceId === assignment.id ||
                          candidate.id === assignment.cmid),
                    );
                  return moduleMatch ? (
                    <ModulePrimaryAction
                      module={moduleMatch}
                      courseId={courseId}
                      moodleBaseUrl={moodleUrl}
                    />
                  ) : (
                    <a
                      href={moodleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir en Moodle{" "}
                      <SquareArrowOutUpRight size={15} aria-hidden="true" />
                    </a>
                  );
                })()}
              </article>
            ))}
          </div>
        ) : (
          academicEmpty(
            "Tareas",
            "No hay tareas visibles para esta materia.",
            "mod_assign_get_assignments",
          )
        )
      ) : null}

      {activeTab === "quizzes" ? (
        quizzes.length ? (
          <div className="course-academic-list">
            {quizzes.map((quiz) => (
              <article className="course-academic-item" key={quiz.id}>
                <span className="eyebrow">Evaluación</span>
                <h2>{quiz.name}</h2>
                {quiz.openAt || quiz.closeAt ? (
                  <small>
                    {quiz.openAt
                      ? `Abre ${new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" }).format(new Date(quiz.openAt))}`
                      : ""}
                    {quiz.closeAt
                      ? ` · Cierra ${new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" }).format(new Date(quiz.closeAt))}`
                      : ""}
                  </small>
                ) : (
                  <small>Sin ventana de disponibilidad informada.</small>
                )}
                {(() => {
                  const moduleMatch = currentSections
                    .flatMap((section) => section.modules)
                    .find(
                      (candidate) =>
                        candidate.type === "quiz" &&
                        (candidate.instanceId === quiz.id ||
                          candidate.id === quiz.cmid),
                    );
                  return moduleMatch ? (
                    <ModulePrimaryAction
                      module={moduleMatch}
                      courseId={courseId}
                      moodleBaseUrl={moodleUrl}
                    />
                  ) : (
                    <a
                      href={moodleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir en Moodle{" "}
                      <SquareArrowOutUpRight size={15} aria-hidden="true" />
                    </a>
                  );
                })()}
              </article>
            ))}
          </div>
        ) : (
          academicEmpty(
            "Evaluaciones",
            "No hay evaluaciones visibles para esta materia.",
            "mod_quiz_get_quizzes_by_courses",
          )
        )
      ) : null}

      {activeTab === "forums" ? (
        forums.length ? (
          <div className="course-academic-list">
            {forums.map((forum) => (
              <article className="course-academic-item" key={forum.id}>
                <span className="eyebrow">Foro</span>
                <h2>{forum.name}</h2>
                {forum.description ? (
                  <MoodleHtml html={forum.description} />
                ) : null}
                <small>
                  {forum.discussionCount !== undefined
                    ? `${forum.discussionCount} discusiones`
                    : "Discusiones disponibles en Moodle."}
                </small>
                {(() => {
                  const moduleMatch = currentSections
                    .flatMap((section) => section.modules)
                    .find(
                      (candidate) =>
                        candidate.type === "forum" &&
                        (candidate.instanceId === forum.id ||
                          candidate.id === forum.cmid),
                    );
                  return moduleMatch ? (
                    <ModulePrimaryAction
                      module={moduleMatch}
                      courseId={courseId}
                      moodleBaseUrl={moodleUrl}
                    />
                  ) : (
                    <a
                      href={moodleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir en Moodle{" "}
                      <SquareArrowOutUpRight size={15} aria-hidden="true" />
                    </a>
                  );
                })()}
              </article>
            ))}
          </div>
        ) : (
          academicEmpty(
            "Foros",
            "No hay foros visibles para esta materia.",
            "mod_forum_get_forums_by_courses",
          )
        )
      ) : null}

      {activeTab === "grades" ? (
        grades.length ? (
          <div className="course-academic-list">
            {grades.map((grade) => (
              <article className="course-academic-item" key={String(grade.id)}>
                <span className="eyebrow">Calificación</span>
                <h2>{grade.name}</h2>
                <strong>
                  {grade.grade !== undefined
                    ? `${grade.grade}${grade.gradeMax !== undefined ? ` / ${grade.gradeMax}` : ""}`
                    : "Sin calificación"}
                </strong>
                {grade.feedback ? <p>{grade.feedback}</p> : null}
              </article>
            ))}
          </div>
        ) : (
          academicEmpty(
            "Notas",
            "Todavía no hay calificaciones visibles para esta materia.",
            "gradereport_user_get_grade_items",
          )
        )
      ) : null}

      {activeTab === "info" ? (
        <div className="course-tab-info">
          <p className="eyebrow">Resumen real de Moodle</p>
          <h2>{courseName}</h2>
          <p>{courseShortName}</p>
          <dl className="course-summary-grid">
            <div>
              <dt>Módulos visibles</dt>
              <dd>{moduleCount}</dd>
            </div>
            <div>
              <dt>Próxima fecha</dt>
              <dd>{events[0]?.title ?? "No hay próximas fechas."}</dd>
            </div>
            <div>
              <dt>Próxima entrega</dt>
              <dd>{nextAssignment?.name ?? "No hay entregas con fecha."}</dd>
            </div>
            <div>
              <dt>Próxima evaluación</dt>
              <dd>{nextQuiz?.name ?? "No hay evaluaciones con fecha."}</dd>
            </div>
            <div>
              <dt>Foros visibles</dt>
              <dd>{forums.length}</dd>
            </div>
            <div>
              <dt>Última actualización</dt>
              <dd>
                {updatedAt
                  ? new Intl.DateTimeFormat("es-AR", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(updatedAt)
                  : "Al abrir esta materia"}
              </dd>
            </div>
          </dl>
          <a href={moodleUrl} target="_blank" rel="noopener noreferrer">
            Abrir la materia en Moodle{" "}
            <SquareArrowOutUpRight size={16} aria-hidden="true" />
          </a>
        </div>
      ) : null}
    </div>
  );
}
