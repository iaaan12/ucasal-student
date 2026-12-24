import { describe, expect, it, vi } from "vitest";

import { getCourseContents } from "@/lib/moodle/course-content";
import { MoodleError } from "@/lib/moodle/errors";

describe("course content service", () => {
  it("requests the real Moodle course content function and normalizes it", async () => {
    const call = vi
      .fn()
      .mockResolvedValue([{ id: 1, name: "Unidad", section: 0, modules: [] }]);
    const client = { call } as never;

    await expect(getCourseContents("token", 42, client)).resolves.toEqual([
      expect.objectContaining({ courseId: 42, name: "Unidad" }),
    ]);
    expect(call).toHaveBeenCalledWith(
      "token",
      "core_course_get_contents",
      { courseid: 42 },
      expect.anything(),
    );
  });

  it("propagates only the base-content failure to the route fallback", async () => {
    const call = vi.fn().mockRejectedValue(new MoodleError("HTTP", 503));

    await expect(
      getCourseContents("token", 1844, { call } as never),
    ).rejects.toMatchObject({ code: "HTTP" });
  });
});
