import { describe, expect, it } from "vitest";

import {
  detectPdfSignature,
  extractPdfText,
  MAX_PDF_BYTES,
  normalizePdfText,
  PdfExtractionError,
} from "@/lib/pdf/extract";

function makeTinyPdf(): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length 76 >>\nstream\nBT\n/F1 12 Tf\n72 200 Td\n(Costos marginales y desarrollo sostenible) Tj\nET\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n `)
    .join("\n");
  body += `\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(body);
}

describe("PDF text extraction guardrails", () => {
  it("detects PDF signatures and HTML masquerading as a file", () => {
    expect(detectPdfSignature(new TextEncoder().encode("%PDF-1.7"))).toBe(
      "pdf",
    );
    expect(
      detectPdfSignature(new TextEncoder().encode("<!DOCTYPE html><html>")),
    ).toBe("html");
    expect(detectPdfSignature(new TextEncoder().encode("not a pdf"))).toBe(
      "unknown",
    );
  });

  it("normalizes whitespace without destroying academic symbols or accents", () => {
    expect(normalizePdfText("Costo\n\n marginal: ΔC / ΔQ — producción")).toBe(
      "Costo marginal: ΔC / ΔQ — producción",
    );
  });

  it("rejects non-PDF bytes before parsing", async () => {
    await expect(
      extractPdfText(new TextEncoder().encode("not a pdf")),
    ).rejects.toMatchObject({ code: "INVALID_PDF" });
  });

  it("extracts text and metadata from a normal PDF fixture", async () => {
    const result = await extractPdfText(makeTinyPdf());

    expect(result).toMatchObject({
      pages: 1,
      hasText: true,
      status: "ok",
      engine: "pdf-parse",
      subtype: "PDF_OK",
      pagesExtracted: 1,
      pagesFailed: [],
      bytesMatch: true,
      normalizedCharacters: expect.any(Number),
      words: expect.any(Number),
      contentHash: expect.stringMatching(/^[a-f0-9]{64}$/u),
    });
    expect(result.text).toContain("Costos");
    expect(result.pageTexts).toEqual([
      expect.objectContaining({
        page: 1,
        text: expect.stringContaining("Costos"),
      }),
    ]);
  });

  it("rejects oversized PDFs", async () => {
    const bytes = new Uint8Array(MAX_PDF_BYTES + 1);
    bytes.set(new TextEncoder().encode("%PDF-"));
    await expect(extractPdfText(bytes)).rejects.toBeInstanceOf(
      PdfExtractionError,
    );
  });

  it("documents that extraction failures are explicit", () => {
    expect(new PdfExtractionError("UNREADABLE").code).toBe("UNREADABLE");
  });
});
