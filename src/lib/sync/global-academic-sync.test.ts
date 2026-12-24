import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  _resetSyncState,
  syncCourseAcademicState,
  syncGlobalAcademicState,
} from "./global-academic-sync";
import type { CourseSection } from "@/lib/moodle/types";
import {
  getAcademicSnapshot,
  putAcademicSnapshot,
} from "@/lib/storage/academic-store";
import { readAcademicUpdates } from "@/lib/academic/update-store";

const mockStore = new Map<string, unknown>();

vi.mock("@/lib/storage/academic-store", () => {
  return {
    getAcademicSnapshot: vi
      .fn()
      .mockImplementation(
        async (userId: number, collection: string, scope?: string) => {
          const key = `${userId}:${collection}:${scope ?? "default"}`;
          return mockStore.get(key) ?? null;
        },
      ),
    putAcademicSnapshot: vi
      .fn()
      .mockImplementation(
        async (
          userId: number,
          collection: string,
          data: unknown,
          scope?: string,
        ) => {
          const key = `${userId}:${collection}:${scope ?? "default"}`;
          mockStore.set(key, data);
        },
      ),
  };
});

vi.mock("@/lib/search/search-store", () => ({
  indexCourseContent: vi.fn().mockResolvedValue(undefined),
}));

const mockSectionPrevious: CourseSection[] = [
  {
    id: 101,
    courseId: 1844,
    name: "Unidad I",
    summary: "",
    visible: true,
    available: true,
    position: 0,
    modules: [
      {
        id: 1,
        type: "resource",
        name: "Apunte 1.pdf",
        visible: true,
        available: true,
        contents: [
          {
            filename: "Apunte 1.pdf",
            fileSize: 1000,
            index: 0,
            type: "file",
          },
        ],
      },
    ],
  },
];

const mockSectionCurrent: CourseSection[] = [
  {
    id: 101,
    courseId: 1844,
    name: "Unidad I",
    summary: "",
    visible: true,
    available: true,
    position: 0,
    modules: [
      {
        id: 1,
        type: "resource",
        name: "Apunte 1.pdf",
        visible: true,
        available: true,
        contents: [
          {
            filename: "Apunte 1.pdf",
            fileSize: 1000,
            index: 0,
            type: "file",
          },
        ],
      },
      {
        id: 2,
        type: "assign",
        name: "Trabajo Práctico 1",
        visible: true,
        available: true,
        contents: [],
      },
    ],
  },
];

describe("Global & Single Course Academic Sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore.clear();
    _resetSyncState();
  });

  it("creates baseline with 0 false updates for first-time course snapshot", async () => {
    const fetchSections = vi.fn().mockResolvedValue(mockSectionPrevious);

    const result = await syncCourseAcademicState({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      fetchSections,
    });

    expect(result.success).toBe(true);
    expect(result.isBaseline).toBe(true);
    expect(result.updatesCreated).toBe(0);

    const saved = await getAcademicSnapshot(9, "course-content", "1844");
    expect(saved).toEqual(mockSectionPrevious);
  });

  it("detects real new module updates when previous snapshot exists", async () => {
    // Set previous snapshot in storage
    await putAcademicSnapshot(9, "course-content", mockSectionPrevious, "1844");

    const fetchSections = vi.fn().mockResolvedValue(mockSectionCurrent);

    const result = await syncCourseAcademicState({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      fetchSections,
    });

    expect(result.success).toBe(true);
    expect(result.isBaseline).toBe(false);
    expect(result.updatesCreated).toBe(1);

    const updates = await readAcademicUpdates(9);
    expect(updates).toHaveLength(1);
    expect(updates[0].title).toBe("Nueva tarea");
    expect(updates[0].description).toBe("Trabajo Práctico 1");
  });

  it("enforces per-course single-flight (concurrent calls return same promise)", async () => {
    let resolveFetch: (sections: CourseSection[]) => void = () => {};
    const fetchPromise = new Promise<CourseSection[]>((res) => {
      resolveFetch = res;
    });
    const fetchSections = vi.fn().mockReturnValue(fetchPromise);

    const call1 = syncCourseAcademicState({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      fetchSections,
    });

    const call2 = syncCourseAcademicState({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      fetchSections,
    });

    resolveFetch(mockSectionPrevious);

    const [res1, res2] = await Promise.all([call1, call2]);
    expect(res1).toBe(res2);
    expect(fetchSections).toHaveBeenCalledTimes(1);
  });

  it("preserves previous snapshot on fetch error and returns 0 false removals", async () => {
    // Put existing snapshot of 40 modules
    await putAcademicSnapshot(9, "course-content", mockSectionPrevious, "1844");

    const fetchSections = vi.fn().mockRejectedValue(new Error("HTTP_500"));

    const result = await syncCourseAcademicState({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      fetchSections,
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("HTTP_500");

    // Previous snapshot must remain completely intact
    const preserved = await getAcademicSnapshot(9, "course-content", "1844");
    expect(preserved).toEqual(mockSectionPrevious);

    // Updates must remain 0 (no false removals!)
    const updates = await readAcademicUpdates(9);
    expect(updates).toHaveLength(0);
  });

  it("aborts execution when AbortSignal is cancelled (e.g. logout)", async () => {
    const controller = new AbortController();
    controller.abort();

    const result = await syncCourseAcademicState({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      abortSignal: controller.signal,
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe("ABORTED");
  });

  it("executes global academic sync across all authorized courses with concurrency limit", async () => {
    const courses = [
      { id: 1844, name: "Microeconomía" },
      { id: 657, name: "Contabilidad III" },
      { id: 901, name: "Derecho Comercial" },
    ];

    const fetchSections = vi.fn().mockResolvedValue(mockSectionPrevious);

    const result = await syncGlobalAcademicState({
      userId: 9,
      courses,
      trigger: "test",
      bypassCooldown: true,
      fetchSections,
    });

    expect(result.coursesTotal).toBe(3);
    expect(result.coursesSynced).toBe(3);
    expect(result.coursesFailed).toBe(0);
  });

  it("does not poll courses excluded by local visibility preferences", async () => {
    const courses = [
      { id: 1844, name: "Microeconomía" },
      { id: 657, name: "Contabilidad III" },
    ];
    const fetchSections = vi.fn().mockResolvedValue(mockSectionPrevious);

    const result = await syncGlobalAcademicState({
      userId: 9,
      courses,
      activeCourseIds: [657],
      trigger: "visibility",
      bypassCooldown: true,
      fetchSections,
    });

    expect(result.coursesTotal).toBe(1);
    expect(result.coursesSynced).toBe(1);
    expect(fetchSections).toHaveBeenCalledTimes(1);
    expect(fetchSections).toHaveBeenCalledWith(657);
  });
});
