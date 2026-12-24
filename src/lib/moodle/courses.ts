import { getMoodleBaseUrl } from "@/lib/config/server";
import type { MoodleClient } from "@/lib/moodle/client";
import { normalizeCourse } from "@/lib/moodle/normalizers";
import { moodleCoursesSchema } from "@/lib/moodle/schemas";
import { getMoodleClient } from "@/lib/moodle/server-client";
import type { Course } from "@/lib/moodle/types";

export async function getUserCourses(
  token: string,
  userId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<Course[]> {
  const rawCourses = await client.call(
    token,
    "core_enrol_get_users_courses",
    { userid: userId, returnusercount: 0 },
    moodleCoursesSchema,
  );

  return rawCourses.map((course) =>
    normalizeCourse(course, getMoodleBaseUrl()),
  );
}
