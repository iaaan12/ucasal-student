import { randomUUID } from "node:crypto";
import { z } from "zod";

import {
  buildDiagnosticChunks,
  buildPdfDiagnosticCacheKey,
  chooseDiagnosticTerm,
} from "@/lib/ai/diagnostics";
import {
  retrieveCourseContext,
  type CourseKnowledgeSource,
  type RetrievedCourseSource,
} from "@/lib/ai/retrieval";
import {
  buildCourseQuestionPrompt,
  COURSE_QA_SYSTEM_PROMPT,
} from "@/lib/ai/prompts";
import { courseAnswerSchema } from "@/lib/ai/schemas";
import { createAIProvider, AIProviderError } from "@/lib/ai/provider";
import {
  getAiConfig,
  getMoodleBaseUrl,
  getMoodleTimeoutMs,
} from "@/lib/config/server";
import {
  findRawCourseFile,
  getRawCourseContents,
} from "@/lib/moodle/course-content";
import { getCourseContents } from "@/lib/moodle/course-content";
import {
  fetchMoodleFileDiagnostics,
  type MoodleFileFetchDiagnostics,
} from "@/lib/moodle/files";
import { MoodleError } from "@/lib/moodle/errors";
import {
  detectPdfSignature,
  extractPdfText,
  hashPdfBytes,
  MAX_PDF_BYTES,
  PdfExtractionError,
  type PdfExtractionEngine,
  type PdfExtractionSubtype,
  type PdfParserErrorDetails,
  type PdfSignature,
  type PdfTextResult,
} from "@/lib/pdf/extract";
import type { Course, CourseSection } from "@/lib/moodle/types";

const pdfFilenamePattern = /\.pdf$/iu;

export type PdfDiagnosticFileOption = {
  courseId: number;
  sectionId: number;
  sectionName: string;
  moduleId: number;
  moduleName: string;
  contentIndex: number;
  filename: string;
  mimeType?: string;
  size?: number;
  fileId: string;
  searchIndexFileId: string;
};

export type PdfDiagnosticReport = {
  requestId: string;
  course: { id: number; name: string };
  userId: number;
  file: PdfDiagnosticFileOption;
  fetch: {
    status: "OK" | "FAILED";
    httpStatus?: number;
    contentType?: string;
    contentLength?: number;
    bytes: number;
    downloadHash?: string;
    signature: PdfSignature;
    firstBytes: string;
    lastBytes: string;
    requestedHostname?: string;
    redirected: boolean;
    redirectHostname?: string;
    error?: string;
  };
  extraction: {
    parser: "pdf-parse";
    status: "OK" | "PARTIAL" | "FAILED";
    classification: "OK" | "SCANNED_OR_NO_TEXT" | "EXTRACTION_FAILED";
    subtype?: PdfExtractionSubtype | "UNREADABLE_PDF";
    engine?: PdfExtractionEngine;
    inputBytes?: number;
    parserInputBytes?: number;
    inputHash?: string;
    parserInputHash?: string;
    bytesMatch?: boolean;
    primary?: PdfDiagnosticParserAttempt;
    recovery?: PdfDiagnosticParserAttempt;
    pagesExtracted?: number;
    pagesFailed?: number[];
    warnings?: string[];
    pages?: number;
    rawCharacters?: number;
    normalizedCharacters?: number;
    words?: number;
    preview?: string;
    error?: string;
  };
  chunking: {
    maxChars: number;
    generated: number;
    chunks: Array<{ index: number; chars: number; preview: string }>;
  };
  indexing: {
    status: "OK" | "NOT_INDEXED" | "NOT_CHECKED";
    documents: number;
    chunksIndexed: number;
    expectedFileId: string;
    actualFileDocumentIds: string[];
    userId: number;
    courseId: number;
    note: string;
  };
  retrieval: {
    query: string;
    currentAskRelevantSources: number;
    currentAskRelevantChunks: number;
    chunkProbeRelevant: number;
    currentAskResults: Array<DiagnosticRetrievedSource>;
    chunkProbeResults: Array<DiagnosticRetrievedSource>;
    contextCharacters: number;
    estimatedTokens: number;
    contextPreview: string;
    status: "OK" | "RETRIEVAL_EMPTY" | "NO_TEXT";
  };
  ai: {
    status: "NOT_RUN" | "OK" | "FAILED";
    requestId: string;
    parsed: boolean;
    providerHttpStatus?: number;
    responseCharacters?: number;
    citationsReturned?: number;
    citationsAccepted?: number;
    citationsRejected?: number;
    answer?: string;
    error?: string;
  };
  diagnosis:
    | "A_PDF_FETCH_FAILED"
    | "B_PDF_NOT_PDF"
    | "C_PDF_NO_TEXT"
    | "D_EXTRACTION_FAILED"
    | "E_CHUNKING_FAILED"
    | "F_INDEXING_FAILED"
    | "G_RETRIEVAL_EMPTY"
    | "H_CONTEXT_EMPTY"
    | "I_PROVIDER_FAILED"
    | "J_RESPONSE_SCHEMA_FAILED"
    | "K_UI_RENDER_FAILED"
    | "OK";
  contentHash?: string;
  cacheKey?: string;
};

