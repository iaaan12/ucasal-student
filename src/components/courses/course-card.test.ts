import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CourseCard } from "@/components/courses/course-card";

describe("CourseCard interaction structure", () => {
  it("keeps the visibility menu outside the course links", () => {
    const markup = renderToStaticMarkup(
      createElement(CourseCard, {
        userId: 7,
        course: {
          id: 1844,
          name: "Microeconomía",
          shortName: "MICRO",
          moodleUrl: "https://campus.example.edu/course/view.php?id=1844",
        },
      }),
    );

    expect(markup).toContain('class="course-row__menu"');
    expect(markup).not.toMatch(/<a[^>]*>[\s\S]*<button[\s\S]*<\/a>/u);
    expect(markup).toContain('aria-label="Acciones de Microeconomía"');
  });
});
