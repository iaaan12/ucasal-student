import type {
  AcademicEvent,
  AcademicNotification,
  CourseModule,
  CourseSection,
} from "@/lib/moodle/types";

export type AcademicUpdateType =
  | "new_module"
  | "new_file"
  | "new_assignment"
  | "new_quiz"
  | "new_forum"
  | "new_forum_post"
  | "due_date_changed"
  | "calendar_event_added"
  | "calendar_event_changed"
  | "moodle_notification"
  | "module_removed"
  | "availability_changed"
  | "other";

export type AcademicUpdate = {
  id: string;
  userId: number;
  type: AcademicUpdateType;
  courseId?: number;
  courseName?: string;
  entityId?: string;
  title: string;
  description?: string;
  createdAt: number;
  detectedAt: number;
  seen: boolean;
  previousValue?: unknown;
  currentValue?: unknown;
  url?: string;
};

export type AcademicUpdateDay = "today" | "yesterday" | "earlier";

const ACADEMIC_TIME_ZONE = "America/Argentina/Salta";

type CourseUpdateInput = {
  userId: number;
  courseId: number;
  courseName: string;
  previousSections: readonly CourseSection[];
  currentSections: readonly CourseSection[];
  detectedAt: number;
};

type CollectionUpdateInput<T> = {
  userId: number;
  previous: readonly T[];
  current: readonly T[];
  detectedAt: number;
};

function stablePart(value: string | number | boolean): string {
  return encodeURIComponent(String(value));
}

function localDayValue(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ACADEMIC_TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return Date.UTC(year, month - 1, day);
}

export function groupAcademicUpdateDay(
  timestamp: number,
  now = new Date(),
): AcademicUpdateDay {
  const difference = Math.round(
    (localDayValue(now) - localDayValue(new Date(timestamp))) / 86_400_000,
  );
  if (difference <= 0) return "today";
  if (difference === 1) return "yesterday";
  return "earlier";
}

function updateId(
  type: AcademicUpdateType,
  courseId: number | undefined,
  entityId: string,
  version?: string | number | boolean,
): string {
  const parts = [type, courseId ?? "global", entityId];
  if (version !== undefined) parts.push(stablePart(version));
  return parts.join(":");
}

function modulesById(
  sections: readonly CourseSection[],
): Map<number, CourseModule> {
  return new Map(
    sections.flatMap((section) =>
      section.modules.map((module) => [module.id, module] as const),
    ),
  );
}

function newModuleType(type: CourseModule["type"]): AcademicUpdateType {
  if (type === "assign") return "new_assignment";
  if (type === "quiz") return "new_quiz";
  if (type === "forum") return "new_forum";
  return "new_module";
}

function newModuleTitle(type: AcademicUpdateType): string {
  if (type === "new_assignment") return "Nueva tarea";
  if (type === "new_quiz") return "Nueva evaluación";
  if (type === "new_forum") return "Nuevo foro";
  return "Nuevo material";
}

function moduleFiles(
  module: CourseModule,
): Map<string, CourseModule["contents"][number]> {
  return new Map(
    module.contents.map((content) => [
      `${content.filepath ?? ""}:${content.filename}`,
      content,
    ]),
  );
}

function baseCourseUpdate(
  input: CourseUpdateInput,
  type: AcademicUpdateType,
  module: CourseModule,
  title: string,
): AcademicUpdate {
  return {
    id: updateId(type, input.courseId, `module:${module.id}`),
    userId: input.userId,
    type,
    courseId: input.courseId,
    courseName: input.courseName,
    entityId: `module:${module.id}`,
    title,
    description: module.name,
    createdAt: input.detectedAt,
    detectedAt: input.detectedAt,
    seen: false,
    ...(module.url ? { url: module.url } : {}),
  };
}

export function detectCourseUpdates(
  input: CourseUpdateInput,
): AcademicUpdate[] {
  const previous = modulesById(input.previousSections);
  const current = modulesById(input.currentSections);
  const updates: AcademicUpdate[] = [];

  current.forEach((module, moduleId) => {
    const oldModule = previous.get(moduleId);
    if (!oldModule) {
      const type = newModuleType(module.type);
      updates.push(baseCourseUpdate(input, type, module, newModuleTitle(type)));
    }

    const oldFiles = oldModule ? moduleFiles(oldModule) : new Map();
    moduleFiles(module).forEach((content, fileKey) => {
      if (oldFiles.has(fileKey)) return;
      const version = content.modifiedAt ?? content.fileSize ?? content.index;
      updates.push({
        id: updateId(
          "new_file",
          input.courseId,
          `module:${module.id}:file:${content.filename}`,
          version,
        ),
        userId: input.userId,
        type: "new_file",
        courseId: input.courseId,
        courseName: input.courseName,
        entityId: `module:${module.id}:file:${content.index}`,
        title: "Nuevo archivo",
        description: content.filename,
        createdAt: content.modifiedAt
          ? Date.parse(content.modifiedAt) || input.detectedAt
          : input.detectedAt,
        detectedAt: input.detectedAt,
        seen: false,
        ...(content.downloadPath ? { url: content.downloadPath } : {}),
      });
    });

    if (!oldModule) return;
    const oldDueAt = oldModule.dueAt ?? oldModule.closeAt;
    const currentDueAt = module.dueAt ?? module.closeAt;
    if (oldDueAt !== currentDueAt && currentDueAt) {
      updates.push({
        ...baseCourseUpdate(
          input,
          "due_date_changed",
          module,
          "Cambió una fecha académica",
        ),
        id: updateId(
          "due_date_changed",
          input.courseId,
          `module:${module.id}`,
          currentDueAt,
        ),
        previousValue: oldDueAt,
        currentValue: currentDueAt,
      });
    }
    if (oldModule.available !== module.available) {
      updates.push({
        ...baseCourseUpdate(
          input,
          "availability_changed",
          module,
          "Cambió la disponibilidad",
        ),
        id: updateId(
          "availability_changed",
          input.courseId,
          `module:${module.id}`,
          module.available,
        ),
        previousValue: oldModule.available,
        currentValue: module.available,
      });
    }
  });

  previous.forEach((module, moduleId) => {
    if (current.has(moduleId)) return;
    updates.push(
      baseCourseUpdate(input, "module_removed", module, "Se retiró un módulo"),
    );
  });

  return mergeAcademicUpdates([], updates);
}