export type PdfCompatibilityEntry = {
  file: PdfDiagnosticFileOption;
  primary: "OK" | "FAILED" | "—";
  recovery: "OK" | "PARTIAL" | "FAILED" | "—";
  subtype?: PdfExtractionSubtype | "UNREADABLE_PDF";
  pages?: number;
  pagesExtracted?: number;
  pagesFailed?: number[];
  error?: string;
};

export type PdfCompatibilityReport = {
  course: { id: number; name: string };
  total: number;
  primarySuccess: number;
  recoverySuccess: number;
  partial: number;
  unreadable: number;
  scanned: number;
  files: PdfCompatibilityEntry[];
};

type DiagnosticRetrievedSource = {
  id: string;
  title: string;
  score: number;
  chars: number;
  chunkIndex?: number;
  preview: string;
};

type PdfDiagnosticParserAttempt = {
  engine: "pdf-parse" | "pdfjs-dist";
  status: "OK" | "PARTIAL" | "FAILED";
  errorType?: string;
  constructorName?: string;
  message?: string;
  causeName?: string;
  causeMessage?: string;
  pages?: number;
  pagesExtracted?: number;
  pagesFailed?: number[];
};

type PdfAnalysisInput = {
  token: string;
  userId: number;
  course: Course;
  moduleId: number;
  contentIndex: number;
  query?: string;
  question?: string;
  indexedDocumentIds?: string[];
};

