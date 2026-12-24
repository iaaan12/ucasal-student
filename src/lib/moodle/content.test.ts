import { describe, expect, it } from "vitest";

import { inspectCourseContents } from "@/lib/moodle/course-content";
import { normalizeCourseContents } from "@/lib/moodle/normalizers";

const baseUrl = "https://campus.example.edu.ar";

const rawContents = [
  {
    id: 10,
    name: "Unidad I",
    summary: "<p>Introducción</p>",
    summaryformat: 1,
    visible: 1,
    section: 1,
    uservisible: true,
    modules: [
      {
        id: 101,
        instance: 55,
        name: "Teoría de producción",
        description: "<p>Material inicial</p>",
        visible: 1,
        uservisible: true,
        modname: "resource",
        modplural: "Archivos",
        url: `${baseUrl}/mod/resource/view.php?id=101`,
        completion: 1,
        completiondata: { state: 1, timecompleted: 1_700_000_000 },
        contents: [
          {
            type: "file",
            filename: "teoria.pdf",
            filepath: "/",
            filesize: 2_400,
            fileurl: `${baseUrl}/webservice/pluginfile.php/1/mod_resource/content/1/teoria.pdf?token=secret-token`,
            timemodified: 1_700_000_100,
            mimetype: "application/pdf",
          },
        ],
      },
      {
        id: 102,
        name: "Actividad desconocida",
        visible: 0,
        uservisible: false,
        modname: "custommodule",
      },
    ],
  },
];

