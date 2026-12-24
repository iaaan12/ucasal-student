import { describe, expect, it } from "vitest";

import {
  filterVisibleCourses,
  filterVisibleCourseScoped,
  hiddenCoursePreference,
  isCourseHidden,
  mergeHiddenCoursePreferences,
} from "@/lib/academic/course-visibility";

describe("course visibility preferences", () => {
  const courses = [
    { id: 10, name: "Microeconomía" },
    { id: 20, name: "Contabilidad" },
  ];

  it("hides only the selected course for the selected user", () => {
    const hidden = [hiddenCoursePreference(7, 10, 100)];

    expect(filterVisibleCourses(courses, hidden, 7)).toEqual([courses[1]]);
    expect(filterVisibleCourses(courses, hidden, 8)).toEqual(courses);
    expect(isCourseHidden(hidden, 7, 10)).toBe(true);
    expect(isCourseHidden(hidden, 7, 20)).toBe(false);
  });

  it("filters course-scoped academic feeds without touching global items", () => {
    const hidden = [hiddenCoursePreference(7, 10, 100)];
    const items = [
      { id: "a", courseId: 10 },
      { id: "b", courseId: 20 },
      { id: "c" },
    ];

    expect(filterVisibleCourseScoped(items, hidden, 7)).toEqual([
      items[1],
      items[2],
    ]);
  });

  it("merges hide and restore deterministically by user and course", () => {
    const first = hiddenCoursePreference(7, 10, 100);
    const second = hiddenCoursePreference(7, 20, 200);
    const restored = mergeHiddenCoursePreferences(
      [first, second],
      [hiddenCoursePreference(7, 10, 300)],
    );

    expect(restored).toEqual([hiddenCoursePreference(7, 10, 300), second]);
  });
});