function calendarFingerprint(event: AcademicEvent): string {
  return JSON.stringify({
    title: event.title,
    courseId: event.courseId,
    type: event.type,
    startAt: event.startAt,
    endAt: event.endAt,
    dueAt: event.dueAt,
    completed: event.completed,
    url: event.url,
  });
}

function calendarUpdate(
  input: CollectionUpdateInput<AcademicEvent>,
  event: AcademicEvent,
  type: "calendar_event_added" | "calendar_event_changed",
): AcademicUpdate {
  const version =
    type === "calendar_event_changed"
      ? (event.dueAt ?? event.startAt)
      : undefined;
  return {
    id: updateId(type, event.courseId, `event:${event.id}`, version),
    userId: input.userId,
    type,
    ...(event.courseId ? { courseId: event.courseId } : {}),
    ...(event.courseName ? { courseName: event.courseName } : {}),
    entityId: `event:${event.id}`,
    title:
      type === "calendar_event_added"
        ? "Nuevo evento de calendario"
        : "Cambió un evento de calendario",
    description: event.title,
    createdAt: input.detectedAt,
    detectedAt: input.detectedAt,
    seen: false,
    currentValue: event.dueAt ?? event.startAt,
    ...(event.url ? { url: event.url } : {}),
  };
}

export function detectCalendarUpdates(
  input: CollectionUpdateInput<AcademicEvent>,
): AcademicUpdate[] {
  const previous = new Map(input.previous.map((event) => [event.id, event]));
  const added = input.current
    .filter((event) => !previous.has(event.id))
    .map((event) => calendarUpdate(input, event, "calendar_event_added"));
  const changed = input.current.flatMap((event) => {
    const oldEvent = previous.get(event.id);
    if (
      !oldEvent ||
      calendarFingerprint(oldEvent) === calendarFingerprint(event)
    )
      return [];
    return [
      {
        ...calendarUpdate(input, event, "calendar_event_changed"),
        previousValue: oldEvent.dueAt ?? oldEvent.startAt,
      },
    ];
  });
  return mergeAcademicUpdates([], [...added, ...changed]);
}

export function detectNotificationUpdates(
  input: CollectionUpdateInput<AcademicNotification>,
): AcademicUpdate[] {
  const previousIds = new Set(input.previous.map((item) => item.id));
  return input.current
    .filter((notification) => !previousIds.has(notification.id))
    .map((notification) => ({
      id: updateId(
        "moodle_notification",
        notification.courseId,
        `notification:${notification.id}`,
      ),
      userId: input.userId,
      type: "moodle_notification" as const,
      ...(notification.courseId ? { courseId: notification.courseId } : {}),
      ...(notification.courseName
        ? { courseName: notification.courseName }
        : {}),
      entityId: `notification:${notification.id}`,
      title: notification.title,
      ...(notification.message ? { description: notification.message } : {}),
      createdAt: Date.parse(notification.createdAt) || input.detectedAt,
      detectedAt: input.detectedAt,
      seen: false,
      ...(notification.url ? { url: notification.url } : {}),
    }));
}

export function mergeAcademicUpdates(
  existing: readonly AcademicUpdate[],
  detected: readonly AcademicUpdate[],
): AcademicUpdate[] {
  const byId = new Map(existing.map((update) => [update.id, update]));
  detected.forEach((update) => {
    if (!byId.has(update.id)) byId.set(update.id, update);
  });
  return Array.from(byId.values()).sort(
    (left, right) => right.detectedAt - left.detectedAt,
  );
}

export function markAcademicUpdateSeen(
  updates: readonly AcademicUpdate[],
  updateIdValue: string,
): AcademicUpdate[] {
  return updates.map((update) =>
    update.id === updateIdValue ? { ...update, seen: true } : update,
  );
}
