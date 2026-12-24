import { describe, expect, it } from "vitest";

import { normalizeCourse, normalizeSiteInfo } from "@/lib/moodle/normalizers";

describe("normalizeSiteInfo", () => {
  it("maps Moodle site info to the safe internal user model", () => {
    expect(
      normalizeSiteInfo({
        userid: 123,
        fullname: "Ana Ejemplo",
        firstname: "Ana",
        lastname: "Ejemplo",
        username: "ian",
        sitename: "Economía y Administración",
        siteurl: "https://campus.example.edu.ar",
        userpictureurl:
          "https://campus.example.edu.ar/pluginfile.php/avatar?token=secret",
        email: "ian@example.com",
      }),
    ).toEqual({
      id: 123,
      fullName: "Ana Ejemplo",
      firstName: "Ana",
      lastName: "Ejemplo",
      username: "ian",
      siteName: "Economía y Administración",
      siteUrl: "https://campus.example.edu.ar",
      email: "ian@example.com",
      avatarUrl: "/api/avatar",
    });
  });

  it("handles optional names and avatar without inventing fields", () => {
    expect(
      normalizeSiteInfo({
        userid: 7,
        fullname: "María",
        sitename: "Campus",
        siteurl: "https://campus.example.edu.ar",
      }),
    ).toEqual({
      id: 7,
      fullName: "María",
      firstName: "María",
      siteName: "Campus",
      siteUrl: "https://campus.example.edu.ar",
    });
  });
});

describe("normalizeCourse", () => {
  it("maps real progress and Moodle timestamps", () => {
    expect(
      normalizeCourse(
        {
          id: 99,
          fullname: "Microeconomía",
          shortname: "MICRO",
          categoryid: 4,
          progress: 72.5,
          startdate: 1_700_000_000,
          enddate: 1_800_000_000,
        },
        "https://campus.example.edu.ar",
      ),
    ).toEqual({
      id: 99,
      name: "Microeconomía",
      shortName: "MICRO",
      categoryId: 4,
      progress: 72.5,
      startDate: new Date(1_700_000_000_000).toISOString(),
      endDate: new Date(1_800_000_000_000).toISOString(),
      moodleUrl: "https://campus.example.edu.ar/course/view.php?id=99",
    });
  });

  it("keeps partial responses usable and omits unavailable metadata", () => {
    expect(
      normalizeCourse(
        { id: 5, fullname: "  Administración  ", shortname: "" },
        "https://campus.example.edu.ar/",
      ),
    ).toEqual({
      id: 5,
      name: "Administración",
      shortName: "Administración",
      moodleUrl: "https://campus.example.edu.ar/course/view.php?id=5",
    });
  });

  it("does not invent progress from absent or invalid values", () => {
    expect(
      normalizeCourse(
        { id: 5, fullname: "Teología", shortname: "TEO", progress: null },
        "https://campus.example.edu.ar",
      ).progress,
    ).toBeUndefined();

    expect(
      normalizeCourse(
        { id: 5, fullname: "Teología", shortname: "TEO", progress: 140 },
        "https://campus.example.edu.ar",
      ).progress,
    ).toBeUndefined();
  });
});
