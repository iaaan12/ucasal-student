import { deleteSessionCookie, readSessionCookie } from "@/lib/auth/cookies";
import { getMoodleBaseUrl, getMoodleTimeoutMs } from "@/lib/config/server";
import { moodleErrorResponse } from "@/lib/http/moodle-response";
import { noStoreJson, NO_STORE_HEADERS } from "@/lib/http/responses";
import {
  buildMoodleFileRequestUrl,
  MoodleFileProxyError,
} from "@/lib/moodle/files";
import {
  findRawCourseFile,
  getRawCourseContents,
} from "@/lib/moodle/course-content";
import { MoodleError } from "@/lib/moodle/errors";

function parsePositiveInteger(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function parseContentIndex(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function contentDisposition(filename: string | undefined): string {
  const safeFilename = (filename ?? "archivo")
    .replace(/[\\"\r\n]/gu, "_")
    .slice(0, 180);
  return `inline; filename="${safeFilename || "archivo"}"`;
}

export async function GET(
  _request: Request,
  context: {
    params: Promise<{
      courseId: string;
      moduleId: string;
      contentIndex: string;
    }>;
  },
): Promise<Response> {
  const {
    courseId: rawCourseId,
    moduleId: rawModuleId,
    contentIndex: rawIndex,
  } = await context.params;
  const courseId = parsePositiveInteger(rawCourseId);
  const moduleId = parsePositiveInteger(rawModuleId);
  const contentIndex = parseContentIndex(rawIndex);

  if (
    courseId === undefined ||
    moduleId === undefined ||
    contentIndex === undefined
  ) {
    return noStoreJson(
      { error: "Referencia de archivo no válida." },
      { status: 400 },
    );
  }

  const session = await readSessionCookie();
  if (!session) {
    await deleteSessionCookie();
    return noStoreJson({ authenticated: false }, { status: 401 });
  }

  try {
    const raw = await getRawCourseContents(session.moodleToken, courseId);
    const content = findRawCourseFile(raw, moduleId, contentIndex);

    if (!content?.fileurl) {
      return noStoreJson({ error: "Archivo no disponible." }, { status: 404 });
    }

    const fileUrl = buildMoodleFileRequestUrl(
      content.fileurl,
      session.moodleToken,
      getMoodleBaseUrl(),
    );
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), getMoodleTimeoutMs());

    let response: Response;
    try {
      response = await fetch(fileUrl, {
        method: "GET",
        cache: "no-store",
        redirect: "manual",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok || response.type === "opaqueredirect") {
      return noStoreJson(
        { error: "No pudimos abrir el archivo." },
        { status: 502 },
      );
    }

    const headers = new Headers(NO_STORE_HEADERS);
    headers.set(
      "Content-Type",
      response.headers.get("content-type") ??
        content.mimetype ??
        "application/octet-stream",
    );
    headers.set("Content-Disposition", contentDisposition(content.filename));
    const contentLength = response.headers.get("content-length");
    if (contentLength) {
      headers.set("Content-Length", contentLength);
    }

    return new Response(response.body, { status: 200, headers });
  } catch (error) {
    if (error instanceof MoodleFileProxyError) {
      return noStoreJson(
        { error: "Referencia de archivo no válida." },
        { status: 400 },
      );
    }
    if (error instanceof MoodleError) {
      return moodleErrorResponse(error, "authenticated");
    }
    return noStoreJson(
      { error: "No pudimos abrir el archivo." },
      { status: 502 },
    );
  }
}
