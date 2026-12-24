import { createHash } from "node:crypto";

import { PDFParse } from "pdf-parse";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type {
  PDFDocumentProxy,
  TextContent,
  TextItem,
} from "pdfjs-dist/types/src/display/api.js";
import { ensurePdfWorkerInitialized } from "@/lib/pdf/pdf-runtime";

export const MAX_PDF_BYTES = 15 * 1024 * 1024;
export const MIN_EXTRACTED_TEXT_CHARACTERS = 20;

export type PdfSignature = "pdf" | "html" | "unknown";

export type PdfExtractionStatus = "ok" | "partial" | "no_text" | "failed";

export type PdfExtractionEngine = "pdf-parse" | "pdfjs-recovery";

export type PdfExtractionSubtype =
  | "PDF_INVALID"
  | "PDF_FORMAT_ERROR"
  | "PDF_PASSWORD_PROTECTED"
  | "PDF_PARSER_ERROR"
  | "PDF_WORKER_ERROR"
  | "PDF_NO_TEXT"
  | "PDF_SCANNED_OR_NO_TEXT"
  | "PDF_PARTIAL_RECOVERY"
  | "PDF_OK";

export type PdfParserErrorDetails = {
  name: string;
  constructorName: string;
  message: string;
  cause?: {
    name: string;
    constructorName: string;
    message: string;
  };
};

export type ExtractedPdfPage = {
  page: number;
  text: string;
};

export type PdfTextResult = {
  text: string;
  pages: number;
  pagesExtracted: number;
  pagesFailed: number[];
  pageTexts: ExtractedPdfPage[];
  hasText: boolean;
  rawCharacters: number;
  normalizedCharacters: number;
  words: number;
  contentHash: string;
  status: PdfExtractionStatus;
  engine: PdfExtractionEngine;
  subtype: PdfExtractionSubtype;
  warnings: string[];
  inputBytes: number;
  parserInputBytes: number;
  inputHash: string;
  parserInputHash: string;
  bytesMatch: boolean;
  primaryError?: PdfParserErrorDetails;
  recoveryError?: PdfParserErrorDetails;
};

export class PdfExtractionError extends Error {
  constructor(
    readonly code: "TOO_LARGE" | "INVALID_PDF" | "UNREADABLE",
    readonly details?: {
      subtype?: PdfExtractionSubtype;
      primaryError?: PdfParserErrorDetails;
      recoveryError?: PdfParserErrorDetails;
      inputBytes?: number;
      parserInputBytes?: number;
      inputHash?: string;
      parserInputHash?: string;
      bytesMatch?: boolean;
    },
  ) {
    super(code);
    this.name = "PdfExtractionError";
  }
}

function safeParserMessage(value: string): string {
  return value
    .replace(/https?:\/\/[^\s)]+/giu, "[url]")
    .replace(/(token|wstoken|privatetoken)=[^\s&]+/giu, "$1=[redacted]")
    .replace(/[\r\n\t]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 500);
}

function errorName(error: unknown): string {
  if (error && typeof error === "object" && "name" in error) {
    const name = (error as { name?: unknown }).name;
    if (typeof name === "string" && name.trim()) return name.trim();
  }
  return "Error";
}

function errorConstructorName(error: unknown): string {
  if (error && typeof error === "object") {
    const constructor = (error as { constructor?: unknown }).constructor;
    if (
      constructor &&
      typeof constructor === "function" &&
      "name" in constructor &&
      typeof constructor.name === "string" &&
      constructor.name.trim()
    ) {
      return constructor.name;
    }
  }
  return "Error";
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return safeParserMessage(error.message);
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return safeParserMessage(message);
  }
  return safeParserMessage(String(error));
}

export function describePdfParserError(error: unknown): PdfParserErrorDetails {
  const cause =
    error && typeof error === "object" && "cause" in error
      ? (error as { cause?: unknown }).cause
      : undefined;
  return {
    name: errorName(error),
    constructorName: errorConstructorName(error),
    message: errorMessage(error),
    ...(cause
      ? {
          cause: {
            name: errorName(cause),
            constructorName: errorConstructorName(cause),
            message: errorMessage(cause),
          },
        }
      : {}),
  };
}

