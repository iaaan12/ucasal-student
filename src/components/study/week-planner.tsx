"use client";

import { Brain, CalendarRange, LoaderCircle } from "lucide-react";
import { useState } from "react";

import { studySourceHash } from "@/lib/ai/saved-study";
import type { WeeklyStudyPlan } from "@/lib/ai/weekly-plan";
import { putAcademicSnapshot } from "@/lib/storage/academic-store";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";

const budgets = [30, 60, 120] as const;

export function WeekPlanner({ userId }: { userId: number }) {
  const [dailyMinutes, setDailyMinutes] =
    useState<(typeof budgets)[number]>(60);
  const [plan, setPlan] = useState<WeeklyStudyPlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { hiddenCourseIds, loaded: visibilityLoaded } =
    useHiddenCoursePreferences(userId);

  async function generate(): Promise<void> {
    if (loading || !visibilityLoaded) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/ai/week", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          dailyMinutes,
          hiddenCourseIds: [...hiddenCourseIds],
        }),
      });
      const payload = (await response.json()) as {
        plan?: WeeklyStudyPlan;
        model?: string;
        error?: string;
      };
      if (!response.ok || !payload.plan) {
        throw new Error(payload.error ?? "AI_UNAVAILABLE");
      }
      setPlan(payload.plan);
      const contentHash = await studySourceHash(
        payload.plan.priorities.map((priority) => ({
          id: priority.pendingIds.join(":"),
          text: priority.reason,
        })),
      );
      await putAcademicSnapshot(userId, "study-plan", {
        userId,
        kind: "study-plan",
        dailyMinutes,
        model: payload.model ?? "configured-model",
        createdAt: Date.now(),
        contentHash,
        plan: payload.plan,
      });
    } catch (generationError) {
      const code =
        generationError instanceof Error
          ? generationError.message
          : "AI_UNAVAILABLE";
      setError(
        code === "NO_PENDING_ITEMS"
          ? "No hay pendientes reales para organizar esta semana."
          : code === "AI_TIMEOUT"
            ? "La respuesta tardó más de dos minutos."
            : "No pudimos preparar la semana en este momento.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="week-planner">
      <section className="week-budget">
        <div>
          <p className="eyebrow">Tiempo disponible</p>
          <h2>¿Cuánto querés estudiar por día?</h2>
          <p>
            Este valor limita cada sesión; no estima cuánto tarda una materia.
          </p>
        </div>
        <div className="week-budget__options">
          {budgets.map((minutes) => (
            <button
              type="button"
              className={dailyMinutes === minutes ? "is-selected" : undefined}
              key={minutes}
              onClick={() => setDailyMinutes(minutes)}
            >
              {minutes < 60 ? "30 min" : `${minutes / 60} h`}
            </button>
          ))}
        </div>
        {error ? (
          <p className="study-error" role="alert">
            {error}
          </p>
        ) : null}
        <button
          className="week-generate"
          type="button"
          disabled={loading || !visibilityLoaded}
          onClick={() => void generate()}
        >
          {!visibilityLoaded ? (
            "Cargando preferencias…"
          ) : loading ? (
            <>
              <LoaderCircle className="spin" size={17} /> Preparando…
            </>
          ) : (
            <>
              <Brain size={17} /> Preparar mi semana
            </>
          )}
        </button>
      </section>

      {plan ? (
        <div className="week-plan-result">
          <section>
            <h2>Prioridades</h2>
            {plan.priorities.map((priority) => (
              <article
                className={`week-priority week-priority--${priority.level}`}
                key={priority.pendingIds.join(":")}
              >
                <span>
                  {priority.level === "high"
                    ? "Prioridad alta"
                    : priority.level === "medium"
                      ? "Prioridad media"
                      : "Prioridad baja"}
                </span>
                <h3>{priority.title}</h3>
                <p>{priority.courseName}</p>
                <small>{priority.reason}</small>
              </article>
            ))}
          </section>
          {plan.sessions.length ? (
            <section>
              <h2>Plan sugerido</h2>
              <div className="week-sessions">
                {plan.sessions.map((session, index) => (
                  <article key={`${session.day}:${index}`}>
                    <CalendarRange size={17} aria-hidden="true" />
                    <div>
                      <strong>{session.day}</strong>
                      <span>{session.focus}</span>
                    </div>
                    <time>{session.durationMinutes} min</time>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
