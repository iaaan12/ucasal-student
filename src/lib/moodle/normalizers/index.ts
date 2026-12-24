import {
  moodleCourseModuleSchema,
  moodleCourseSectionSchema,
  moodleCourseSchema,
  moodleSiteInfoSchema,
} from "@/lib/moodle/schemas";
import { sanitizeMoodleHtml } from "@/lib/moodle/sanitize-html";
import { resolveMoodleHref } from "@/lib/moodle/links";
import { isSafeMoodleFileUrl } from "@/lib/moodle/files";
import { MoodleError } from "@/lib/moodle/errors";
import { traceCourseStage } from "@/lib/moodle/development-trace";
import type {
  Course,
  CourseModule,
  CourseSection,
  MoodleModuleType,
  ModuleCompletion,
  ModuleContent,
  UserProfile,
} from "@/lib/moodle/types";

function nonEmpty(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized ? normalized : undefined;
}

function moodleTimestamp(value: number | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const date = new Date(value * 1_000);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function safePublicImageUrl(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const url = new URL(value);
  const sensitiveParameters = ["token", "wstoken", "moodlewssettingfilter"];
  if (
    sensitiveParameters.some((parameter) => url.searchParams.has(parameter))
  ) {
    return undefined;
  }

  return url.toString();
}

const knownModuleTypes = new Set<MoodleModuleType>([
  "resource",
  "page",
  "url",
  "folder",
  "label",
  "assign",
  "quiz",
  "forum",
  "book",
  "choice",
  "feedback",
  "lesson",
  "h5pactivity",
  "lti",
]);

function normalizeModuleType(value: string | undefined): MoodleModuleType {
  if (!value) return "unknown";
  return knownModuleTypes.has(value as MoodleModuleType)
    ? (value as MoodleModuleType)
    : "external";
}

function safeMoodleUrl(
  value: string | undefined,
  baseUrl: string,
): string | undefined {
  if (!value) {
    return undefined;
  }

  return resolveMoodleHref(value, { baseUrl });
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function numericValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (value === 1 || value === "1" || value === "true") return true;
  if (value === 0 || value === "0" || value === "false") return false;
  return fallback;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function issuePath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((result, part) => {
    if (typeof part === "number") return `${result}[${part}]`;
    const key = String(part);
    return result ? `${result}.${key}` : key;
  }, "");
}

function schemaIssueSummary(error: { issues: readonly unknown[] }): string {
  return error.issues
    .slice(0, 8)
    .map((rawIssue) => {
      const issue = rawIssue as {
        path?: readonly PropertyKey[];
        expected?: string;
        received?: string;
        message?: string;
      };
      return `path=${issuePath(issue.path ?? []) || "root"}; expected=${issue.expected ?? "unknown"}; received=${issue.received ?? "unknown"}; message=${issue.message ?? "invalid"}`;
    })
    .join(" | ");
}

function fallbackModuleContents(
  rawContents: unknown,
  courseId: number,
  moduleId: number,
  baseUrl: string,
): ModuleContent[] {
  if (!Array.isArray(rawContents)) return [];
  return rawContents.map((rawContent, index) => {
    const content = asRecord(rawContent);
    const fileUrl = safeMoodleUrl(stringValue(content.fileurl), baseUrl);
    const proxyableFileUrl =
      fileUrl && isSafeMoodleFileUrl(fileUrl, baseUrl) ? fileUrl : undefined;
    const modifiedAt = moodleTimestamp(numericValue(content.timemodified));
    return {
      index,
      type: stringValue(content.type) ?? "file",
      filename: stringValue(content.filename) ?? "Archivo sin nombre",
      ...(stringValue(content.filepath)
        ? { filepath: stringValue(content.filepath) }
        : {}),
      ...(numericValue(content.filesize) !== undefined
        ? { fileSize: numericValue(content.filesize) }
        : {}),
      ...(stringValue(content.mimetype)
        ? { mimeType: stringValue(content.mimetype) }
        : {}),
      ...(stringValue(content.content)
        ? {
            content: sanitizeMoodleHtml(
              stringValue(content.content) ?? "",
              baseUrl,
            ),
          }
        : {}),
      ...(modifiedAt ? { modifiedAt } : {}),
      ...(proxyableFileUrl
        ? { downloadPath: `/api/files/${courseId}/${moduleId}/${index}` }
        : {}),
    };
  });
}

function fallbackModule(
  raw: unknown,
  courseId: number,
  sectionId: number,
  moduleIndex: number,
  baseUrl: string,
): CourseModule {
  const value = asRecord(raw);
  const id = numericValue(value.id) ?? sectionId * 1_000 + moduleIndex + 1;
  const description = stringValue(value.description);
  const url = safeMoodleUrl(stringValue(value.url), baseUrl);
  return {
    id,
    ...(numericValue(value.instance) !== undefined
      ? { instanceId: numericValue(value.instance) }
      : {}),
    name: stringValue(value.name) ?? "Actividad Moodle",
    ...(description
      ? { description: sanitizeMoodleHtml(description, baseUrl) }
      : {}),
    type: normalizeModuleType(stringValue(value.modname)),
    ...(stringValue(value.modname)
      ? { sourceModName: stringValue(value.modname) }
      : {}),
    ...(url ? { url } : {}),
    visible: booleanValue(value.visible, true),
    available: booleanValue(value.uservisible, true),
    contents: fallbackModuleContents(value.contents, courseId, id, baseUrl),
  };
}

function normalizeModuleCompletion(raw: {
  completion?: number;
  completiondata?: { state?: number; timecompleted?: number };
}): ModuleCompletion | undefined {
  if (raw.completion === undefined && raw.completiondata === undefined) {
    return undefined;
  }

  const tracking =
    raw.completion === 1
      ? "manual"
      : raw.completion === 2
        ? "automatic"
        : "none";
  const state =
    raw.completiondata?.state === 2
      ? "passed"
      : raw.completiondata?.state === 3
        ? "failed"
        : raw.completiondata?.state === 1
          ? "complete"
          : "incomplete";
  const completedAt = moodleTimestamp(raw.completiondata?.timecompleted);

  return {
    tracking,
    state,
    ...(completedAt ? { completedAt } : {}),
  };
}

function normalizeModuleContents(
  rawContents:
    | Array<{
        type?: string;
        filename?: string;
        filepath?: string;
        filesize?: number;
        fileurl?: string;
        content?: string;
        timemodified?: number;
        mimetype?: string;
      }>
    | null
    | undefined,
  courseId: number,
  moduleId: number,
  baseUrl: string,
): ModuleContent[] {
  return (rawContents ?? []).map((content, index) => {
    const fileUrl = safeMoodleUrl(content.fileurl, baseUrl);
    const proxyableFileUrl =
      fileUrl && isSafeMoodleFileUrl(fileUrl, baseUrl) ? fileUrl : undefined;
    const modifiedAt = moodleTimestamp(content.timemodified);
    return {
      index,
      type: nonEmpty(content.type) ?? "file",
      filename: nonEmpty(content.filename) ?? "Archivo sin nombre",
      ...(nonEmpty(content.filepath)
        ? { filepath: nonEmpty(content.filepath) }
        : {}),
      ...(content.filesize !== undefined ? { fileSize: content.filesize } : {}),
      ...(nonEmpty(content.mimetype)
        ? { mimeType: nonEmpty(content.mimetype) }
        : {}),
      ...(content.content
        ? { content: sanitizeMoodleHtml(content.content, baseUrl) }
        : {}),
      ...(modifiedAt ? { modifiedAt } : {}),
      ...(proxyableFileUrl
        ? { downloadPath: `/api/files/${courseId}/${moduleId}/${index}` }
        : {}),
    };
  });
}

export function normalizeCourseContents(
  raw: unknown,
  courseId: number,
  baseUrl: string,
): CourseSection[] {
  const sections = Array.isArray(raw)
    ? raw
    : asRecord(raw).sections && Array.isArray(asRecord(raw).sections)
      ? (asRecord(raw).sections as unknown[])
      : undefined;
  if (!sections) {
    throw new MoodleError(
      "INVALID_RESPONSE",
      undefined,
      undefined,
      undefined,
      "core_course_get_contents root must be an array",
    );
  }

  return sections.map((rawSection, index) => {
    const parsedSection = moodleCourseSectionSchema.safeParse(rawSection);
    if (!parsedSection.success) {
      traceCourseStage(
        courseId,
        "schema.section",
        "FAILED",
        schemaIssueSummary(parsedSection.error),
      );
    }
    const sectionValue = parsedSection.success
      ? parsedSection.data
      : asRecord(rawSection);
    const sectionId = numericValue(sectionValue.id) ?? index;
    const position = numericValue(sectionValue.section) ?? index;
    const rawModules = Array.isArray(sectionValue.modules)
      ? sectionValue.modules
      : Array.isArray(asRecord(rawSection).modules)
        ? (asRecord(rawSection).modules as unknown[])
        : [];
    const modules: CourseModule[] = rawModules.map((rawModule, moduleIndex) => {
      const parsedModule = moodleCourseModuleSchema.safeParse(rawModule);
      if (!parsedModule.success) {
        traceCourseStage(
          courseId,
          `schema.sections[${index}].modules[${moduleIndex}]`,
          "FAILED",
          schemaIssueSummary(parsedModule.error),
        );
        return fallbackModule(
          rawModule,
          courseId,
          sectionId,
          moduleIndex,
          baseUrl,
        );
      }
      const moduleEntry = parsedModule.data;
      const name = nonEmpty(moduleEntry.name) ?? "Actividad sin título";
      const description = moduleEntry.description
        ? sanitizeMoodleHtml(moduleEntry.description, baseUrl)
        : undefined;
      const completion = normalizeModuleCompletion(moduleEntry);
      return {
        id: moduleEntry.id,
        ...(moduleEntry.instance !== undefined
          ? { instanceId: moduleEntry.instance }
          : {}),
        name,
        ...(description ? { description } : {}),
        type: normalizeModuleType(moduleEntry.modname),
        ...(moduleEntry.modname ? { sourceModName: moduleEntry.modname } : {}),
        ...(safeMoodleUrl(moduleEntry.url, baseUrl)
          ? { url: safeMoodleUrl(moduleEntry.url, baseUrl) }
          : {}),
        visible: moduleEntry.visible !== 0,
        available: moduleEntry.uservisible !== false,
        ...(completion ? { completion } : {}),
        contents: normalizeModuleContents(
          moduleEntry.contents,
          courseId,
          moduleEntry.id,
          baseUrl,
        ),
      };
    });

    const summaryText = stringValue(sectionValue.summary);
    const summary = summaryText
      ? sanitizeMoodleHtml(summaryText, baseUrl)
      : undefined;
    const name = stringValue(sectionValue.name) ?? `Sección ${position + 1}`;

    return {
      id: sectionId,
      courseId,
      name,
      ...(summary ? { summary } : {}),
      visible: sectionValue.visible !== 0,
      available: sectionValue.uservisible !== false,
      position,
      modules,
    };
  });
}

export function normalizeSiteInfo(raw: unknown): UserProfile {
  const site = moodleSiteInfoSchema.parse(raw);
  const fullName = site.fullname.trim();
  const firstName = nonEmpty(site.firstname) ?? fullName.split(/\s+/u)[0];
  const lastName = nonEmpty(site.lastname);
  const username = nonEmpty(site.username);

  return {
    id: site.userid,
    fullName,
    ...(firstName ? { firstName } : {}),
    ...(lastName ? { lastName } : {}),
    ...(username ? { username } : {}),
    siteName: site.sitename.trim(),
    siteUrl: site.siteurl,
    ...(site.email ? { email: site.email } : {}),
    ...(site.userpictureurl ? { avatarUrl: "/api/avatar" } : {}),
  };
}

export function normalizeCourse(raw: unknown, baseUrl: string): Course {
  const course = moodleCourseSchema.parse(raw);
  const name = nonEmpty(course.fullname) ?? nonEmpty(course.shortname);
  const shortName = nonEmpty(course.shortname) ?? name;

  if (!name || !shortName) {
    throw new Error("Invalid Moodle course name");
  }

  const moodleUrl = new URL("/course/view.php", baseUrl);
  moodleUrl.searchParams.set("id", String(course.id));

  return {
    id: course.id,
    name,
    shortName,
    ...(course.categoryid !== undefined
      ? { categoryId: course.categoryid }
      : {}),
    ...(course.progress !== null &&
    course.progress !== undefined &&
    course.progress >= 0 &&
    course.progress <= 100
      ? { progress: course.progress }
      : {}),
    ...(moodleTimestamp(course.startdate)
      ? { startDate: moodleTimestamp(course.startdate) }
      : {}),
    ...(moodleTimestamp(course.enddate)
      ? { endDate: moodleTimestamp(course.enddate) }
      : {}),
    ...(safePublicImageUrl(course.courseimage)
      ? { imageUrl: safePublicImageUrl(course.courseimage) }
      : {}),
    moodleUrl: moodleUrl.toString(),
  };
}
