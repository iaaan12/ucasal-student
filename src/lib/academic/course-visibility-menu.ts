export type CourseVisibilityMenuState = {
  open: boolean;
  confirming: boolean;
};

export function toggleCourseVisibilityMenu(
  state: CourseVisibilityMenuState,
): CourseVisibilityMenuState {
  if (state.confirming) return state;
  return { open: !state.open, confirming: false };
}

export function openCourseHideConfirmation(
  state: CourseVisibilityMenuState,
): CourseVisibilityMenuState {
  return { ...state, open: false, confirming: true };
}

export function cancelCourseHide(
  state: CourseVisibilityMenuState,
): CourseVisibilityMenuState {
  return { ...state, open: false, confirming: false };
}

export function confirmCourseHide(
  state: CourseVisibilityMenuState,
): CourseVisibilityMenuState {
  return { ...state, open: false, confirming: false };
}
