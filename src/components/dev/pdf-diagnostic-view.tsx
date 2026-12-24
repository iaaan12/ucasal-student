"use client";

import { FileSearch, LoaderCircle, Search, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { readSearchIndex } from "@/lib/search/search-store";
import type {
  PdfCompatibilityReport,
  PdfDiagnosticFileOption,
  PdfDiagnosticReport,
} from "@/lib/pdf/dev-diagnostic";

type CourseOption = { id: number; name: string };

type FileListResponse = {
  userId: number;
  course: CourseOption;
  files: PdfDiagnosticFileOption[];
};

const statusLabel: Record<string, string> = {
  OK: "OK",
  PARTIAL: "PARTIAL",
  FAILED: "FAILED",
  NOT_INDEXED: "NOT INDEXED",
  NOT_CHECKED: "NOT CHECKED",
  RETRIEVAL_EMPTY: "RETRIEVAL EMPTY",
  NO_TEXT: "NO TEXT",
  NOT_RUN: "NOT RUN",
  SCANNED_OR_NO_TEXT: "SCANNED_OR_NO_TEXT",
  EXTRACTION_FAILED: "EXTRACTION FAILED",
};

function Badge({ value }: { value: string }) {
  return (
    <span
      className={`dev-pdf__badge dev-pdf__badge--${value.toLowerCase().replaceAll("_", "-")}`}
    >
      {statusLabel[value] ?? value}
    </span>
  );
}

function formatBytes(value: number): string {
  if (value < 1_024) return `${value} B`;
  if (value < 1_024 * 1_024) return `${(value / 1_024).toFixed(1)} KB`;
  return `${(value / (1_024 * 1_024)).toFixed(2)} MB`;
}

export function PdfDiagnosticView({
  userId,
  courses,
}: {
  userId: number;
  courses: CourseOption[];
}) {
  const [courseId, setCourseId] = useState(courses[0]?.id ?? 0);
  const [files, setFiles] = useState<PdfDiagnosticFileOption[]>([]);
  const [fileKey, setFileKey] = useState("");
  const [query, setQuery] = useState("");
  const [question, setQuestion] = useState("");
  const [report, setReport] = useState<PdfDiagnosticReport | null>(null);
  const [compatibility, setCompatibility] =
    useState<PdfCompatibilityReport | null>(null);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loadingReport, setLoadingReport] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedFile = useMemo(
    () =>
      files.find((file) => `${file.moduleId}:${file.contentIndex}` === fileKey),
    [fileKey, files],
  );

  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    async function loadFiles(): Promise<void> {
      setLoadingFiles(true);
      setError(null);
      setReport(null);
      setCompatibility(null);
      try {
        const response = await fetch(`/api/dev/pdf?courseId=${courseId}`, {
          cache: "no-store",
        });
        const payload = (await response.json()) as FileListResponse & {
          error?: string;
        };
        if (!response.ok)
          throw new Error(payload.error ?? "No se pudieron cargar los PDFs.");
        if (cancelled) return;
        setFiles(payload.files);
        const first = payload.files[0];
        setFileKey(first ? `${first.moduleId}:${first.contentIndex}` : "");
      } catch (reason) {
        if (!cancelled)
          setError(
            reason instanceof Error
              ? reason.message
              : "No se pudieron cargar los PDFs.",
          );
      } finally {
        if (!cancelled) setLoadingFiles(false);
      }
    }
    void loadFiles();
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  async function analyze(withQuestion: boolean): Promise<void> {
    if (!selectedFile || loadingReport) return;
    setLoadingReport(true);
    setError(null);
    setCompatibility(null);
    try {
      const index = await readSearchIndex(userId);
      const response = await fetch("/api/dev/pdf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          action: "analyze",
          courseId: selectedFile.courseId,
          moduleId: selectedFile.moduleId,
          contentIndex: selectedFile.contentIndex,
          ...(query.trim() ? { query: query.trim() } : {}),
          ...(withQuestion && question.trim()
            ? { question: question.trim() }
            : {}),
          indexedDocumentIds: index
            .filter(
              (document) =>
                document.userId === userId &&
                document.courseId === selectedFile.courseId,
            )
            .map((document) => document.id),
        }),
        cache: "no-store",
      });
      const payload = (await response.json()) as PdfDiagnosticReport & {
        error?: string;
      };
      if (!response.ok)
        throw new Error(payload.error ?? "No se pudo analizar el PDF.");
      setReport(payload);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo analizar el PDF.",
      );
    } finally {
      setLoadingReport(false);
    }
  }

  async function runCompatibility(): Promise<void> {
    if (!courseId || loadingReport) return;
    setLoadingReport(true);
    setError(null);
    setReport(null);
    try {
      const response = await fetch("/api/dev/pdf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ action: "compatibility", courseId }),
        cache: "no-store",
      });
      const payload = (await response.json()) as PdfCompatibilityReport & {
        error?: string;
      };
      if (!response.ok)
        throw new Error(
          payload.error ?? "No se pudo probar la compatibilidad.",
        );
      setCompatibility(payload);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo probar la compatibilidad.",
      );
    } finally {
      setLoadingReport(false);
    }
  }

  return (
    <div className="page-stack dev-pdf">
      <header className="page-heading">
        <span className="eyebrow">Development · read only</span>
        <h1>Diagnóstico PDF</h1>
        <p>
          Traza la cadena real sin mostrar tokens, cookies ni binarios
          completos.
        </p>
      </header>

      <section className="glass-surface dev-pdf__controls">
        <label>
          <span>Materia</span>
          <select
            value={courseId}
            onChange={(event) => setCourseId(Number(event.target.value))}
          >
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>PDF / recurso</span>
          <select
            value={fileKey}
            onChange={(event) => setFileKey(event.target.value)}
            disabled={loadingFiles || !files.length}
          >
            {loadingFiles ? <option>Cargando materiales…</option> : null}
            {!loadingFiles && !files.length ? (
              <option>Esta materia no tiene PDFs visibles</option>
            ) : null}
            {files.map((file) => (
              <option
                key={`${file.moduleId}:${file.contentIndex}`}
                value={`${file.moduleId}:${file.contentIndex}`}
              >
                {file.sectionName} · {file.filename}
              </option>
            ))}
          </select>
        </label>
        <div className="dev-pdf__actions">
          <button
            type="button"
            className="glass-button"
            disabled={!selectedFile || loadingReport}
            onClick={() => void analyze(false)}
          >
            {loadingReport ? (
              <LoaderCircle className="diagnostics-spin" size={16} />
            ) : (
              <FileSearch size={16} />
            )}
            Analizar PDF
          </button>
          {selectedFile ? (
            <small>
              {selectedFile.moduleName} ·{" "}
              {selectedFile.size
                ? formatBytes(selectedFile.size)
                : "tamaño no informado"}
            </small>
          ) : null}
          <button
            type="button"
            className="glass-button glass-button--secondary"
            disabled={!courseId || loadingReport}
            onClick={() => void runCompatibility()}
          >
            Probar compatibilidad de la materia
          </button>
        </div>
      </section>

      <section className="glass-surface dev-pdf__controls">
        <label>
          <span>Probar búsqueda dentro del PDF</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="costo marginal"
            maxLength={300}
          />
        </label>
        <label>
          <span>Probar pregunta con este PDF</span>
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="¿Qué explica este material sobre costos?"
            maxLength={1_500}
            rows={3}
          />
        </label>
        <button
          type="button"
          className="glass-button"
          disabled={!selectedFile || !question.trim() || loadingReport}
          onClick={() => void analyze(true)}
        >
          {loadingReport ? (
            <LoaderCircle className="diagnostics-spin" size={16} />
          ) : (
            <Send size={16} />
          )}
          Ejecutar pregunta end-to-end
        </button>
      </section>

      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}

      {report ? (
        <PdfReport report={report} />
      ) : compatibility ? (
        <PdfCompatibility report={compatibility} />
      ) : (
        <div className="glass-surface dev-pdf__empty">
          <Search size={22} aria-hidden="true" />
          <p>Elegí un PDF real y ejecutá el diagnóstico.</p>
        </div>
      )}
    </div>
  );
}

