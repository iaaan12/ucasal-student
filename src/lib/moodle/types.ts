export type UserProfile = {
  id: number;
  fullName: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  siteName: string;
  siteUrl: string;
  email?: string;
  avatarUrl?: string;
};

export type Course = {
  id: number;
  name: string;
  shortName: string;
  categoryId?: number;
  progress?: number;
  startDate?: string;
  endDate?: string;
  imageUrl?: string;
  moodleUrl: string;
};

export type AuthenticatedData = {
  user: UserProfile;
  courses: Course[];
};

export type MoodleModuleType =
  | "resource"
  | "page"
  | "url"
  | "folder"
  | "label"
  | "assign"
  | "quiz"
  | "forum"
  | "book"
  | "choice"
  | "feedback"
  | "lesson"
  | "h5pactivity"
  | "lti"
  | "external"
  | "unknown";

export type ModuleContent = {
  index: number;
  type: string;
  filename: string;
  filepath?: string;
  fileSize?: number;
  mimeType?: string;
  content?: string;
  modifiedAt?: string;
  downloadPath?: string;
};

export type ModuleCompletion = {
  tracking: "none" | "manual" | "automatic";
  state: "incomplete" | "complete" | "passed" | "failed";
  completedAt?: string;
};

export type CourseModule = {
  id: number;
  instanceId?: number;
  name: string;
  description?: string;
  type: MoodleModuleType;
  sourceModName?: string;
  url?: string;
  visible: boolean;
  available: boolean;
  openAt?: string;
  dueAt?: string;
  closeAt?: string;
  grade?: number;
  sourceCapabilities?: string[];
  completion?: ModuleCompletion;
  contents: ModuleContent[];
};

export type CourseSection = {
  id: number;
  courseId: number;
  name: string;
  summary?: string;
  visible: boolean;
  available: boolean;
  position: number;
  modules: CourseModule[];
};

export type AcademicEventType =
  "assignment" | "quiz" | "course" | "exam" | "event" | "other";

export type AcademicEvent = {
  id: string;
  moodleId?: number;
  courseId?: number;
  courseName?: string;
  title: string;
  description?: string;
  type: AcademicEventType;
  startAt: string;
  endAt?: string;
  dueAt?: string;
  url?: string;
  completed?: boolean;
};

export type AcademicNotification = {
  id: string;
  title: string;
  message?: string;
  createdAt: string;
  read: boolean;
  courseId?: number;
  courseName?: string;
  url?: string;
  component?: string;
  readOnMoodle?: boolean;
  seenLocally?: boolean;
};
