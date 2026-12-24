import { beforeEach, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({
  getAcademicSnapshot: vi.fn(),
  putAcademicSnapshot: vi.fn(),
}));

vi.mock("@/lib/storage/academic-store", () => storage);

import { hideCourse, restoreCourse } from "@/lib/academic/course-visibility";

describe("course visibility persistence", () => {
  beforeEach(() => {
    storage.getAcademicSnapshot.mockReset();
    storage.putAcademicSnapshot.mockReset();
    storage.getAcademicSnapshot.mockResolvedValue([]);
    storage.putAcademicSnapshot.mockResolvedValue(undefined);
  });

  it("rejects hiding when the preference cannot be read back", async () => {
    storage.getAcademicSnapshot.mockResolvedValue([]);

    await expect(hideCourse(7, 10)).rejects.toThrow(
      "COURSE_VISIBILITY_PERSISTENCE_FAILED",
    );
  });

  it("rejects restoring when the preference remains persisted", async () => {
    storage.getAcademicSnapshot
      .mockResolvedValueOnce([{ userId: 7, courseId: 10, hiddenAt: 100 }])
      .mockResolvedValueOnce([{ userId: 7, courseId: 10, hiddenAt: 100 }]);

    await expect(restoreCourse(7, 10)).rejects.toThrow(
      "COURSE_VISIBILITY_PERSISTENCE_FAILED",
    );
  });
});
