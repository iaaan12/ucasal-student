"use client";

import { MoreHorizontal, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  hideCourse,
  readHiddenCoursePreferences,
  restoreCourse,
  type HiddenCoursePreference,
} from "@/lib/academic/course-visibility";
import {
  cancelCourseHide,
  confirmCourseHide,
  openCourseHideConfirmation,
  toggleCourseVisibilityMenu,
  type CourseVisibilityMenuState,
} from "@/lib/academic/course-visibility-menu";

export function useHiddenCoursePreferences(userId: number) {
  const [preferences, setPreferences] = useState<HiddenCoursePreference[]>([]);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(() => {
    void readHiddenCoursePreferences(userId).then((next) => {
      setPreferences(next);
      setLoaded(true);
    });
  }, [userId]);

  useEffect(() => {
    reload();
    const channel =
      "BroadcastChannel" in window
        ? new BroadcastChannel(`ucasal:user:${userId}:sync`)
        : null;
    if (channel) {
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!event.data || typeof event.data !== "object") return;
        const data = event.data as { type?: string; userId?: number };
        if (
          data.type === "course-visibility-changed" &&
          (data.userId === undefined || data.userId === userId)
        ) {
          reload();
        }
      };
    }
    const onLocalVisibility = (event: Event) => {
      const data = (event as CustomEvent<{ userId?: number }>).detail;
      if (!data || data.userId === userId) reload();
    };
    window.addEventListener("ucasal-course-visibility", onLocalVisibility);
    return () => {
      window.removeEventListener("ucasal-course-visibility", onLocalVisibility);
      channel?.close();
    };
  }, [reload, userId]);

  const hide = useCallback(
    async (courseId: number) =>
      setPreferences(await hideCourse(userId, courseId)),
    [userId],
  );
  const restore = useCallback(
    async (courseId: number) =>
      setPreferences(await restoreCourse(userId, courseId)),
    [userId],
  );

  const hiddenCourseIds = useMemo(
    () => new Set(preferences.map((preference) => preference.courseId)),
    [preferences],
  );

  return { preferences, hiddenCourseIds, hide, restore, reload, loaded };
}

export function CourseVisibilityMenu({
  userId,
  courseId,
  courseName,
  onHidden,
}: {
  userId: number;
  courseId: number;
  courseName: string;
  onHidden?: () => void;
}) {
  const { hide } = useHiddenCoursePreferences(userId);
  const [menuState, setMenuState] = useState<CourseVisibilityMenuState>({
    open: false,
    confirming: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  const { open, confirming } = menuState;

  useEffect(() => {
    if (!confirming) return;
    cancelButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        event.preventDefault();
        setError(null);
        setMenuState((current) => cancelCourseHide(current));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, confirming]);

  async function confirmHide(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await hide(courseId);
      setMenuState((current) => confirmCourseHide(current));
      onHidden?.();
    } catch {
      setError("No pudimos ocultar la materia. Intentá nuevamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div
        className="course-row__menu"
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="course-row__menu-trigger"
          aria-label={`Acciones de ${courseName}`}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => {
            setError(null);
            setMenuState((current) => toggleCourseVisibilityMenu(current));
          }}
        >
          <MoreHorizontal size={19} aria-hidden="true" />
        </button>
        {open ? (
          <div className="course-row__menu-popover" role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setError(null);
                setMenuState((current) => openCourseHideConfirmation(current));
              }}
            >
              Ocultar materia
            </button>
          </div>
        ) : null}
      </div>
      {confirming && typeof document !== "undefined"
        ? createPortal(
            <div className="course-visibility-overlay">
              <button
                type="button"
                className="course-visibility-overlay__backdrop"
                aria-label="Cerrar confirmación"
                onClick={() => {
                  if (!busy) {
                    setError(null);
                    setMenuState((current) => cancelCourseHide(current));
                  }
                }}
              />
              <div
                className="course-row__confirm course-visibility-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby={`hide-course-title-${courseId}`}
                aria-describedby={`hide-course-description-${courseId}`}
                onClick={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <strong id={`hide-course-title-${courseId}`}>
                  ¿Ocultar {courseName}?
                </strong>
                <span id={`hide-course-description-${courseId}`}>
                  Dejará de aparecer en Inicio, Materias, Pendientes, Novedades
                  y búsquedas. Podés volver a mostrarla cuando quieras.
                </span>
                {error ? (
                  <span role="alert" className="course-row__confirm-error">
                    {error}
                  </span>
                ) : null}
                <span>
                  <button
                    type="button"
                    ref={cancelButtonRef}
                    onClick={() => {
                      if (!busy)
                        setMenuState((current) => cancelCourseHide(current));
                    }}
                    disabled={busy}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => void confirmHide()}
                    disabled={busy}
                  >
                    {busy ? "Ocultando…" : "Ocultar"}
                  </button>
                </span>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export function HiddenCoursesPanel({
  userId,
  courses,
}: {
  userId: number;
  courses: Array<{ id: number; name: string }>;
}) {
  const { preferences, restore } = useHiddenCoursePreferences(userId);
  const hiddenCourses = courses.filter((course) =>
    preferences.some(
      (preference) =>
        preference.userId === userId && preference.courseId === course.id,
    ),
  );

  if (!preferences.length) return null;
  return (
    <section
      className="settings-section"
      aria-labelledby="hidden-courses-title"
    >
      <h2 id="hidden-courses-title">
        Materias ocultas · {hiddenCourses.length}
      </h2>
      <div className="settings-list">
        {hiddenCourses.map((course) => (
          <div className="settings-row" key={course.id}>
            <span>
              <small>{course.name}</small>
              <strong>Oculta en UCASAL Student</strong>
            </span>
            <button type="button" onClick={() => void restore(course.id)}>
              <RotateCcw size={16} aria-hidden="true" /> Mostrar
            </button>
          </div>
        ))}
      </div>
      {hiddenCourses.length === courses.length ? (
        <p className="settings-hint">Todas tus materias están ocultas.</p>
      ) : null}
    </section>
  );
}
