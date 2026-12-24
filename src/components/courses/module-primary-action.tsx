import {
  ArrowRight,
  ExternalLink,
  FileText,
  SquareArrowOutUpRight,
} from "lucide-react";

import { resolveModuleAction } from "@/lib/moodle/module-actions";
import type { CourseModule } from "@/lib/moodle/types";

export function ModulePrimaryAction({
  module,
  courseId,
  moodleBaseUrl,
}: {
  module: CourseModule;
  courseId: number;
  moodleBaseUrl?: string;
}) {
  const action = resolveModuleAction(module, { courseId, moodleBaseUrl });
  if (action.kind === "none") return null;
  const Icon =
    action.kind === "internal"
      ? ArrowRight
      : action.kind === "file"
        ? FileText
        : action.kind === "external"
          ? ExternalLink
          : SquareArrowOutUpRight;
  const label = action.label;
  const props = {
    className: "course-module__open",
    "aria-label": `${label}: ${module.name}`,
    ...(action.target ? { target: action.target } : {}),
    ...(action.rel ? { rel: action.rel } : {}),
  } as const;

  return (
    <a href={action.href} {...props}>
      <span className="sr-only">{label}</span>
      <Icon size={17} aria-hidden="true" />
    </a>
  );
}
