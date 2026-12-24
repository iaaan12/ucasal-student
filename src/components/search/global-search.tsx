"use client";

import {
  BookOpen,
  FileText,
  FolderSearch2,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { readAcademicUpdates } from "@/lib/academic/update-store";
import {
  buildCourseSearchDocuments,
  buildUpdateSearchDocuments,
  mergeSearchDocuments,
  searchDocuments,
  type SearchDocument,
  type SearchDocumentType,
} from "@/lib/search/academic-search";
import { readSearchIndex } from "@/lib/search/search-store";
import { putAcademicSnapshot } from "@/lib/storage/academic-store";
import {
  filterVisibleCourseScoped,
  filterVisibleCourses,
} from "@/lib/academic/course-visibility";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";
import { safeAcademicHref } from "@/lib/academic/routing";
import { presentCourse } from "@/lib/academic/course-presentation";

type SearchCourse = { id: number; name: string; shortName?: string };

const typeLabel: Record<SearchDocumentType, string> = {
  course: "Materia",
  section: "Unidad",
  module: "Actividad",
  file: "Archivo",
  assignment: "Tarea",
  quiz: "Quiz",
  forum: "Foro",
  update: "Novedad",
  summary: "Resumen",
};

const typeIcon: Record<SearchDocumentType, typeof Search> = {
  course: BookOpen,
  section: FolderSearch2,
  module: FolderSearch2,
  file: FileText,
  assignment: FileText,
  quiz: FileText,
  forum: FolderSearch2,
  update: Sparkles,
  summary: Sparkles,
};

export function GlobalSearch({
  userId,
  courses,
}: {
  userId: number;
  courses: SearchCourse[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [documents, setDocuments] = useState<SearchDocument[]>([]);
  const { preferences } = useHiddenCoursePreferences(userId);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    void Promise.all([
      readSearchIndex(userId),
      readAcademicUpdates(userId),
    ]).then(([stored, updates]) => {
      if (!active) return;
      const activeCourses = filterVisibleCourses(courses, preferences, userId);
      const courseDocuments = activeCourses.flatMap((course) =>
        (() => {
          const presentation = presentCourse(course);
          return buildCourseSearchDocuments({
            userId,
            courseId: course.id,
            courseName: course.name,
            courseDisplayName: presentation.displayName,
            courseDisplaySubtitle: presentation.displaySubtitle,
            courseUrl: `/materias/${course.id}`,
            sections: [],
          });
        })(),
      );
      const visibleStored = filterVisibleCourseScoped(
        stored,
        preferences,
        userId,
      );
      const visibleUpdates = filterVisibleCourseScoped(
        updates,
        preferences,
        userId,
      );
      const next = mergeSearchDocuments(
        mergeSearchDocuments(visibleStored, courseDocuments),
        buildUpdateSearchDocuments(userId, visibleUpdates),
      );
      setDocuments(next);
      void putAcademicSnapshot(userId, "search-index", next);
    });
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
    };
  }, [courses, open, preferences, userId]);

  const results = useMemo(
    () => searchDocuments(documents, query, userId),
    [documents, query, userId],
  );

  return (
    <>
      <button
        type="button"
        className="global-search-trigger"
        aria-label="Buscar en UCASAL Student"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Search size={19} aria-hidden="true" />
        <span>Buscar</span>
        <kbd>⌘K</kbd>
      </button>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="search-overlay"
              role="dialog"
              aria-modal="true"
              aria-label="Buscar en UCASAL Student"
            >
              <button
                type="button"
                className="search-overlay__backdrop"
                aria-label="Cerrar búsqueda"
                onClick={() => setOpen(false)}
              />
              <div className="search-spotlight">
                <div className="search-spotlight__field">
                  <Search size={20} aria-hidden="true" />
                  <input
                    ref={inputRef}
                    type="search"
                    value={query}
                    placeholder="Buscar materias, archivos y temas"
                    aria-label="Buscar"
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  <button
                    type="button"
                    aria-label="Cerrar búsqueda"
                    onClick={() => setOpen(false)}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
                <div className="search-results">
                  {!query.trim() ? (
                    <p>Escribí para buscar en el contenido ya cargado.</p>
                  ) : results.length ? (
                    results.map((result) => {
                      const Icon = typeIcon[result.type];
                      const href = safeAcademicHref(result.url);
                      if (!href) return null;
                      return (
                        <a
                          href={href}
                          className="search-result"
                          key={`${result.userId}:${result.id}`}
                          onClick={() => setOpen(false)}
                        >
                          <span
                            className="search-result__icon"
                            aria-hidden="true"
                          >
                            <Icon size={18} />
                          </span>
                          <span className="search-result__body">
                            <strong>{result.title}</strong>
                            <small>
                              {result.subtitle ?? result.courseName}
                            </small>
                          </span>
                          <span className="search-result__type">
                            {typeLabel[result.type]}
                          </span>
                        </a>
                      );
                    })
                  ) : (
                    <p>No encontramos resultados en el contenido disponible.</p>
                  )}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
