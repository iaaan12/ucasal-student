import { MoodleError } from "@/lib/moodle/errors";

function safeDetail(error: unknown): string {
  if (error instanceof MoodleError) {
    return [error.code, error.details].filter(Boolean).join(" ").slice(0, 500);
  }
  if (error instanceof Error) return error.name.slice(0, 120);
  return "UNKNOWN_ERROR";
}

function countModules(value: unknown): number {
  if (!Array.isArray(value)) return 0;
  return value.reduce((total, section) => {
    if (!section || typeof section !== "object") return total;
    const modules = (section as { modules?: unknown }).modules;
    return total + (Array.isArray(modules) ? modules.length : 0);
  }, 0);
}

function responseKeys(value: unknown): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.keys(value as Record<string, unknown>).slice(0, 20);
}

function responseArrayCounts(
  value: unknown,
  path = "root",
  depth = 0,
): string[] {
  if (Array.isArray(value)) {
    const result = [`${path}.length=${value.length}`];
    if (depth < 2) {
      value.slice(0, 10).forEach((item) => {
        result.push(...responseArrayCounts(item, `${path}[]`, depth + 1));
      });
    }
    return result;
  }
  if (!value || typeof value !== "object" || depth > 2) return [];
  return Object.entries(value as Record<string, unknown>).flatMap(
    ([key, child]) => responseArrayCounts(child, `${path}.${key}`, depth + 1),
  );
}

export function traceCourseStage(
  courseId: number,
  stage: string,
  status: "OK" | "FAILED",
  details: string,
): void {
  if (process.env.NODE_ENV !== "development") return;
  console.info(
    `[Course ${courseId}] ${stage} ${status} ${details}`.slice(0, 1_000),
  );
}

export function traceCourseResponse(
  courseId: number,
  stage: string,
  value: unknown,
): void {
  const sections = Array.isArray(value) ? value.length : 0;
  traceCourseStage(
    courseId,
    stage,
    "OK",
    `keys=${responseKeys(value).join(",") || "array"} sections=${sections} modules=${countModules(value)}`,
  );
}

export function traceMoodleResponseShape(
  courseId: number,
  stage: string,
  value: unknown,
): void {
  traceCourseStage(
    courseId,
    `response.${stage}`,
    "OK",
    `keys=${responseKeys(value).join(",") || "array"} ${responseArrayCounts(value).slice(0, 24).join(" ")}`,
  );
}

export function traceCourseFailure(
  courseId: number,
  stage: string,
  error: unknown,
): void {
  traceCourseStage(courseId, stage, "FAILED", safeDetail(error));
}
