import { getMoodleBaseUrl } from "@/lib/config/server";
import type { MoodleClient } from "@/lib/moodle/client";
import { normalizeCourseContents } from "@/lib/moodle/normalizers";
import { getMoodleClient } from "@/lib/moodle/server-client";
import type { CourseSection } from "@/lib/moodle/types";
import { z } from "zod";
import {
  traceCourseFailure,
  traceCourseResponse,
  traceCourseStage,
} from "@/lib/moodle/development-trace";

export async function getRawCourseContents(
  token: string,
  courseId: number,
  client: MoodleClient = getMoodleClient(),
) {
  return client.call(
    token,
    "core_course_get_contents",
    { courseid: courseId },
    z.unknown(),
  );
}

export type RawCourseFile = {
  fileurl: string;
  filename: string;
  mimetype?: string;
};

export type CourseContentInspection = {
  courseId: number;
  sections: CourseSection[];
  rawSections: number;
  rawModules: number;
  apiCourseDetailModules: number;
  normalizedSections: number;
  normalizedModules: number;
  renderedModules: number;
  moduleTypes: Record<string, number>;
  fallbackModules: CourseContentFallbackModule[];
};

export type CourseContentFallbackModule = {
  courseId: number;
  sectionId: number;
  moduleId: number;
  instanceId?: number;
  modname?: string;
  name: string;
  url?: string;
  visible?: unknown;
  availability?: unknown;
  completion?: unknown;
  objectKeys: string[];
  normalizedType: "external" | "unknown";
};

function rawSections(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (
    value &&
    typeof value === "object" &&
    Array.isArray((value as { sections?: unknown }).sections)
  ) {
    return (value as { sections: unknown[] }).sections;
  }
  return [];
}

function moduleCount(sections: readonly unknown[]): number {
  return sections.reduce<number>((total, section) => {
    if (!section || typeof section !== "object") return total;
    const modules = (section as { modules?: unknown }).modules;
    return total + (Array.isArray(modules) ? modules.length : 0);
  }, 0);
}

