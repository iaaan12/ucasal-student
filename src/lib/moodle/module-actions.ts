import type { CourseModule } from "@/lib/moodle/types";
import { isMoodleOriginUrl, resolveMoodleHref } from "@/lib/moodle/links";

export type ModuleActionKind =
  "internal" | "moodle" | "external" | "file" | "none";

export type ModuleAction =
  | {
      kind: Exclude<ModuleActionKind, "none">;
      href: string;
      label: string;
      target?: "_blank";
      rel?: "noopener noreferrer";
    }
  | { kind: "none"; reason: string };

export type ModuleActionContext = {
  courseId: number;
  moodleBaseUrl?: string;
};

export function safeAcademicUrl(
  value: string | undefined,
  moodleBaseUrl?: string,
): string | undefined {
  return resolveMoodleHref(value, { baseUrl: moodleBaseUrl });
}

function isMoodleModuleUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return /\/mod\/[a-z0-9_]+\//iu.test(parsed.pathname);
  } catch {
    return false;
  }
}

function externalAction(href: string, label: string): ModuleAction {
  return {
    kind: "external",
    href,
    label,
    target: "_blank",
    rel: "noopener noreferrer",
  };
}

function moodleAction(href: string, label = "Abrir en Moodle"): ModuleAction {
  return {
    kind: "moodle",
    href,
    label,
    target: "_blank",
    rel: "noopener noreferrer",
  };
}

export function resolveModuleAction(
  module: CourseModule,
  context: ModuleActionContext,
): ModuleAction {
  if (module.type === "label") {
    return { kind: "none", reason: "decorative_label" };
  }

  const firstFile = module.contents.find((content) => content.downloadPath);
  if (module.type === "resource" && firstFile?.downloadPath) {
    return {
      kind: "file",
      href: firstFile.downloadPath,
      label: "Abrir archivo",
      target: "_blank",
      rel: "noopener noreferrer",
    };
  }

  const href = safeAcademicUrl(module.url, context.moodleBaseUrl);
  if (href) {
    const isMoodleDestination = context.moodleBaseUrl
      ? isMoodleOriginUrl(href, context.moodleBaseUrl)
      : isMoodleModuleUrl(href);
    if (module.type === "url" && !isMoodleDestination) {
      return externalAction(href, "Abrir enlace");
    }
    if (module.type === "lti") {
      return moodleAction(href, "Abrir herramienta");
    }
    return moodleAction(
      href,
      module.type === "assign" ? "Ver tarea" : undefined,
    );
  }

  if (firstFile?.downloadPath) {
    return {
      kind: "file",
      href: firstFile.downloadPath,
      label: "Abrir archivo",
      target: "_blank",
      rel: "noopener noreferrer",
    };
  }

  if (module.type === "folder" || module.type === "forum") {
    return {
      kind: "internal",
      href: `/materias/${context.courseId}#module-${module.id}`,
      label: "Ver actividad",
    };
  }

  return {
    kind: "internal",
    href: `/materias/${context.courseId}#module-${module.id}`,
    label: module.type === "unknown" ? "Ver actividad" : "Abrir actividad",
  };
}
