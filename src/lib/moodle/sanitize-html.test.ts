import { describe, expect, it } from "vitest";

import { sanitizeMoodleHtml } from "@/lib/moodle/sanitize-html";

describe("Moodle HTML sanitizer", () => {
  it("keeps useful academic markup and removes active content", () => {
    const sanitized = sanitizeMoodleHtml(
      '<h2>Costos</h2><p onclick="steal()">Texto</p><script>alert(1)</script><iframe src="https://evil.example"></iframe><a href="javascript:alert(1)">No</a>',
    );

    expect(sanitized).toContain("<h2>Costos</h2>");
    expect(sanitized).toContain("<p>Texto</p>");
    expect(sanitized).not.toContain("script");
    expect(sanitized).not.toContain("iframe");
    expect(sanitized).not.toContain("onclick");
    expect(sanitized).not.toContain("javascript:");
  });

  it("removes Moodle token query parameters from resource links", () => {
    const sanitized = sanitizeMoodleHtml(
      '<img src="https://campus.example.edu.ar/pluginfile.php/1/a.png?token=secret&wstoken=also-secret" alt="Material">',
      "https://campus.example.edu.ar",
    );

    expect(sanitized).toContain("pluginfile.php/1/a.png");
    expect(sanitized).not.toContain("secret");
    expect(sanitized).not.toContain("wstoken");
  });

  it("preserves safe external anchors and their legitimate query parameters", () => {
    const sanitized = sanitizeMoodleHtml(
      '<p>Haga clic en el enlace <a href="https://www.argentina.gob.ar/recurso?id=123&amp;section=4">QUE ES LA IA- PAGINA DE ARGENTINA.GOB</a>.</p>',
    );

    expect(sanitized).toContain(
      '<a href="https://www.argentina.gob.ar/recurso?id=123&amp;section=4"',
    );
    expect(sanitized).toContain('target="_blank"');
    expect(sanitized).toContain('rel="noopener noreferrer"');
    expect(sanitized).toContain("QUE ES LA IA- PAGINA DE ARGENTINA.GOB");
  });

  it("preserves safe Moodle anchors and non-sensitive query parameters", () => {
    const sanitized = sanitizeMoodleHtml(
      '<a href="https://economia-administracion.campusvirtual.ucasal.edu.ar/mod/url/view.php?id=123&amp;course=1844&amp;moodlewssettingfilter=1">Abrir recurso</a>',
    );

    expect(sanitized).toContain(
      'href="https://economia-administracion.campusvirtual.ucasal.edu.ar/mod/url/view.php?id=123&amp;course=1844&amp;moodlewssettingfilter=1"',
    );
    expect(sanitized).toContain(">Abrir recurso</a>");
  });

  it("resolves relative Moodle routes against the Moodle origin", () => {
    const sanitized = sanitizeMoodleHtml(
      '<a href="/mod/url/view.php?id=123">Abrir en Moodle</a>',
      "https://economia-administracion.campusvirtual.ucasal.edu.ar/course/view.php?id=1844",
    );

    expect(sanitized).toContain(
      'href="https://economia-administracion.campusvirtual.ucasal.edu.ar/mod/url/view.php?id=123"',
    );
  });

  it("does not strip a token-like parameter from an external signed URL", () => {
    const sanitized = sanitizeMoodleHtml(
      '<a href="https://signed.example.com/resource?token=signature&amp;state=ready">Descargar</a>',
      "https://economia-administracion.campusvirtual.ucasal.edu.ar",
    );

    expect(sanitized).toContain(
      'href="https://signed.example.com/resource?token=signature&amp;state=ready"',
    );
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<p>no</p>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
  ])("rejects unsafe %s anchors while preserving visible text", (href) => {
    const sanitized = sanitizeMoodleHtml(
      `<a href="${href}">Enlace no seguro</a>`,
    );

    expect(sanitized).not.toContain("href=");
    expect(sanitized).not.toContain(href);
    expect(sanitized).toContain("Enlace no seguro");
  });
});
