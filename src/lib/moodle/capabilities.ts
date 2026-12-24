export type CapabilityStatus =
  "supported" | "unsupported" | "forbidden" | "empty" | "error" | "not_tested";

export type CapabilityCategory = "core" | "academic" | "modules" | "read";

export type MoodleDiagnosticFunction = {
  name: string;
  category: CapabilityCategory;
  description: string;
};

export const MOODLE_DIAGNOSTIC_FUNCTIONS: readonly MoodleDiagnosticFunction[] =
  [
    {
      name: "core_webservice_get_site_info",
      category: "core",
      description: "Información del sitio y versión",
    },
    {
      name: "core_enrol_get_users_courses",
      category: "core",
      description: "Cursos de la cuenta",
    },
    {
      name: "core_course_get_contents",
      category: "core",
      description: "Secciones y módulos de un curso",
    },
    {
      name: "core_course_get_course_content_items",
      category: "core",
      description: "Ítems de contenido del curso",
    },
    {
      name: "core_course_get_course_module",
      category: "core",
      description: "Detalle de un módulo",
    },
    {
      name: "mod_assign_get_assignments",
      category: "academic",
      description: "Entregas",
    },
    {
      name: "mod_quiz_get_quizzes_by_courses",
      category: "academic",
      description: "Evaluaciones",
    },
    {
      name: "mod_forum_get_forums_by_courses",
      category: "academic",
      description: "Foros",
    },
    {
      name: "gradereport_user_get_grade_items",
      category: "academic",
      description: "Notas",
    },
    {
      name: "gradereport_user_get_grades_table",
      category: "academic",
      description: "Notas (fallback)",
    },
    {
      name: "core_calendar_get_calendar_events",
      category: "academic",
      description: "Eventos de calendario",
    },
    {
      name: "message_popup_get_popup_notifications",
      category: "academic",
      description: "Lista de notificaciones",
    },
    {
      name: "message_popup_get_unread_popup_notification_count",
      category: "academic",
      description: "Contador de notificaciones",
    },
    {
      name: "mod_page_get_pages_by_courses",
      category: "modules",
      description: "Páginas",
    },
    {
      name: "mod_url_get_urls_by_courses",
      category: "modules",
      description: "Enlaces",
    },
    {
      name: "mod_resource_get_resources_by_courses",
      category: "modules",
      description: "Recursos",
    },
    {
      name: "mod_folder_get_folders_by_courses",
      category: "modules",
      description: "Carpetas",
    },
    {
      name: "mod_book_get_books_by_courses",
      category: "modules",
      description: "Libros",
    },
    {
      name: "mod_lesson_get_lessons_by_courses",
      category: "modules",
      description: "Lecciones",
    },
    {
      name: "mod_feedback_get_feedbacks_by_courses",
      category: "modules",
      description: "Encuestas",
    },
    {
      name: "mod_choice_get_choices_by_courses",
      category: "modules",
      description: "Consultas",
    },
    {
      name: "mod_quiz_get_user_attempts",
      category: "read",
      description: "Intentos de evaluación",
    },
    {
      name: "mod_quiz_get_user_best_grade",
      category: "read",
      description: "Mejor nota de evaluación",
    },
    {
      name: "mod_forum_get_forum_discussions",
      category: "read",
      description: "Discusiones del foro",
    },
    {
      name: "mod_forum_get_discussion_posts",
      category: "read",
      description: "Posts de una discusión",
    },
  ] as const;

export type MoodleCapabilityResult = {
  functionName: string;
  category: CapabilityCategory;
  status: CapabilityStatus;
  durationMs?: number;
  itemCount?: number;
  moodleErrorCode?: string;
  exception?: string;
  httpStatus?: number;
  message?: string;
  courseId?: number;
};

export type MoodleModuleTypeCount = {
  type: string;
  count: number;
  names?: string[];
};

export type MoodleAuditCourse = {
  id: number;
  name: string;
  shortName: string;
};

export type MoodleAuditReport = {
  generatedAt: string;
  user: { id: number; fullName: string };
  site: { version?: string; release?: string };
  courses: MoodleAuditCourse[];
  selectedCourseId?: number;
  results: MoodleCapabilityResult[];
  moduleTypes: MoodleModuleTypeCount[];
  inspection?: MoodleCourseInspection;
  overallStatus: "success" | "partial_success" | "error";
};

export type MoodleCourseInspection = {
  courseId: number;
  rawSections: number;
  rawModules: number;
  apiCourseDetailModules: number;
  normalizedSections: number;
  normalizedModules: number;
  renderedModules: number;
  moduleTypes: Record<string, number>;
};

export const CAPABILITY_STATUS_LABEL: Record<CapabilityStatus, string> = {
  supported: "SUPPORTED",
  unsupported: "UNSUPPORTED",
  forbidden: "FORBIDDEN",
  empty: "EMPTY BUT SUPPORTED",
  error: "ERROR",
  not_tested: "NOT TESTED",
};

export function capabilityStatusLabel(status: CapabilityStatus): string {
  return CAPABILITY_STATUS_LABEL[status];
}
