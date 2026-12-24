import { describe, expect, it } from "vitest";

import {
  cancelCourseHide,
  confirmCourseHide,
  openCourseHideConfirmation,
  toggleCourseVisibilityMenu,
  type CourseVisibilityMenuState,
} from "@/lib/academic/course-visibility-menu";

describe("course visibility menu state", () => {
  const closed: CourseVisibilityMenuState = {
    open: false,
    confirming: false,
  };

  it("closes the popover before showing the confirmation dialog", () => {
    expect(
      openCourseHideConfirmation({ open: true, confirming: false }),
    ).toEqual({
      open: false,
      confirming: true,
    });
  });

  it("closes both layers when cancelling", () => {
    expect(cancelCourseHide({ open: false, confirming: true })).toEqual(closed);
  });

  it("closes both layers after a successful confirmation", () => {
    expect(confirmCourseHide({ open: false, confirming: true })).toEqual(
      closed,
    );
  });

  it("toggles only the popover when no confirmation is active", () => {
    expect(toggleCourseVisibilityMenu(closed)).toEqual({
      open: true,
      confirming: false,
    });
    expect(
      toggleCourseVisibilityMenu({ open: true, confirming: false }),
    ).toEqual(closed);
  });
});
