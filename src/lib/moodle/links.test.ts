import { describe, expect, it } from "vitest";

import { isSafeHttpUrl, resolveMoodleHref } from "@/lib/moodle/links";

const moodleBaseUrl =
  "https://economia-administracion.campusvirtual.ucasal.edu.ar";

describe("Moodle href policy", () => {
  it("resolves a relative Moodle path only with the configured origin", () => {
    expect(
      resolveMoodleHref("/mod/url/view.php?id=123", {
        baseUrl: moodleBaseUrl,
      }),
    ).toBe(`${moodleBaseUrl}/mod/url/view.php?id=123`);
    expect(resolveMoodleHref("/mod/url/view.php?id=123")).toBe(
      "/mod/url/view.php?id=123",
    );
    expect(resolveMoodleHref("mod/url/view.php?id=123")).toBeUndefined();
  });

  it("preserves external query parameters and rejects unsafe schemes", () => {
    expect(
      resolveMoodleHref("https://example.com/resource?id=123&state=ready"),
    ).toBe("https://example.com/resource?id=123&state=ready");
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,hello")).toBe(false);
    expect(isSafeHttpUrl("file:///etc/passwd")).toBe(false);
  });

  it("strips only Moodle secrets from the configured Moodle origin", () => {
    expect(
      resolveMoodleHref(
        `${moodleBaseUrl}/mod/resource/view.php?id=1&wstoken=secret&state=ready`,
        { baseUrl: moodleBaseUrl },
      ),
    ).toBe(`${moodleBaseUrl}/mod/resource/view.php?id=1&state=ready`);
    expect(
      resolveMoodleHref(
        "https://signed.example.com/resource?token=signature&state=ready",
        { baseUrl: moodleBaseUrl },
      ),
    ).toBe("https://signed.example.com/resource?token=signature&state=ready");
  });
});
