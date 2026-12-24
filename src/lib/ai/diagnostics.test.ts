import { describe, expect, it } from "vitest";

import {
  buildDiagnosticChunks,
  buildPdfDiagnosticCacheKey,
  classifyDiagnosticText,
  chooseDiagnosticTerm,
} from "@/lib/ai/diagnostics";

describe("AI diagnostic pipeline helpers", () => {
  it("creates non-empty chunks with stable source metadata", () => {
    const chunks = buildDiagnosticChunks({
      text: "Costo marginal. ".repeat(20),
      userId: 7,
      courseId: 1844,
      moduleId: 9,
      fileId: "file:9:0",
      maxCharacters: 40,
    });

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.text.trim().length > 0)).toBe(true);
    expect(chunks[0]).toMatchObject({
      userId: 7,
      courseId: 1844,
      moduleId: 9,
      fileId: "file:9:0",
      chunkIndex: 0,
    });
  });

  it("classifies insufficient extracted text without sending it to AI", () => {
    expect(classifyDiagnosticText(2)).toBe("SCANNED_OR_NO_TEXT");
    expect(classifyDiagnosticText(21)).toBe("OK");
  });

  it("chooses a meaningful frequent term for the automatic retrieval probe", () => {
    expect(
      chooseDiagnosticTerm(
        "de la para costos costos costos elasticidad elasticidad",
      ),
    ).toBe("costos");
  });

  it("namespaces PDF extraction cache by user, course, file and content hash", () => {
    const first = buildPdfDiagnosticCacheKey({
      userId: 7,
      courseId: 1844,
      fileId: "file:9:0",
      contentHash: "a",
    });
    const changed = buildPdfDiagnosticCacheKey({
      userId: 7,
      courseId: 1844,
      fileId: "file:9:0",
      contentHash: "b",
    });
    const otherUser = buildPdfDiagnosticCacheKey({
      userId: 8,
      courseId: 1844,
      fileId: "file:9:0",
      contentHash: "a",
    });

    expect(first).not.toBe(changed);
    expect(first).not.toBe(otherUser);
  });
});
