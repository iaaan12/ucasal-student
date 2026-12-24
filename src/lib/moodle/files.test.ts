import { describe, expect, it, vi } from "vitest";

import {
  buildMoodleFileRequestUrl,
  fetchMoodleFileDiagnostics,
  isSafeMoodleFileUrl,
  MoodleFileProxyError,
  validateMoodleFileUrl,
} from "@/lib/moodle/files";

const baseUrl = "https://campus.example.edu.ar";

describe("Moodle file proxy validation", () => {
  it("accepts only same-origin Moodle file endpoints", () => {
    const url = validateMoodleFileUrl(
      "https://campus.example.edu.ar/webservice/pluginfile.php/1/mod_resource/content/1/file.pdf",
      baseUrl,
    );

    expect(url.pathname).toBe(
      "/webservice/pluginfile.php/1/mod_resource/content/1/file.pdf",
    );
  });

  it("resolves relative Moodle file URLs against the configured origin", () => {
    const url = validateMoodleFileUrl(
      "/pluginfile.php/1/mod_resource/content/1/file.pdf",
      baseUrl,
    );

    expect(url.origin).toBe(baseUrl);
    expect(url.pathname).toBe(
      "/pluginfile.php/1/mod_resource/content/1/file.pdf",
    );
  });

  it("rejects SSRF targets and arbitrary Moodle paths", () => {
    expect(() =>
      validateMoodleFileUrl("https://evil.example/file.pdf", baseUrl),
    ).toThrowError(new MoodleFileProxyError("UNSAFE_URL"));
    expect(() =>
      validateMoodleFileUrl(
        "https://campus.example.edu.ar/login/index.php",
        baseUrl,
      ),
    ).toThrowError(new MoodleFileProxyError("UNSAFE_URL"));
    expect(() =>
      validateMoodleFileUrl(
        "http://campus.example.edu.ar/pluginfile.php/1/a.pdf",
        baseUrl,
      ),
    ).toThrowError(new MoodleFileProxyError("UNSAFE_URL"));
  });

  it("does not classify an external file URL as a Moodle proxy target", () => {
    expect(
      isSafeMoodleFileUrl("https://www.argentina.gob.ar/recurso.pdf", baseUrl),
    ).toBe(false);
  });

  it("adds the Moodle token only to the server-side request URL", () => {
    const url = buildMoodleFileRequestUrl(
      "https://campus.example.edu.ar/pluginfile.php/1/a.pdf",
      "server-only-token",
      baseUrl,
    );

    expect(url.searchParams.get("token")).toBe("server-only-token");
  });

  it("collects safe response metadata without following redirects", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("%PDF-1.7", {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Length": "8",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchMoodleFileDiagnostics({
      fileUrl: `${baseUrl}/pluginfile.php/1/a.pdf`,
      token: "server-only-token",
      baseUrl,
      timeoutMs: 1_000,
      maxBytes: 100,
    });

    expect(result).toMatchObject({
      status: 200,
      contentType: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-1.7"),
      requestedHostname: "campus.example.edu.ar",
      redirected: false,
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      "token=server-only-token",
    );
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ redirect: "manual" });
  });
});
