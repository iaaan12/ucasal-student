import { describe, expect, it, vi } from "vitest";

const recoveryMode = vi.hoisted(() => ({
  value: "partial" as "partial" | "failed",
}));

vi.mock("pdf-parse", () => ({
  PDFParse: class MockPDFParse {
    async getText(): Promise<never> {
      const error = new Error("Invalid XRef stream");
      error.name = "FormatError";
      throw error;
    }

    async destroy(): Promise<void> {}
  },
}));

vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  getDocument: () => {
    if (recoveryMode.value === "failed") {
      const error = new Error("Invalid XRef stream during recovery");
      error.name = "FormatError";
      return {
        promise: Promise.reject(error),
        destroy: async () => {},
      };
    }
    return {
      promise: Promise.resolve({
        numPages: 2,
        getPage: async (pageNumber: number) => ({
          getTextContent: async () => {
            if (pageNumber === 2) {
              const error = new Error("Could not read page content");
              error.name = "FormatError";
              throw error;
            }
            return {
              items: [
                {
                  str: "Costos y desarrollo sostenible",
                  hasEOL: true,
                  transform: [1, 0, 0, 1, 0, 100],
                  height: 12,
                },
              ],
            };
          },
        }),
        destroy: async () => {},
      }),
      destroy: async () => {},
    };
  },
}));

import {
  classifyPdfParserError,
  describePdfParserError,
  extractPdfText,
} from "@/lib/pdf/extract";

describe("resilient PDF extraction", () => {
  it("falls back to PDF.js and preserves partial page metadata", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.5\nfixture");
    const result = await extractPdfText(bytes);

    expect(result).toMatchObject({
      status: "partial",
      engine: "pdfjs-recovery",
      subtype: "PDF_PARTIAL_RECOVERY",
      pages: 2,
      pagesExtracted: 1,
      pagesFailed: [2],
      inputBytes: bytes.byteLength,
      parserInputBytes: bytes.byteLength,
      bytesMatch: true,
      pageTexts: [{ page: 1, text: "Costos y desarrollo sostenible" }],
    });
    expect(result.text).toContain("desarrollo sostenible");
    expect(result.primaryError?.name).toBe("FormatError");
    expect(result.recoveryError?.name).toBe("FormatError");
  });

  it("classifies and sanitizes parser errors without secrets or stacks", () => {
    const details = describePdfParserError({
      name: "FormatError",
      message:
        "Invalid XRef stream https://campus.example/file.pdf?token=secret token=secret",
      cause: new Error("nested parser detail"),
    });

    expect(classifyPdfParserError(details)).toBe("PDF_FORMAT_ERROR");
    expect(details.message).not.toContain("secret");
    expect(details.message).toContain("token=[redacted]");
    expect(details).not.toHaveProperty("stack");
    expect(details.cause?.message).toBe("nested parser detail");
  });

  it("distinguishes password and worker failures", () => {
    expect(
      classifyPdfParserError(
        describePdfParserError({
          name: "PasswordException",
          message: "No password supplied",
        }),
      ),
    ).toBe("PDF_PASSWORD_PROTECTED");
    expect(
      classifyPdfParserError(
        describePdfParserError({
          name: "WorkerError",
          message: "Worker stopped",
        }),
      ),
    ).toBe("PDF_WORKER_ERROR");
  });

  it("reports both parser failures without sending empty text onward", async () => {
    recoveryMode.value = "failed";
    try {
      const bytes = new TextEncoder().encode("%PDF-1.5\nfixture");
      await expect(extractPdfText(bytes)).rejects.toMatchObject({
        code: "UNREADABLE",
        details: {
          subtype: "PDF_FORMAT_ERROR",
          primaryError: { name: "FormatError" },
          recoveryError: { name: "FormatError" },
          bytesMatch: true,
        },
      });
    } finally {
      recoveryMode.value = "partial";
    }
  });
});
