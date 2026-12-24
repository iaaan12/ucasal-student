import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  _resetPdfCacheForTesting,
  buildAcademicContextWithDiscovery,
  chunkText,
  createAcademicChunkId,
  createAcademicSourceId,
  ensureAcademicSourceReady,
  rankCandidatePdfSources,
  type CandidatePdf,
} from "./canonical-rag";
import type { CourseSection } from "@/lib/moodle/types";

vi.mock("@/lib/pdf/extract", () => ({
  MAX_PDF_BYTES: 15 * 1024 * 1024,
  extractPdfText: vi.fn().mockImplementation(async (bytes: Uint8Array) => {
    return {
      text: "La demanda agregada representa el gasto total planeado en bienes y servicios en una economía a un nivel de precios determinado. Incluye consumo, inversión, gasto público y exportaciones netas.",
      pages: 1,
      pagesExtracted: 1,
      pagesFailed: [],
      pageTexts: [
        {
          page: 1,
          text: "La demanda agregada representa el gasto total planeado en bienes y servicios en una economía a un nivel de precios determinado. Incluye consumo, inversión, gasto público y exportaciones netas.",
        },
      ],
      hasText: true,
      rawCharacters: 180,
      normalizedCharacters: 180,
      words: 27,
      contentHash: "hash_demanda_agregada_12345",
      status: "ok",
      engine: "pdf-parse",
      subtype: "PDF_OK",
      warnings: [],
      inputBytes: bytes.byteLength,
      parserInputBytes: bytes.byteLength,
      inputHash: "hash_demanda_agregada_12345",
      parserInputHash: "hash_demanda_agregada_12345",
      bytesMatch: true,
    };
  }),
}));

vi.mock("@/lib/moodle/files", () => ({
  fetchMoodleFileDiagnostics: vi.fn().mockResolvedValue({
    status: 200,
    bytes: new Uint8Array([37, 80, 68, 70, 45, 49, 46, 53]),
  }),
}));

vi.mock("@/lib/moodle/course-content", () => ({
  getRawCourseContents: vi.fn().mockResolvedValue([]),
  findRawCourseFile: vi.fn().mockReturnValue({
    fileurl:
      "https://campus.ucasal.edu.ar/webservice/pluginfile.php/123/mod_resource/content/0/Demanda_Agregada.pdf",
    filename: "Demanda Agregada y Oferta Agregada.pdf",
  }),
}));

vi.mock("@/lib/config/server", () => ({
  getMoodleBaseUrl: vi.fn().mockReturnValue("https://campus.ucasal.edu.ar"),
  getMoodleTimeoutMs: vi.fn().mockReturnValue(5000),
}));

const mockSections: CourseSection[] = [
  {
    id: 101,
    courseId: 1510,
    name: "Unidad VI: Macroeconomía",
    summary: "Sección sobre demanda y oferta agregada.",
    visible: true,
    available: true,
    position: 0,
    modules: [
      {
        id: 58516,
        type: "resource",
        name: "Demanda Agregada y Oferta Agregada",
        visible: true,
        available: true,
        contents: [
          {
            filename: "Demanda Agregada y Oferta Agregada.pdf",
            fileSize: 1085509,
            index: 0,
            type: "file",
            mimeType: "application/pdf",
            downloadPath: "/api/files/1510/58516/0",
          },
        ],
      },
    ],
  },
];