export function classifyPdfParserError(
  details: PdfParserErrorDetails,
): PdfExtractionSubtype {
  const value =
    `${details.name} ${details.constructorName} ${details.message} ${details.cause?.name ?? ""} ${details.cause?.constructorName ?? ""} ${details.cause?.message ?? ""}`.toLowerCase();
  if (value.includes("password")) return "PDF_PASSWORD_PROTECTED";
  if (value.includes("format") || value.includes("xref"))
    return "PDF_FORMAT_ERROR";
  if (value.includes("invalidpdf") || value.includes("invalid pdf"))
    return "PDF_INVALID";
  if (value.includes("worker")) return "PDF_WORKER_ERROR";
  return "PDF_PARSER_ERROR";
}

export function detectPdfSignature(data: Uint8Array): PdfSignature {
  const header = new TextDecoder("latin1").decode(data.slice(0, 256));
  if (header.startsWith("%PDF-")) return "pdf";

  const normalized = header
    .replace(/^\uFEFF/gu, "")
    .trimStart()
    .toLowerCase();
  if (
    normalized.startsWith("<!doctype html") ||
    normalized.startsWith("<html")
  ) {
    return "html";
  }
  return "unknown";
}

export function normalizePdfText(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

export function hashPdfBytes(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function wordsCount(text: string): number {
  return text ? text.split(/\s+/u).length : 0;
}

function classifyNoText(
  text: string,
): "PDF_NO_TEXT" | "PDF_SCANNED_OR_NO_TEXT" {
  return text.length === 0 ? "PDF_NO_TEXT" : "PDF_SCANNED_OR_NO_TEXT";
}

function baseResult(input: {
  inputBytes: number;
  inputHash: string;
  parserInputBytes: number;
  parserInputHash: string;
  text: string;
  pages: number;
  pagesExtracted: number;
  pagesFailed: number[];
  pageTexts: ExtractedPdfPage[];
  status: PdfExtractionStatus;
  engine: PdfExtractionEngine;
  subtype: PdfExtractionSubtype;
  warnings?: string[];
  primaryError?: PdfParserErrorDetails;
  recoveryError?: PdfParserErrorDetails;
}): PdfTextResult {
  const text = normalizePdfText(input.text);
  return {
    text,
    pages: input.pages,
    pagesExtracted: input.pagesExtracted,
    pagesFailed: input.pagesFailed,
    pageTexts: input.pageTexts,
    hasText: text.length > MIN_EXTRACTED_TEXT_CHARACTERS,
    rawCharacters: input.text.length,
    normalizedCharacters: text.length,
    words: wordsCount(text),
    contentHash: input.inputHash,
    status: input.status,
    engine: input.engine,
    subtype: input.subtype,
    warnings: input.warnings ?? [],
    inputBytes: input.inputBytes,
    parserInputBytes: input.parserInputBytes,
    inputHash: input.inputHash,
    parserInputHash: input.parserInputHash,
    bytesMatch: input.inputHash === input.parserInputHash,
    ...(input.primaryError ? { primaryError: input.primaryError } : {}),
    ...(input.recoveryError ? { recoveryError: input.recoveryError } : {}),
  };
}

function isTextItem(item: TextContent["items"][number]): item is TextItem {
  return "str" in item && typeof item.str === "string";
}

function pageItemsToText(items: TextContent["items"]): string {
  let text = "";
  for (const item of items) {
    if (!isTextItem(item) || !item.str) continue;
    if (text && !text.endsWith(" ") && !text.endsWith("\n")) text += " ";
    text += item.str;
    if (item.hasEOL) text += "\n";
  }
  return normalizePdfText(text);
}

type RecoveryResult = {
  pages: number;
  pagesExtracted: number;
  pagesFailed: number[];
  pageTexts: ExtractedPdfPage[];
  text: string;
  failedError?: PdfParserErrorDetails;
};

async function recoverWithPdfJs(data: Uint8Array): Promise<RecoveryResult> {
  const loadingTask = getDocument({
    data,
    stopAtErrors: false,
  });
  let document: PDFDocumentProxy | undefined;
  try {
    document = await loadingTask.promise;
    const pageTexts: ExtractedPdfPage[] = [];
    const pagesFailed: number[] = [];
    let failedError: PdfParserErrorDetails | undefined;
    for (let page = 1; page <= document.numPages; page += 1) {
      try {
        const pageProxy = await document.getPage(page);
        const textContent = await pageProxy.getTextContent();
        const text = pageItemsToText(textContent.items);
        pageTexts.push({ page, text });
      } catch (error) {
        pagesFailed.push(page);
        failedError ??= describePdfParserError(error);
      }
    }
    const text = pageTexts
      .map((page) => page.text)
      .filter(Boolean)
      .join(" ");
    return {
      pages: document.numPages,
      pagesExtracted: pageTexts.length,
      pagesFailed,
      pageTexts,
      text,
      ...(failedError ? { failedError } : {}),
    };
  } finally {
    if (document) {
      await document.destroy().catch(() => undefined);
    } else {
      await loadingTask.destroy().catch(() => undefined);
    }
  }
}

async function extractWithPdfParse(data: Uint8Array): Promise<PdfTextResult> {
  const inputBytes = data.byteLength;
  const inputHash = hashPdfBytes(data);
  const parser = new PDFParse({ data });
  try {
    const result = await parser.getText();
    const pageTexts = result.pages.map((page) => ({
      page: page.num,
      text: normalizePdfText(page.text),
    }));
    const normalized = normalizePdfText(result.text);
    return baseResult({
      inputBytes,
      inputHash,
      parserInputBytes: inputBytes,
      parserInputHash: inputHash,
      text: result.text,
      pages: result.total,
      pagesExtracted: pageTexts.length,
      pagesFailed: [],
      pageTexts,
      status:
        normalized.length > MIN_EXTRACTED_TEXT_CHARACTERS ? "ok" : "no_text",
      engine: "pdf-parse",
      subtype:
        normalized.length > MIN_EXTRACTED_TEXT_CHARACTERS
          ? "PDF_OK"
          : classifyNoText(normalized),
    });
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

export async function extractPdfText(data: Uint8Array): Promise<PdfTextResult> {
  ensurePdfWorkerInitialized();
  if (data.byteLength > MAX_PDF_BYTES)
    throw new PdfExtractionError("TOO_LARGE");
  if (detectPdfSignature(data) !== "pdf") {
    throw new PdfExtractionError("INVALID_PDF");
  }

  const inputHash = hashPdfBytes(data);
  const primaryInput = data.slice();
  const parserInputHash = hashPdfBytes(primaryInput);
  let primaryError: PdfParserErrorDetails;
  try {
    const result = await extractWithPdfParse(primaryInput);
    return {
      ...result,
      inputHash,
      parserInputHash,
      contentHash: inputHash,
      bytesMatch: inputHash === parserInputHash,
    };
  } catch (error) {
    primaryError = describePdfParserError(error);
  }

  const recoveryInput = data.slice();
  const recoveryInputBytes = recoveryInput.byteLength;
  const recoveryInputHash = hashPdfBytes(recoveryInput);
  try {
    const recovery = await recoverWithPdfJs(recoveryInput);
    const normalized = normalizePdfText(recovery.text);
    const hasText = normalized.length > MIN_EXTRACTED_TEXT_CHARACTERS;
    const partial = recovery.pagesFailed.length > 0;
    if (recovery.pagesExtracted === 0 && !hasText) {
      throw new Error("PDF_RECOVERY_NO_PAGES");
    }
    const result = baseResult({
      inputBytes: data.byteLength,
      inputHash,
      parserInputBytes: recoveryInputBytes,
      parserInputHash: recoveryInputHash,
      text: recovery.text,
      pages: recovery.pages,
      pagesExtracted: recovery.pagesExtracted,
      pagesFailed: recovery.pagesFailed,
      pageTexts: recovery.pageTexts,
      status: hasText ? (partial ? "partial" : "ok") : "no_text",
      engine: "pdfjs-recovery",
      subtype: hasText
        ? partial
          ? "PDF_PARTIAL_RECOVERY"
          : "PDF_OK"
        : classifyNoText(normalized),
      warnings: [
        "PRIMARY_PARSER_FAILED",
        ...(partial ? ["PDF_PARTIAL_RECOVERY"] : []),
      ],
      primaryError,
      ...(recovery.failedError ? { recoveryError: recovery.failedError } : {}),
    });
    return {
      ...result,
      inputHash,
      parserInputHash,
      contentHash: inputHash,
      bytesMatch: inputHash === parserInputHash,
    };
  } catch (error) {
    const recoveryError = describePdfParserError(error);
    const subtype = classifyPdfParserError(primaryError);
    throw new PdfExtractionError("UNREADABLE", {
      subtype,
      primaryError,
      recoveryError,
      inputBytes: data.byteLength,
      parserInputBytes: recoveryInputBytes,
      inputHash,
      parserInputHash: recoveryInputHash,
      bytesMatch: inputHash === recoveryInputHash,
    });
  }
}