function PdfCompatibility({ report }: { report: PdfCompatibilityReport }) {
  return (
    <section className="glass-surface dev-pdf__stage-card">
      <h2>Compatibilidad PDF · {report.course.name}</h2>
      <dl className="dev-pdf__facts">
        <div>
          <dt>PDFs tested</dt>
          <dd>{report.total}</dd>
        </div>
        <div>
          <dt>Primary success</dt>
          <dd>{report.primarySuccess}</dd>
        </div>
        <div>
          <dt>Recovery success</dt>
          <dd>{report.recoverySuccess}</dd>
        </div>
        <div>
          <dt>Partial</dt>
          <dd>{report.partial}</dd>
        </div>
        <div>
          <dt>Unreadable</dt>
          <dd>{report.unreadable}</dd>
        </div>
        <div>
          <dt>Scanned / no text</dt>
          <dd>{report.scanned}</dd>
        </div>
      </dl>
      <div className="dev-pdf__results">
        {report.files.map((entry) => (
          <article key={`${entry.file.moduleId}:${entry.file.contentIndex}`}>
            <strong>{entry.file.filename}</strong>
            <span>
              primary {entry.primary} · recovery {entry.recovery}
              {entry.subtype ? ` · ${entry.subtype}` : ""}
            </span>
            {entry.pages !== undefined ? (
              <p className="dev-pdf__muted">
                páginas {entry.pages} · extraídas {entry.pagesExtracted ?? 0}
                {entry.pagesFailed?.length
                  ? ` · fallidas ${entry.pagesFailed.join(", ")}`
                  : ""}
              </p>
            ) : null}
            {entry.error ? (
              <p className="dev-pdf__muted">{entry.error}</p>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}

function PdfReport({ report }: { report: PdfDiagnosticReport }) {
  return (
    <div className="dev-pdf__report">
      <section className="glass-surface dev-pdf__summary">
        <div>
          <span className="eyebrow">Request</span>
          <strong>{report.requestId}</strong>
        </div>
        <div>
          <span className="eyebrow">Curso</span>
          <strong>
            {report.course.id} · {report.course.name}
          </strong>
        </div>
        <div>
          <span className="eyebrow">Usuario session / index</span>
          <strong>
            {report.userId} / {report.indexing.userId}
          </strong>
        </div>
        <div>
          <span className="eyebrow">Diagnóstico</span>
          <strong>{report.diagnosis}</strong>
        </div>
      </section>

      <section className="glass-surface dev-pdf__stage-card">
        <h2>1–2 · File fetch</h2>
        <dl className="dev-pdf__facts">
          <div>
            <dt>Status</dt>
            <dd>
              <Badge value={report.fetch.status} />
            </dd>
          </div>
          <div>
            <dt>HTTP</dt>
            <dd>{report.fetch.httpStatus ?? "—"}</dd>
          </div>
          <div>
            <dt>Content-Type</dt>
            <dd>{report.fetch.contentType ?? "—"}</dd>
          </div>
          <div>
            <dt>Bytes</dt>
            <dd>{formatBytes(report.fetch.bytes)}</dd>
          </div>
          <div>
            <dt>Signature</dt>
            <dd>
              <Badge value={report.fetch.signature.toUpperCase()} />
            </dd>
          </div>
          <div>
            <dt>Download SHA-256</dt>
            <dd>
              <code>{report.fetch.downloadHash ?? "—"}</code>
            </dd>
          </div>
          <div>
            <dt>Redirect</dt>
            <dd>
              {report.fetch.redirected
                ? `sí · ${report.fetch.redirectHostname ?? "hostname no disponible"}`
                : "no"}
            </dd>
          </div>
          <div>
            <dt>Primeros bytes</dt>
            <dd>
              <code>{report.fetch.firstBytes}</code>
            </dd>
          </div>
          <div>
            <dt>Últimos bytes</dt>
            <dd>
              <code>{report.fetch.lastBytes}</code>
            </dd>
          </div>
        </dl>
      </section>

      <section className="glass-surface dev-pdf__stage-card">
        <h2>3 · PDF parser</h2>
        <dl className="dev-pdf__facts">
          <div>
            <dt>Parser</dt>
            <dd>{report.extraction.parser}</dd>
          </div>
          <div>
            <dt>Engine used</dt>
            <dd>{report.extraction.engine ?? "—"}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <Badge value={report.extraction.status} />
            </dd>
          </div>
          <div>
            <dt>Clasificación</dt>
            <dd>
              <Badge value={report.extraction.classification} />
            </dd>
          </div>
          <div>
            <dt>Subtype</dt>
            <dd>{report.extraction.subtype ?? "—"}</dd>
          </div>
          <div>
            <dt>Downloaded / parser bytes</dt>
            <dd>
              {report.extraction.inputBytes ?? "—"} /{" "}
              {report.extraction.parserInputBytes ?? "—"}
            </dd>
          </div>
          <div>
            <dt>Bytes match</dt>
            <dd>
              {report.extraction.bytesMatch === undefined
                ? "—"
                : report.extraction.bytesMatch
                  ? "YES"
                  : "NO"}
            </dd>
          </div>
          <div>
            <dt>Download / parser SHA-256</dt>
            <dd>
              <code>
                {report.extraction.inputHash ?? "—"} /{" "}
                {report.extraction.parserInputHash ?? "—"}
              </code>
            </dd>
          </div>
          <div>
            <dt>Pages</dt>
            <dd>{report.extraction.pages ?? "—"}</dd>
          </div>
          <div>
            <dt>Pages extracted / failed</dt>
            <dd>
              {report.extraction.pagesExtracted ?? "—"} /{" "}
              {report.extraction.pagesFailed?.join(", ") || "—"}
            </dd>
          </div>
          <div>
            <dt>Raw extracted chars</dt>
            <dd>
              {report.extraction.rawCharacters?.toLocaleString("es-AR") ?? "—"}
            </dd>
          </div>
          <div>
            <dt>After normalization</dt>
            <dd>
              {report.extraction.normalizedCharacters?.toLocaleString(
                "es-AR",
              ) ?? "—"}
            </dd>
          </div>
          <div>
            <dt>Words</dt>
            <dd>{report.extraction.words?.toLocaleString("es-AR") ?? "—"}</dd>
          </div>
          <div>
            <dt>Content hash</dt>
            <dd>
              <code>{report.contentHash ?? "—"}</code>
            </dd>
          </div>
          <div>
            <dt>Cache key</dt>
            <dd>
              <code>{report.cacheKey ?? "—"}</code>
            </dd>
          </div>
        </dl>
        {report.extraction.error ? (
          <p className="form-error">{report.extraction.error}</p>
        ) : null}
        {report.extraction.warnings?.length ? (
          <p className="dev-pdf__muted">
            Warnings: {report.extraction.warnings.join(" · ")}
          </p>
        ) : null}
        {report.extraction.primary || report.extraction.recovery ? (
          <div className="dev-pdf__results">
            {[report.extraction.primary, report.extraction.recovery]
              .filter((attempt): attempt is NonNullable<typeof attempt> =>
                Boolean(attempt),
              )
              .map((attempt) => (
                <article key={attempt.engine}>
                  <strong>{attempt.engine}</strong>
                  <span>
                    <Badge value={attempt.status} />
                    {attempt.pages ? ` · pages ${attempt.pages}` : ""}
                  </span>
                  {attempt.errorType ? (
                    <p>
                      {attempt.errorType} · {attempt.constructorName}
                    </p>
                  ) : null}
                  {attempt.message ? (
                    <p className="dev-pdf__muted">{attempt.message}</p>
                  ) : null}
                  {attempt.causeName || attempt.causeMessage ? (
                    <p className="dev-pdf__muted">
                      cause: {attempt.causeName ?? "Error"} ·{" "}
                      {attempt.causeMessage ?? "—"}
                    </p>
                  ) : null}
                  {attempt.pagesFailed?.length ? (
                    <p className="dev-pdf__muted">
                      Páginas fallidas: {attempt.pagesFailed.join(", ")}
                    </p>
                  ) : null}
                </article>
              ))}
          </div>
        ) : null}
        {report.extraction.preview ? (
          <details>
            <summary>Ver primeros 1.000 caracteres</summary>
            <pre className="dev-pdf__preview">{report.extraction.preview}</pre>
          </details>
        ) : null}
      </section>

      <section className="glass-surface dev-pdf__stage-card">
        <h2>4 · Chunking</h2>
        <p className="dev-pdf__muted">
          Max chars {report.chunking.maxChars} · Generated{" "}
          {report.chunking.generated}
        </p>
        <div className="dev-pdf__chunks">
          {report.chunking.chunks.map((chunk) => (
            <details key={chunk.index}>
              <summary>
                Chunk {chunk.index + 1} · {chunk.chars.toLocaleString("es-AR")}{" "}
                chars
              </summary>
              <pre className="dev-pdf__preview">{chunk.preview}</pre>
            </details>
          ))}
        </div>
      </section>

      <section className="glass-surface dev-pdf__stage-card">
        <h2>5 · Search indexing</h2>
        <dl className="dev-pdf__facts">
          <div>
            <dt>Status</dt>
            <dd>
              <Badge value={report.indexing.status} />
            </dd>
          </div>
          <div>
            <dt>Documents</dt>
            <dd>{report.indexing.documents}</dd>
          </div>
          <div>
            <dt>Chunks indexed</dt>
            <dd>{report.indexing.chunksIndexed}</dd>
          </div>
          <div>
            <dt>Expected file ID</dt>
            <dd>
              <code>{report.indexing.expectedFileId}</code>
            </dd>
          </div>
          <div>
            <dt>Ask source ID</dt>
            <dd>
              <code>{report.file.fileId}</code>
            </dd>
          </div>
          <div>
            <dt>User session / index</dt>
            <dd>
              {report.indexing.userId} / {report.userId}
            </dd>
          </div>
        </dl>
        <p className="dev-pdf__muted">{report.indexing.note}</p>
      </section>

      <section className="glass-surface dev-pdf__stage-card">
        <h2>6 · Retrieval</h2>
        <dl className="dev-pdf__facts">
          <div>
            <dt>Test query</dt>
            <dd>{report.retrieval.query || "—"}</dd>
          </div>
          <div>
            <dt>Ask current sources</dt>
            <dd>{report.retrieval.currentAskRelevantSources}</dd>
          </div>
          <div>
            <dt>Ask current chunks</dt>
            <dd>{report.retrieval.currentAskRelevantChunks}</dd>
          </div>
          <div>
            <dt>Chunk probe relevant</dt>
            <dd>{report.retrieval.chunkProbeRelevant}</dd>
          </div>
          <div>
            <dt>Context chars</dt>
            <dd>
              {report.retrieval.contextCharacters.toLocaleString("es-AR")}
            </dd>
          </div>
          <div>
            <dt>Estimated tokens</dt>
            <dd>~{report.retrieval.estimatedTokens.toLocaleString("es-AR")}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <Badge value={report.retrieval.status} />
            </dd>
          </div>
        </dl>
        <p className="dev-pdf__muted">
          “Ask current” representa exactamente la entrada actual de Preguntar;
          “Chunk probe” aplica el mismo retriever sobre los chunks generados
          para comprobar si la segmentación encuentra evidencia.
        </p>
        <div className="dev-pdf__results">
          {report.retrieval.chunkProbeResults.map((result) => (
            <article key={result.id}>
              <strong>{result.title}</strong>
              <span>
                score {result.score} · {result.chars} chars
              </span>
              <pre className="dev-pdf__preview">{result.preview}</pre>
            </article>
          ))}
        </div>
        {report.retrieval.contextPreview ? (
          <details>
            <summary>Ver muestra del contexto enviado</summary>
            <pre className="dev-pdf__preview">
              {report.retrieval.contextPreview}
            </pre>
          </details>
        ) : null}
      </section>

      <section className="glass-surface dev-pdf__stage-card">
        <h2>7 · AI request / response</h2>
        <dl className="dev-pdf__facts">
          <div>
            <dt>Request</dt>
            <dd>
              <code>{report.ai.requestId}</code>
            </dd>
          </div>
          <div>
            <dt>Raw provider HTTP</dt>
            <dd>{report.ai.providerHttpStatus ?? "—"}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <Badge value={report.ai.status} />
            </dd>
          </div>
          <div>
            <dt>Parsed</dt>
            <dd>{report.ai.parsed ? "YES" : "NO"}</dd>
          </div>
          <div>
            <dt>Response chars</dt>
            <dd>{report.ai.responseCharacters ?? "—"}</dd>
          </div>
          <div>
            <dt>Citations returned / accepted / rejected</dt>
            <dd>
              {report.ai.citationsReturned ?? "—"} /{" "}
              {report.ai.citationsAccepted ?? "—"} /{" "}
              {report.ai.citationsRejected ?? "—"}
            </dd>
          </div>
        </dl>
        {report.ai.error ? (
          <p className="form-error">{report.ai.error}</p>
        ) : null}
        {report.ai.answer ? (
          <details open>
            <summary>Respuesta parsed</summary>
            <p className="dev-pdf__answer">{report.ai.answer}</p>
          </details>
        ) : null}
      </section>
    </div>
  );
}