describe("Canonical RAG & Automatic PDF Discovery Engine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetPdfCacheForTesting();
  });

  it("constructs canonical source and chunk IDs", () => {
    const fileSourceId = createAcademicSourceId({
      type: "file",
      courseId: 1510,
      moduleId: 58516,
      contentIndex: 0,
    });
    expect(fileSourceId).toBe("file:1510:58516:0");

    const moduleSourceId = createAcademicSourceId({
      type: "module",
      courseId: 1510,
      moduleId: 58516,
    });
    expect(moduleSourceId).toBe("module:1510:58516");

    const chunkId = createAcademicChunkId(fileSourceId, 0);
    expect(chunkId).toBe("file:1510:58516:0:chunk:0");
  });

  it("chunks long text cleanly with overlap", () => {
    const text = "A ".repeat(2000);
    const chunks = chunkText(text, 500, 50);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].length).toBeLessThanOrEqual(500);
  });

  it("hydrates PDF source and caches chunks idempotently (CACHE HIT on repeat)", async () => {
    const sourceId = "file:1510:58516:0";

    const res1 = await ensureAcademicSourceReady({
      userId: 9,
      courseId: 1510,
      sourceId,
      title: "Demanda Agregada y Oferta Agregada.pdf",
      filename: "Demanda Agregada y Oferta Agregada.pdf",
      fileUrl: "/api/files/1510/58516/0",
      moodleToken: "valid_token",
      remoteFingerprint: "fingerprint_v1",
    });

    expect(res1.source.textStatus).toBe("ready");
    expect(res1.chunks).toHaveLength(1);
    expect(res1.chunks[0].id).toBe("file:1510:58516:0:chunk:0");

    // Repeat hydration with same fingerprint
    const res2 = await ensureAcademicSourceReady({
      userId: 9,
      courseId: 1510,
      sourceId,
      title: "Demanda Agregada y Oferta Agregada.pdf",
      filename: "Demanda Agregada y Oferta Agregada.pdf",
      fileUrl: "/api/files/1510/58516/0",
      moodleToken: "valid_token",
      remoteFingerprint: "fingerprint_v1",
    });

    expect(res2).toBe(res1);
  });

  it("ranks candidate PDFs by metadata relevance for autodiscovery", () => {
    const candidates: CandidatePdf[] = [
      {
        sourceId: "file:1510:100:0",
        moduleId: 100,
        contentIndex: 0,
        title: "Programa_de_Materia.pdf",
        filename: "Programa_de_Materia.pdf",
        sectionName: "General",
        fileUrl: "/url1",
        score: 0,
      },
      {
        sourceId: "file:1510:58516:0",
        moduleId: 58516,
        contentIndex: 0,
        title: "Demanda Agregada y Oferta Agregada.pdf",
        filename: "Demanda Agregada y Oferta Agregada.pdf",
        sectionName: "Unidad VI: Macroeconomía",
        fileUrl: "/url2",
        score: 0,
      },
    ];

    const ranked = rankCandidatePdfSources({
      question: "¿Cómo define el material la demanda agregada?",
      candidates,
    });

    expect(ranked).toHaveLength(1);
    expect(ranked[0].sourceId).toBe("file:1510:58516:0");
  });

  it("automatically discovers and hydrates PDF without manual selection (Phase 2)", async () => {
    const question = "¿Cómo define el material la demanda agregada?";

    const retrieved = await buildAcademicContextWithDiscovery({
      userId: 9,
      courseId: 1510,
      question,
      sections: mockSections,
      moodleToken: "valid_token",
      maxCharacters: 4000,
    });

    expect(retrieved.length).toBeGreaterThan(0);
    const pdfFound = retrieved.find(
      (source) => source.title === "Demanda Agregada y Oferta Agregada.pdf",
    );
    expect(pdfFound).toBeDefined();
    expect(pdfFound?.text).toContain("demanda agregada representa");
  });

  it("respects explicit source selection when user checks checkboxes", async () => {
    const explicitSources = [
      {
        id: "section:1510:101",
        userId: 9,
        courseId: 1510,
        title: "Unidad VI",
        type: "section" as const,
        text: "Solo esta sección está autorizada por selección explícita.",
      },
    ];

    const retrieved = await buildAcademicContextWithDiscovery({
      userId: 9,
      courseId: 1510,
      question: "¿Qué dice la sección?",
      sections: mockSections,
      moodleToken: "valid_token",
      explicitSources,
      maxCharacters: 4000,
    });

    expect(retrieved).toHaveLength(1);
    expect(retrieved[0].id).toBe("section:1510:101");
  });

  it("disables automatic discovery when explicit sources are selected but fail to match", async () => {
    const explicitSources = [
      {
        id: "section:1510:999",
        userId: 9,
        courseId: 1510,
        title: "Sección Irrelevante",
        type: "section" as const,
        text: "Contenido sin relación con la pregunta.",
      },
    ];

    const retrieved = await buildAcademicContextWithDiscovery({
      userId: 9,
      courseId: 1510,
      question: "¿Cómo define el material la demanda agregada?",
      sections: mockSections,
      moodleToken: "valid_token",
      explicitSources,
      maxCharacters: 4000,
    });

    // Explicit selection MUST NOT trigger auto-discovery for unselected PDF
    expect(retrieved).toHaveLength(0);
  });

  it("prunes server PDF cache based on TTL and LRU limits (RH-05)", async () => {
    const { ensureAcademicSourceReady, pruneServerPdfCache } =
      await import("./canonical-rag");

    const s1 = await ensureAcademicSourceReady({
      userId: 9,
      courseId: 1510,
      sourceId: "file:1510:100:0",
      moduleId: 100,
      contentIndex: 0,
      title: "File 1",
      fileUrl: "/url1",
      moodleToken: "valid_token",
      remoteFingerprint: "fp1",
    });

    const s2 = await ensureAcademicSourceReady({
      userId: 9,
      courseId: 1510,
      sourceId: "file:1510:101:0",
      moduleId: 101,
      contentIndex: 0,
      title: "File 2",
      fileUrl: "/url2",
      moodleToken: "valid_token",
      remoteFingerprint: "fp2",
    });

    expect(s1.source.textStatus).toBe("ready");
    expect(s2.source.textStatus).toBe("ready");

    // Prune with maxEntries = 1
    pruneServerPdfCache(Date.now(), 24 * 3600 * 1000, 1, 50 * 1024 * 1024);

    // Oldest entry (s1) should be pruned, retaining s2
    const s2Recheck = await ensureAcademicSourceReady({
      userId: 9,
      courseId: 1510,
      sourceId: "file:1510:101:0",
      moduleId: 101,
      contentIndex: 0,
      title: "File 2",
      fileUrl: "/url2",
      moodleToken: "valid_token",
      remoteFingerprint: "fp2",
    });
    expect(s2Recheck).toBe(s2);
  });
});