function firstBytes(bytes: Uint8Array): string {
  const sample = bytes.slice(0, 16);
  const ascii = Array.from(sample, (byte) =>
    byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : ".",
  ).join("");
  const hex = Array.from(sample, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join(" ");
  return `${ascii} (${hex})`;
}

function lastBytes(bytes: Uint8Array): string {
  const sample = bytes.slice(Math.max(0, bytes.byteLength - 16));
  const ascii = Array.from(sample, (byte) =>
    byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : ".",
  ).join("");
  const hex = Array.from(sample, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join(" ");
  return `${ascii} (${hex})`;
}

function fileId(courseId: number, moduleId: number, contentIndex: number) {
  return `file:${moduleId}:${contentIndex}`;
}

function searchFileId(
  courseId: number,
  moduleId: number,
  contentIndex: number,
) {
  return `file:${courseId}:${moduleId}:${contentIndex}`;
}

function fileOptions(
  courseId: number,
  sections: readonly CourseSection[],
): PdfDiagnosticFileOption[] {
  return sections.flatMap((section) =>
    section.modules.flatMap((module) =>
      module.contents.flatMap((content) => {
        const isPdf =
          content.mimeType === "application/pdf" ||
          pdfFilenamePattern.test(content.filename);
        if (!isPdf) return [];
        return [
          {
            courseId,
            sectionId: section.id,
            sectionName: section.name,
            moduleId: module.id,
            moduleName: module.name,
            contentIndex: content.index,
            filename: content.filename,
            ...(content.mimeType ? { mimeType: content.mimeType } : {}),
            ...(content.fileSize !== undefined
              ? { size: content.fileSize }
              : {}),
            fileId: fileId(courseId, module.id, content.index),
            searchIndexFileId: searchFileId(courseId, module.id, content.index),
          },
        ];
      }),
    ),
  );
}

export async function listPdfDiagnosticFiles(
  token: string,
  courseId: number,
): Promise<{ sections: CourseSection[]; files: PdfDiagnosticFileOption[] }> {
  const sections = await getCourseContents(token, courseId);
  return { sections, files: fileOptions(courseId, sections) };
}

export async function runPdfCompatibilityForDevelopment(input: {
  token: string;
  course: Course;
}): Promise<PdfCompatibilityReport> {
  const { files } = await listPdfDiagnosticFiles(input.token, input.course.id);
  const raw = await getRawCourseContents(input.token, input.course.id);
  const entries: PdfCompatibilityEntry[] = [];

  for (const file of files) {
    const rawFile = findRawCourseFile(raw, file.moduleId, file.contentIndex);
    if (!rawFile?.fileurl) {
      entries.push({
        file,
        primary: "FAILED",
        recovery: "—",
        subtype: "UNREADABLE_PDF",
        error: "FILE_NOT_FOUND",
      });
      continue;
    }

    let fetched: MoodleFileFetchDiagnostics;
    try {
      fetched = await fetchMoodleFileDiagnostics({
        fileUrl: rawFile.fileurl,
        token: input.token,
        baseUrl: getMoodleBaseUrl(),
        timeoutMs: getMoodleTimeoutMs(),
        maxBytes: MAX_PDF_BYTES,
      });
    } catch (error) {
      entries.push({
        file,
        primary: "FAILED",
        recovery: "—",
        subtype: "UNREADABLE_PDF",
        error: errorCode(error),
      });
      continue;
    }

    if (
      fetched.status < 200 ||
      fetched.status >= 300 ||
      detectPdfSignature(fetched.bytes) !== "pdf"
    ) {
      entries.push({
        file,
        primary: "FAILED",
        recovery: "—",
        subtype: "PDF_INVALID",
        error:
          fetched.status < 200 || fetched.status >= 300
            ? `HTTP_${fetched.status}`
            : "INVALID_SIGNATURE",
      });
      continue;
    }

    try {
      const extracted = await extractPdfText(fetched.bytes);
      entries.push({
        file,
        primary: extracted.engine === "pdf-parse" ? "OK" : "FAILED",
        recovery:
          extracted.engine === "pdfjs-recovery"
            ? extracted.status === "partial"
              ? "PARTIAL"
              : "OK"
            : "—",
        subtype: extracted.subtype,
        pages: extracted.pages,
        pagesExtracted: extracted.pagesExtracted,
        pagesFailed: extracted.pagesFailed,
      });
    } catch (error) {
      entries.push({
        file,
        primary: "FAILED",
        recovery: error instanceof PdfExtractionError ? "FAILED" : "—",
        subtype:
          error instanceof PdfExtractionError
            ? (error.details?.subtype ?? "UNREADABLE_PDF")
            : "UNREADABLE_PDF",
        error: errorCode(error),
      });
    }
  }

  return {
    course: { id: input.course.id, name: input.course.name },
    total: entries.length,
    primarySuccess: entries.filter((entry) => entry.primary === "OK").length,
    recoverySuccess: entries.filter((entry) => entry.recovery === "OK").length,
    partial: entries.filter((entry) => entry.recovery === "PARTIAL").length,
    unreadable: entries.filter(
      (entry) =>
        entry.primary === "FAILED" &&
        entry.recovery !== "OK" &&
        entry.recovery !== "PARTIAL",
    ).length,
    scanned: entries.filter(
      (entry) =>
        entry.subtype === "PDF_NO_TEXT" ||
        entry.subtype === "PDF_SCANNED_OR_NO_TEXT",
    ).length,
    files: entries,
  };
}

function asRetrievedSources(
  sources: readonly RetrievedCourseSource[],
): DiagnosticRetrievedSource[] {
  return sources.map((source) => ({
    id: source.id,
    title: source.title,
    score: source.score,
    chars: source.text.length,
    ...(source.id.includes(":chunk:")
      ? { chunkIndex: Number(source.id.split(":chunk:").at(-1)) }
      : {}),
    preview: source.text.slice(0, 500),
  }));
}

function baseReport(input: PdfAnalysisInput, file: PdfDiagnosticFileOption) {
  const requestId = `req_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  return {
    requestId,
    course: { id: input.course.id, name: input.course.name },
    userId: input.userId,
    file,
  };
}

function errorCode(error: unknown): string {
  if (error instanceof MoodleError) return error.code;
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return "UNKNOWN";
}

function parserAttempt(
  engine: PdfDiagnosticParserAttempt["engine"],
  status: PdfDiagnosticParserAttempt["status"],
  details?: PdfParserErrorDetails,
  stats?: Pick<
    PdfDiagnosticParserAttempt,
    "pages" | "pagesExtracted" | "pagesFailed"
  >,
): PdfDiagnosticParserAttempt {
  return {
    engine,
    status,
    ...(stats?.pages !== undefined ? { pages: stats.pages } : {}),
    ...(stats?.pagesExtracted !== undefined
      ? { pagesExtracted: stats.pagesExtracted }
      : {}),
    ...(stats?.pagesFailed ? { pagesFailed: stats.pagesFailed } : {}),
    ...(details
      ? {
          errorType: details.name,
          constructorName: details.constructorName,
          message: details.message,
          ...(details.cause
            ? {
                causeName: details.cause.name,
                causeMessage: details.cause.message,
              }
            : {}),
        }
      : {}),
  };
}

function extractionReportFromResult(
  result: PdfTextResult,
): PdfDiagnosticReport["extraction"] {
  const recoveryStatus = result.status === "partial" ? "PARTIAL" : "OK";
  return {
    parser: "pdf-parse",
    status: recoveryStatus,
    classification: result.hasText ? "OK" : "SCANNED_OR_NO_TEXT",
    subtype: result.subtype,
    engine: result.engine,
    inputBytes: result.inputBytes,
    parserInputBytes: result.parserInputBytes,
    inputHash: result.inputHash,
    parserInputHash: result.parserInputHash,
    bytesMatch: result.bytesMatch,
    pages: result.pages,
    pagesExtracted: result.pagesExtracted,
    pagesFailed: result.pagesFailed,
    rawCharacters: result.rawCharacters,
    normalizedCharacters: result.normalizedCharacters,
    words: result.words,
    preview: result.text.slice(0, 1_000),
    ...(result.engine === "pdf-parse"
      ? {
          primary: parserAttempt("pdf-parse", "OK", undefined, {
            pages: result.pages,
            pagesExtracted: result.pagesExtracted,
            pagesFailed: result.pagesFailed,
          }),
        }
      : {
          primary: parserAttempt("pdf-parse", "FAILED", result.primaryError),
          recovery: parserAttempt(
            "pdfjs-dist",
            recoveryStatus,
            result.recoveryError,
            {
              pages: result.pages,
              pagesExtracted: result.pagesExtracted,
              pagesFailed: result.pagesFailed,
            },
          ),
        }),
    ...(result.warnings.length ? { warnings: result.warnings } : {}),
  };
}

function extractionReportFromError(
  error: unknown,
): PdfDiagnosticReport["extraction"] {
  const details =
    error instanceof PdfExtractionError ? error.details : undefined;
  const primary = details?.primaryError;
  const recovery = details?.recoveryError;
  return {
    parser: "pdf-parse",
    status: "FAILED",
    classification: "EXTRACTION_FAILED",
    subtype: details?.subtype ?? "UNREADABLE_PDF",
    ...(details?.inputBytes !== undefined
      ? { inputBytes: details.inputBytes }
      : {}),
    ...(details?.parserInputBytes !== undefined
      ? { parserInputBytes: details.parserInputBytes }
      : {}),
    ...(details?.inputHash ? { inputHash: details.inputHash } : {}),
    ...(details?.parserInputHash
      ? { parserInputHash: details.parserInputHash }
      : {}),
    ...(details?.bytesMatch !== undefined
      ? { bytesMatch: details.bytesMatch }
      : {}),
    ...(primary
      ? { primary: parserAttempt("pdf-parse", "FAILED", primary) }
      : {}),
    ...(recovery
      ? { recovery: parserAttempt("pdfjs-dist", "FAILED", recovery) }
      : {}),
    error: primary?.message ?? recovery?.message ?? errorCode(error),
  };
}

function emptyReport(
  input: PdfAnalysisInput,
  file: PdfDiagnosticFileOption,
  diagnosis: PdfDiagnosticReport["diagnosis"],
  fetch: PdfDiagnosticReport["fetch"],
  extraction: PdfDiagnosticReport["extraction"],
): PdfDiagnosticReport {
  const base = baseReport(input, file);
  return {
    ...base,
    fetch,
    extraction,
    chunking: {
      maxChars: getAiConfig().maxChunkChars,
      generated: 0,
      chunks: [],
    },
    indexing: {
      status: "NOT_CHECKED",
      documents: 0,
      chunksIndexed: 0,
      expectedFileId: file.searchIndexFileId,
      actualFileDocumentIds: [],
      userId: input.userId,
      courseId: input.course.id,
      note: "No se pudo llegar a la etapa de índice.",
    },
    retrieval: {
      query: input.query?.trim() ?? "",
      currentAskRelevantSources: 0,
      currentAskRelevantChunks: 0,
      chunkProbeRelevant: 0,
      currentAskResults: [],
      chunkProbeResults: [],
      contextCharacters: 0,
      estimatedTokens: 0,
      contextPreview: "",
      status: "NO_TEXT",
    },
    ai: {
      status: "NOT_RUN",
      requestId: base.requestId,
      parsed: false,
      error: "NO_CONTEXT",
    },
    diagnosis,
  };
}

function toFetchReport(
  fetch: MoodleFileFetchDiagnostics,
): PdfDiagnosticReport["fetch"] {
  return {
    status: fetch.status >= 200 && fetch.status < 300 ? "OK" : "FAILED",
    httpStatus: fetch.status,
    ...(fetch.contentType ? { contentType: fetch.contentType } : {}),
    ...(fetch.contentLength !== undefined
      ? { contentLength: fetch.contentLength }
      : {}),
    bytes: fetch.bytes.byteLength,
    downloadHash: hashPdfBytes(fetch.bytes),
    signature: detectPdfSignature(fetch.bytes),
    firstBytes: firstBytes(fetch.bytes),
    lastBytes: lastBytes(fetch.bytes),
    requestedHostname: fetch.requestedHostname,
    redirected: fetch.redirected,
    ...(fetch.redirectHostname
      ? { redirectHostname: fetch.redirectHostname }
      : {}),
  };
}

async function runAiProbe(input: {
  question: string;
  context: RetrievedCourseSource[];
}): Promise<PdfDiagnosticReport["ai"]> {
  const aiRequestId = `req_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  if (
    !input.context.length ||
    !input.context.some((source) => source.text.trim())
  ) {
    return {
      status: "NOT_RUN",
      requestId: aiRequestId,
      parsed: false,
      error: "NO_CONTEXT",
    };
  }

  let providerMetadata:
    { status: number; responseCharacters: number; parsed: boolean } | undefined;
  try {
    const result = await createAIProvider().generateJson(
      {
        systemPrompt: COURSE_QA_SYSTEM_PROMPT,
        userPrompt: buildCourseQuestionPrompt(input.question, input.context),
        maxOutputTokens: getAiConfig().maxOutputTokens,
      },
      courseAnswerSchema,
      undefined,
      (metadata) => {
        providerMetadata = metadata;
      },
    );
    const contextIds = new Set(input.context.map((source) => source.id));
    const acceptedCitationIds = result.citedSourceIds.filter((id) =>
      contextIds.has(id),
    );
    return {
      status: "OK",
      requestId: aiRequestId,
      parsed: true,
      ...(providerMetadata?.status !== undefined
        ? { providerHttpStatus: providerMetadata.status }
        : {}),
      responseCharacters:
        providerMetadata?.responseCharacters ?? result.answer.length,
      citationsReturned: result.citedSourceIds.length,
      citationsAccepted: acceptedCitationIds.length,
      citationsRejected: Math.max(
        0,
        result.citedSourceIds.length - acceptedCitationIds.length,
      ),
      answer: result.answer,
    };
  } catch (error) {
    return {
      status: "FAILED",
      requestId: aiRequestId,
      parsed: false,
      ...(providerMetadata?.status !== undefined
        ? { providerHttpStatus: providerMetadata.status }
        : {}),
      error:
        error instanceof AIProviderError
          ? error.code === "INVALID_RESPONSE"
            ? "J_RESPONSE_SCHEMA_FAILED"
            : error.code
          : errorCode(error),
    };
  }
}

export async function analyzePdfForDevelopment(
  input: PdfAnalysisInput,
): Promise<PdfDiagnosticReport> {
  const { sections } = await listPdfDiagnosticFiles(
    input.token,
    input.course.id,
  );
  const file = fileOptions(input.course.id, sections).find(
    (candidate) =>
      candidate.moduleId === input.moduleId &&
      candidate.contentIndex === input.contentIndex,
  );
  if (!file) throw new MoodleError("INVALID_RESPONSE");
  const base = baseReport(input, file);

  let rawFile:
    { fileurl: string; filename: string; mimetype?: string } | undefined;
  try {
    const raw = await getRawCourseContents(input.token, input.course.id);
    rawFile = findRawCourseFile(raw, input.moduleId, input.contentIndex);
  } catch (error) {
    throw error;
  }
  if (!rawFile?.fileurl) {
    return emptyReport(
      input,
      file,
      "A_PDF_FETCH_FAILED",
      {
        status: "FAILED",
        bytes: 0,
        signature: "unknown",
        firstBytes: "",
        lastBytes: "",
        redirected: false,
        error: "FILE_NOT_FOUND",
      },
      {
        parser: "pdf-parse",
        status: "FAILED",
        classification: "EXTRACTION_FAILED",
        error: "FILE_NOT_FOUND",
      },
    );
  }

  let fetched: MoodleFileFetchDiagnostics;
  try {
    fetched = await fetchMoodleFileDiagnostics({
      fileUrl: rawFile.fileurl,
      token: input.token,
      baseUrl: getMoodleBaseUrl(),
      timeoutMs: getMoodleTimeoutMs(),
      maxBytes: MAX_PDF_BYTES,
    });
  } catch (error) {
    return emptyReport(
      input,
      file,
      "A_PDF_FETCH_FAILED",
      {
        status: "FAILED",
        bytes: 0,
        signature: "unknown",
        firstBytes: "",
        lastBytes: "",
        redirected: false,
        error: errorCode(error),
      },
      {
        parser: "pdf-parse",
        status: "FAILED",
        classification: "EXTRACTION_FAILED",
        error: "FETCH_FAILED",
      },
    );
  }

  const fetchReport = toFetchReport(fetched);
  if (fetchReport.status !== "OK") {
    return emptyReport(input, file, "A_PDF_FETCH_FAILED", fetchReport, {
      parser: "pdf-parse",
      status: "FAILED",
      classification: "EXTRACTION_FAILED",
      error: "HTTP_NOT_OK",
    });
  }
  if (fetchReport.signature !== "pdf") {
    return emptyReport(input, file, "B_PDF_NOT_PDF", fetchReport, {
      parser: "pdf-parse",
      status: "FAILED",
      classification: "EXTRACTION_FAILED",
      error:
        fetchReport.signature === "html"
          ? "HTML_MASQUERADING_AS_PDF"
          : "INVALID_SIGNATURE",
    });
  }

  let extracted: PdfTextResult;
  try {
    extracted = await extractPdfText(fetched.bytes);
  } catch (error) {
    return emptyReport(
      input,
      file,
      "D_EXTRACTION_FAILED",
      fetchReport,
      extractionReportFromError(error),
    );
  }

  const extraction = extractionReportFromResult(extracted);
  if (!extracted.hasText) {
    return emptyReport(input, file, "C_PDF_NO_TEXT", fetchReport, extraction);
  }

  const config = getAiConfig();
  const chunks = buildDiagnosticChunks({
    text: extracted.text,
    userId: input.userId,
    courseId: input.course.id,
    moduleId: input.moduleId,
    fileId: file.fileId,
    maxCharacters: config.maxChunkChars,
  });
  if (!chunks.length || chunks.some((chunk) => !chunk.text.trim())) {
    return emptyReport(
      input,
      file,
      "E_CHUNKING_FAILED",
      fetchReport,
      extraction,
    );
  }

  const actualFileDocumentIds = (input.indexedDocumentIds ?? []).filter(
    (id) => id === file.searchIndexFileId,
  );
  const indexingStatus = actualFileDocumentIds.length ? "OK" : "NOT_INDEXED";
  const query =
    input.query?.trim() || chooseDiagnosticTerm(extracted.text) || "";
  const source: CourseKnowledgeSource = {
    id: file.fileId,
    userId: input.userId,
    courseId: input.course.id,
    title: file.filename,
    type: "file",
    text: extracted.text,
    url: `/api/files/${input.course.id}/${input.moduleId}/${input.contentIndex}`,
  };
  const currentAskResults = query
    ? retrieveCourseContext({
        question: query,
        sources: [source],
        userId: input.userId,
        courseId: input.course.id,
        maxCharacters: config.maxSourceChars,
      })
    : [];
  const chunkSources: CourseKnowledgeSource[] = chunks.map((chunk) => ({
    id: chunk.id,
    userId: chunk.userId,
    courseId: chunk.courseId,
    title: `${file.filename} · chunk ${chunk.chunkIndex + 1}`,
    type: "file",
    text: chunk.text,
    url: source.url,
  }));
  const chunkProbeResults = query
    ? retrieveCourseContext({
        question: query,
        sources: chunkSources,
        userId: input.userId,
        courseId: input.course.id,
        maxCharacters: config.maxSourceChars,
      })
    : [];
  const contextCharacters = currentAskResults.reduce(
    (total, result) => total + result.text.length,
    0,
  );
  const contextPreview = currentAskResults
    .map((result) => result.text)
    .join("\n\n")
    .slice(0, 1_500);
  const ai = input.question?.trim()
    ? await runAiProbe({
        question: input.question.trim(),
        context: currentAskResults,
      })
    : {
        status: "NOT_RUN" as const,
        requestId: base.requestId,
        parsed: false,
        error: currentAskResults.length ? "QUESTION_NOT_RUN" : "NO_CONTEXT",
      };

  let diagnosis: PdfDiagnosticReport["diagnosis"] = "OK";
  if (indexingStatus === "NOT_INDEXED") diagnosis = "F_INDEXING_FAILED";
  if (!currentAskResults.length) diagnosis = "G_RETRIEVAL_EMPTY";
  if (currentAskResults.length && !contextCharacters)
    diagnosis = "H_CONTEXT_EMPTY";
  if (ai.status === "FAILED") {
    diagnosis =
      ai.error === "J_RESPONSE_SCHEMA_FAILED"
        ? "J_RESPONSE_SCHEMA_FAILED"
        : "I_PROVIDER_FAILED";
  }

  return {
    ...base,
    fetch: fetchReport,
    extraction,
    chunking: {
      maxChars: config.maxChunkChars,
      generated: chunks.length,
      chunks: chunks.map((chunk) => ({
        index: chunk.chunkIndex,
        chars: chunk.chars,
        preview: chunk.text.slice(0, 500),
      })),
    },
    indexing: {
      status: indexingStatus,
      documents: input.indexedDocumentIds?.length ?? 0,
      chunksIndexed: 0,
      expectedFileId: file.searchIndexFileId,
      actualFileDocumentIds,
      userId: input.userId,
      courseId: input.course.id,
      note: actualFileDocumentIds.length
        ? "El índice contiene el documento metadata del archivo; no hay chunks persistidos. Ask usa un source ID distinto al documento global."
        : "El texto extraído no aparece como documento del índice local actual. Ask usa un source ID distinto al documento global.",
    },
    retrieval: {
      query,
      currentAskRelevantSources: currentAskResults.length,
      currentAskRelevantChunks: currentAskResults.length ? 1 : 0,
      chunkProbeRelevant: chunkProbeResults.length,
      currentAskResults: asRetrievedSources(currentAskResults),
      chunkProbeResults: asRetrievedSources(chunkProbeResults),
      contextCharacters,
      estimatedTokens: Math.ceil(contextCharacters / 4),
      contextPreview,
      status: currentAskResults.length
        ? contextCharacters
          ? "OK"
          : "RETRIEVAL_EMPTY"
        : "RETRIEVAL_EMPTY",
    },
    ai,
    diagnosis,
    contentHash: extracted.contentHash,
    cacheKey: buildPdfDiagnosticCacheKey({
      userId: input.userId,
      courseId: input.course.id,
      fileId: file.fileId,
      contentHash: extracted.contentHash,
    }),
  };
}

export const pdfDiagnosticInputSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("analyze"),
    courseId: z.number().int().positive(),
    moduleId: z.number().int().positive(),
    contentIndex: z.number().int().nonnegative(),
    query: z.string().trim().max(300).optional(),
    question: z.string().trim().max(1_500).optional(),
    indexedDocumentIds: z.array(z.string().max(240)).max(500).optional(),
  }),
  z.object({
    action: z.literal("compatibility"),
    courseId: z.number().int().positive(),
  }),
]);
