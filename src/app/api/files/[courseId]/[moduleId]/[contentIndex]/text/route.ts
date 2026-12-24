import { deleteSessionCookie, readSessionCookie } from "@/lib/auth/cookies";
import { getMoodleBaseUrl, getMoodleTimeoutMs } from "@/lib/config/server";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson } from "@/lib/http/responses";
import {
  findRawCourseFile,
  getRawCourseContents,
} from "@/lib/moodle/course-content";
import {
  fetchMoodleFileDiagnostics,
  MoodleFileProxyError,
  validateMoodleFileUrl,
} from "@/lib/moodle/files";
import { MoodleError } from "@/lib/moodle/errors";
import {
  extractPdfText,
  MAX_PDF_BYTES,
  PdfExtractionError,
} from "@/lib/pdf/extract";

type RouteContext = {
  params: Promise<{ courseId: string; moduleId: string; contentIndex: string }>;
};

function parseReference(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function parseContentIndex(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const {
    courseId: rawCourseId,
    moduleId: rawModuleId,
    contentIndex: rawContentIndex,
  } = await context.params;
  const courseId = parseReference(rawCourseId);
  const moduleId = parseReference(rawModuleId);
  const contentIndex = parseContentIndex(rawContentIndex);
  if (!courseId || !moduleId || contentIndex === undefined) {
    return noStoreJson({ error: "INVALID_FILE_REFERENCE" }, { status: 400 });
  }

  const session = await readSessionCookie();
  if (!session) {
    await deleteSessionCookie();
    return noStoreJson({ authenticated: false }, { status: 401 });
  }

  try {
    const raw = await getRawCourseContents(session.moodleToken, courseId);
    const content = findRawCourseFile(raw, moduleId, contentIndex);
    if (!content?.fileurl)
      return noStoreJson({ error: "FILE_NOT_FOUND" }, { status: 404 });
    validateMoodleFileUrl(content.fileurl, getMoodleBaseUrl());
    const fetched = await fetchMoodleFileDiagnostics({
      fileUrl: content.fileurl,
      token: session.moodleToken,
      baseUrl: getMoodleBaseUrl(),
      timeoutMs: getMoodleTimeoutMs(),
      maxBytes: MAX_PDF_BYTES,
    });
    if (fetched.status < 200 || fetched.status >= 300)
      throw new MoodleError("HTTP", fetched.status);
    const extracted = await extractPdfText(fetched.bytes);
    return noStoreJson(extracted);
  } catch (error) {
    if (
      error instanceof MoodleFileProxyError ||
      error instanceof PdfExtractionError
    ) {
      return noStoreJson(
        { error: error.code },
        { status: error.code === "UNREADABLE" ? 422 : 400 },
      );
    }
    return moodleErrorResponse(error, "authenticated");
  }
}
