import { z } from "zod";

const optionalText = z.preprocess(
  (value) => (typeof value === "string" ? value : undefined),
  z.string().optional(),
);

const optionalInteger = z.preprocess((value) => {
  if (value === null || value === undefined || value === "") return undefined;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return value;
}, z.number().int().optional());

const optionalNonNegativeInteger = z.preprocess((value) => {
  if (value === null || value === undefined || value === "") return undefined;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return value;
}, z.number().int().nonnegative().optional());

const optionalBoolean = z.preprocess((value) => {
  if (value === "true" || value === 1 || value === "1") return true;
  if (value === "false" || value === 0 || value === "0") return false;
  return typeof value === "boolean" ? value : undefined;
}, z.boolean().optional());

const positiveInteger = z.preprocess((value) => {
  if (typeof value === "string" && value.trim()) return Number(value);
  return value;
}, z.number().int().positive());

const integer = z.preprocess((value) => {
  if (typeof value === "string" && value.trim()) return Number(value);
  return value;
}, z.number().int());

export const moodleTokenResponseSchema = z.looseObject({
  token: z.string().min(1),
  privatetoken: z.string().optional(),
});

export const moodleErrorResponseSchema = z.looseObject({
  error: z.string().optional(),
  exception: z.string().optional(),
  errorcode: z.string().optional(),
  message: z.string().optional(),
});

export const moodleSiteInfoSchema = z.looseObject({
  userid: z.number().int().positive(),
  fullname: z.string().min(1),
  firstname: z.string().optional(),
  lastname: z.string().optional(),
  username: z.string().optional(),
  sitename: z.string().min(1),
  siteurl: z.url(),
  userpictureurl: z.url().optional(),
  email: z.email().optional(),
  version: z.string().optional(),
  release: z.string().optional(),
});

export const moodleCourseSchema = z
  .looseObject({
    id: z.number().int().positive(),
    fullname: z.string().optional(),
    shortname: z.string().optional(),
    categoryid: z.number().int().nonnegative().optional(),
    progress: z.number().finite().nullable().optional(),
    startdate: z.number().int().nonnegative().optional(),
    enddate: z.number().int().nonnegative().optional(),
    courseimage: z.url().optional(),
  })
  .refine(
    (course) => Boolean(course.fullname?.trim() || course.shortname?.trim()),
    { message: "A Moodle course needs a name" },
  );

export const moodleCoursesSchema = z.array(moodleCourseSchema);

export const moodleCourseContentFileSchema = z.looseObject({
  type: optionalText,
  filename: optionalText,
  filepath: optionalText,
  filesize: optionalNonNegativeInteger,
  fileurl: optionalText,
  content: optionalText,
  timecreated: optionalNonNegativeInteger,
  timemodified: optionalNonNegativeInteger,
  sortorder: optionalNonNegativeInteger,
  mimetype: optionalText,
  isexternalfile: optionalBoolean,
});

export const moodleCompletionDataSchema = z.looseObject({
  state: optionalInteger,
  timecompleted: optionalNonNegativeInteger,
});

export const moodleCourseModuleSchema = z.looseObject({
  id: positiveInteger,
  url: optionalText,
  name: optionalText,
  instance: positiveInteger.optional(),
  description: optionalText,
  visible: optionalInteger,
  uservisible: optionalBoolean,
  visibleoncoursepage: optionalInteger,
  modicon: optionalText,
  modname: optionalText,
  modplural: optionalText,
  completion: optionalInteger,
  completiondata: moodleCompletionDataSchema.optional(),
  contents: z.preprocess(
    (value) =>
      Array.isArray(value) ? value : value === null ? null : undefined,
    z.array(moodleCourseContentFileSchema).nullable().optional(),
  ),
});

export const moodleCourseSectionSchema = z.looseObject({
  id: integer,
  name: optionalText,
  summary: optionalText,
  visible: optionalInteger,
  section: optionalInteger,
  uservisible: optionalBoolean,
  modules: z.preprocess(
    (value) =>
      Array.isArray(value) ? value : value === null ? null : undefined,
    z.array(moodleCourseModuleSchema).nullable().optional(),
  ),
});

export const moodleCourseContentsSchema = z.array(moodleCourseSectionSchema);

export type MoodleSiteInfo = z.infer<typeof moodleSiteInfoSchema>;
export type MoodleCourse = z.infer<typeof moodleCourseSchema>;
export type MoodleCourseContentFile = z.infer<
  typeof moodleCourseContentFileSchema
>;
export type MoodleCourseModule = z.infer<typeof moodleCourseModuleSchema>;
export type MoodleCourseSection = z.infer<typeof moodleCourseSectionSchema>;

export const moodleCalendarEventSchema = z.looseObject({
  id: z.union([z.number().int(), z.string()]),
  name: z.string().optional(),
  description: z.string().optional(),
  timestart: z.number().int().nonnegative().optional(),
  timeduration: z.number().int().nonnegative().optional(),
  eventtype: z.string().optional(),
  modulename: z.string().optional(),
  component: z.string().optional(),
  instance: z.number().int().nonnegative().optional(),
  courseid: z.number().int().positive().optional(),
  course: z
    .looseObject({
      id: z.number().int().positive().optional(),
      fullname: z.string().optional(),
      shortname: z.string().optional(),
    })
    .optional(),
  viewurl: z.string().optional(),
  url: z.string().optional(),
  overdue: z.boolean().optional(),
  completed: z.boolean().optional(),
});

export const moodleCalendarResponseSchema = z.union([
  z.array(moodleCalendarEventSchema),
  z.looseObject({
    events: z.array(moodleCalendarEventSchema).optional(),
  }),
]);

export const moodleNotificationSchema = z.looseObject({
  id: z.union([z.number().int(), z.string()]),
  subject: z.string().optional(),
  shortenedsubject: z.string().optional(),
  fullmessagehtml: z.string().optional(),
  fullmessage: z.string().optional(),
  smallmessage: z.string().optional(),
  timecreated: z.number().int().nonnegative().optional(),
  timeread: z.number().int().nonnegative().nullable().optional(),
  component: z.string().optional(),
  contexturl: z.string().optional(),
  contexturlname: z.string().optional(),
  courseid: z.number().int().positive().optional(),
  coursename: z.string().optional(),
  course: z
    .looseObject({
      id: z.number().int().positive().optional(),
      fullname: z.string().optional(),
    })
    .optional(),
});

export const moodleNotificationsResponseSchema = z.union([
  z.array(moodleNotificationSchema),
  z.looseObject({
    notifications: z.array(moodleNotificationSchema).optional(),
  }),
]);