function rawModuleTypes(sections: readonly unknown[]): Record<string, number> {
  const counts: Record<string, number> = {};
  sections.forEach((section) => {
    if (!section || typeof section !== "object") return;
    const modules = (section as { modules?: unknown }).modules;
    if (!Array.isArray(modules)) return;
    modules.forEach((module) => {
      if (!module || typeof module !== "object") return;
      const type = (module as { modname?: unknown }).modname;
      const key = typeof type === "string" && type ? type : "unknown";
      counts[key] = (counts[key] ?? 0) + 1;
    });
  });
  return counts;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function safeDiagnosticUrl(
  value: unknown,
  baseUrl: string,
): string | undefined {
  if (typeof value !== "string" || !value) return undefined;
  try {
    const url = new URL(value, baseUrl);
    if (!["http:", "https:"].includes(url.protocol)) return undefined;
    ["token", "wstoken", "privatetoken", "moodlewssettingfilter"].forEach(
      (key) => url.searchParams.delete(key),
    );
    return url.toString();
  } catch {
    return undefined;
  }
}

function rawFallbackModules(
  sections: readonly unknown[],
  normalized: readonly CourseSection[],
  courseId: number,
  baseUrl: string,
): CourseContentFallbackModule[] {
  return sections.flatMap((rawSection, sectionIndex) => {
    const section = record(rawSection);
    const rawModules = Array.isArray(section.modules) ? section.modules : [];
    const normalizedModules = normalized[sectionIndex]?.modules ?? [];
    return rawModules.flatMap((rawModule, moduleIndex) => {
      const value = record(rawModule);
      const normalizedModule = normalizedModules[moduleIndex];
      if (
        !normalizedModule ||
        !["external", "unknown"].includes(normalizedModule.type)
      ) {
        return [];
      }
      const normalizedType: "external" | "unknown" =
        normalizedModule.type === "external" ? "external" : "unknown";
      const moduleId = finiteNumber(value.id) ?? normalizedModule.id;
      const sectionId =
        finiteNumber(section.id) ??
        normalized[sectionIndex]?.id ??
        sectionIndex;
      const modname =
        typeof value.modname === "string" && value.modname.trim()
          ? value.modname.trim()
          : undefined;
      return [
        {
          courseId,
          sectionId,
          moduleId,
          ...(finiteNumber(value.instance) !== undefined
            ? { instanceId: finiteNumber(value.instance) }
            : {}),
          ...(modname ? { modname } : {}),
          name:
            typeof value.name === "string" && value.name.trim()
              ? value.name.trim()
              : normalizedModule.name,
          ...(safeDiagnosticUrl(value.url, baseUrl)
            ? { url: safeDiagnosticUrl(value.url, baseUrl) }
            : {}),
          ...(value.visible !== undefined ? { visible: value.visible } : {}),
          ...(value.availability !== undefined ||
          value.uservisible !== undefined
            ? { availability: value.availability ?? value.uservisible }
            : {}),
          ...(value.completiondata !== undefined ||
          value.completion !== undefined
            ? { completion: value.completiondata ?? value.completion }
            : {}),
          objectKeys: Object.keys(value).sort(),
          normalizedType,
        } satisfies CourseContentFallbackModule,
      ];
    });
  });
}

export function findRawCourseFile(
  raw: unknown,
  moduleId: number,
  contentIndex: number,
): RawCourseFile | undefined {
  const sections = Array.isArray(raw)
    ? raw
    : raw &&
        typeof raw === "object" &&
        Array.isArray((raw as { sections?: unknown }).sections)
      ? (raw as { sections: unknown[] }).sections
      : [];
  for (const section of sections) {
    if (!section || typeof section !== "object") continue;
    const modules = (section as { modules?: unknown }).modules;
    if (!Array.isArray(modules)) continue;
    const moduleEntry = modules.find(
      (candidate) =>
        candidate &&
        typeof candidate === "object" &&
        Number((candidate as { id?: unknown }).id) === moduleId,
    );
    if (!moduleEntry || typeof moduleEntry !== "object") continue;
    const contents = (moduleEntry as { contents?: unknown }).contents;
    if (!Array.isArray(contents)) continue;
    const content = contents[contentIndex];
    if (!content || typeof content !== "object") continue;
    const fileurl = (content as { fileurl?: unknown }).fileurl;
    if (typeof fileurl !== "string" || !fileurl) return undefined;
    const filename = (content as { filename?: unknown }).filename;
    const mimetype = (content as { mimetype?: unknown }).mimetype;
    return {
      fileurl,
      filename: typeof filename === "string" && filename ? filename : "Archivo",
      ...(typeof mimetype === "string" ? { mimetype } : {}),
    };
  }
  return undefined;
}

export async function getCourseContents(
  token: string,
  courseId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<CourseSection[]> {
  let raw: unknown;
  try {
    raw = await getRawCourseContents(token, courseId, client);
    traceCourseResponse(courseId, "get_contents", raw);
  } catch (error) {
    traceCourseFailure(courseId, "get_contents", error);
    throw error;
  }

  try {
    const normalized = normalizeCourseContents(
      raw,
      courseId,
      getMoodleBaseUrl(),
    );
    traceCourseStage(
      courseId,
      "normalize",
      "OK",
      `sections=${normalized.length} modules=${normalized.reduce((total, section) => total + section.modules.length, 0)}`,
    );
    return normalized;
  } catch (error) {
    traceCourseFailure(courseId, "normalize", error);
    throw error;
  }
}

export async function inspectCourseContents(
  token: string,
  courseId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<CourseContentInspection> {
  const raw = await getRawCourseContents(token, courseId, client);
  const rawSectionList = rawSections(raw);
  const normalized = normalizeCourseContents(raw, courseId, getMoodleBaseUrl());
  const normalizedModules = moduleCount(normalized);
  return {
    courseId,
    sections: normalized,
    rawSections: rawSectionList.length,
    rawModules: moduleCount(rawSectionList),
    apiCourseDetailModules: normalizedModules,
    normalizedSections: normalized.length,
    normalizedModules,
    renderedModules: normalizedModules,
    moduleTypes: rawModuleTypes(rawSectionList),
    fallbackModules: rawFallbackModules(
      rawSectionList,
      normalized,
      courseId,
      getMoodleBaseUrl(),
    ),
  };
}