describe("Moodle course content normalizer", () => {
  it("normalizes sections, modules, completion and protected file paths", () => {
    const result = normalizeCourseContents(rawContents, 42, baseUrl);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: 10,
      courseId: 42,
      name: "Unidad I",
      position: 1,
      visible: true,
      available: true,
    });
    expect(result[0].modules[0]).toMatchObject({
      id: 101,
      instanceId: 55,
      type: "resource",
      visible: true,
      available: true,
      completion: { tracking: "manual", state: "complete" },
    });
    expect(result[0].modules[0].contents[0]).toMatchObject({
      filename: "teoria.pdf",
      fileSize: 2_400,
      mimeType: "application/pdf",
      downloadPath: "/api/files/42/101/0",
    });
    expect(JSON.stringify(result)).not.toContain("secret-token");
  });

  it("resolves relative Moodle module and file URLs against the configured origin", () => {
    const [section] = normalizeCourseContents(
      [
        {
          id: 11,
          name: "Unidad relativa",
          modules: [
            {
              id: 111,
              name: "Recurso relativo",
              modname: "resource",
              url: "/mod/resource/view.php?id=111",
              contents: [
                {
                  type: "file",
                  filename: "guia.pdf",
                  fileurl: "/pluginfile.php/1/guia.pdf?token=secret",
                },
              ],
            },
          ],
        },
      ],
      42,
      baseUrl,
    );

    expect(section.modules[0].url).toBe(
      `${baseUrl}/mod/resource/view.php?id=111`,
    );
    expect(JSON.stringify(section.modules[0])).not.toContain("secret");
  });

  it("does not create a Moodle file proxy for an external URL module asset", () => {
    const [section] = normalizeCourseContents(
      [
        {
          id: 12,
          name: "Unidad externa",
          modules: [
            {
              id: 121,
              name: "Enlace externo",
              modname: "url",
              url: "https://www.argentina.gob.ar/ia",
              contents: [
                {
                  type: "file",
                  filename: "recurso.pdf",
                  fileurl: "https://www.argentina.gob.ar/recurso.pdf",
                },
              ],
            },
          ],
        },
      ],
      42,
      baseUrl,
    );

    expect(section.modules[0].url).toBe("https://www.argentina.gob.ar/ia");
    expect(section.modules[0].contents[0].downloadPath).toBeUndefined();
  });

  it("keeps external and unavailable modules visible as explicit fallbacks", () => {
    const [section] = normalizeCourseContents(rawContents, 42, baseUrl);
    const courseModule = section.modules[1];

    expect(courseModule.type).toBe("external");
    expect(courseModule.sourceModName).toBe("custommodule");
    expect(courseModule.visible).toBe(false);
    expect(courseModule.available).toBe(false);
    expect(courseModule.name).toBe("Actividad desconocida");
  });

  it("keeps a valid Moodle plugin name as an external module instead of losing it as unknown", () => {
    const [section] = normalizeCourseContents(
      [
        {
          id: 50,
          name: "Unidad externa",
          modules: [
            {
              id: 501,
              instance: 901,
              name: "Encuentro virtual",
              modname: "attendance",
              url: `${baseUrl}/mod/attendance/view.php?id=501`,
              visible: 1,
              uservisible: true,
              completion: 1,
              completiondata: { state: 0 },
            },
          ],
        },
      ],
      1323,
      baseUrl,
    );

    expect(section.modules[0]).toMatchObject({
      type: "external",
      sourceModName: "attendance",
      instanceId: 901,
      url: `${baseUrl}/mod/attendance/view.php?id=501`,
    });
  });

  it("keeps missing modname as a genuine unknown fallback", () => {
    const [section] = normalizeCourseContents(
      [{ id: 51, name: "Unidad", modules: [{ id: 511, name: "Sin tipo" }] }],
      717,
      baseUrl,
    );

    expect(section.modules[0]).toMatchObject({
      type: "unknown",
      name: "Sin tipo",
    });
    expect(section.modules[0].sourceModName).toBeUndefined();
  });

  it("normalizes malformed optional fields without inventing module data", () => {
    const [section] = normalizeCourseContents(
      [
        {
          id: 20,
          name: "",
          section: 0,
          modules: [{ id: 201, name: "  ", modname: "quiz", contents: null }],
        },
      ],
      7,
      baseUrl,
    );

    expect(section.name).toBe("Sección 1");
    expect(section.modules[0]).toMatchObject({
      id: 201,
      name: "Actividad sin título",
      type: "quiz",
      contents: [],
    });
  });

  it("keeps a course renderable when optional Moodle fields use string numerics", () => {
    expect(() =>
      normalizeCourseContents(
        [
          {
            id: 30,
            name: "Unidad con variantes",
            visible: "1",
            modules: [
              {
                id: 301,
                name: "PDF",
                modname: "resource",
                visible: "1",
                uservisible: true,
                contents: [
                  {
                    filename: "archivo.pdf",
                    filesize: "2400",
                    timemodified: "1700000000",
                    mimetype: "application/pdf",
                  },
                ],
              },
            ],
          },
        ],
        1844,
        baseUrl,
      ),
    ).not.toThrow();
  });

  it("keeps valid siblings when one module has an unusable identifier", () => {
    const [section] = normalizeCourseContents(
      [
        {
          id: 40,
          name: "Unidad parcial",
          modules: [
            { id: "not-a-number", name: "Módulo raro", modname: "lti" },
            {
              id: 402,
              name: "Módulo válido",
              modname: "resource",
              contents: [],
            },
          ],
        },
      ],
      1844,
      baseUrl,
    );

    expect(section.modules).toHaveLength(2);
    expect(section.modules[0]).toMatchObject({
      name: "Módulo raro",
      type: "lti",
    });
    expect(section.modules[1]).toMatchObject({
      id: 402,
      name: "Módulo válido",
      type: "resource",
    });
  });

  it("compares raw, normalized and renderable module counts", async () => {
    const inspection = await inspectCourseContents("token", 1844, {
      call: async () => rawContents,
    } as never);

    expect(inspection).toMatchObject({
      courseId: 1844,
      rawSections: 1,
      rawModules: 2,
      apiCourseDetailModules: 2,
      normalizedSections: 1,
      normalizedModules: 2,
      renderedModules: 2,
      moduleTypes: { resource: 1, custommodule: 1 },
    });
    expect(inspection.fallbackModules).toMatchObject([
      {
        courseId: 1844,
        sectionId: 10,
        moduleId: 102,
        modname: "custommodule",
        normalizedType: "external",
        objectKeys: ["id", "modname", "name", "uservisible", "visible"],
      },
    ]);
  });
});
