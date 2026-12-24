import { PDFParse } from "pdf-parse";
import { getPath } from "pdf-parse/worker";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

if (typeof window !== "undefined") {
  throw new Error("PDF extraction is server-only");
}

let initialized = false;

export function ensurePdfWorkerInitialized(): void {
  if (initialized) return;
  try {
    const workerPath = getPath();
    if (workerPath) {
      PDFParse.setWorker(workerPath);
      if (pdfjs.GlobalWorkerOptions) {
        pdfjs.GlobalWorkerOptions.workerSrc = workerPath;
      }
    }
  } catch {
    // If worker path initialization throws in mock environments, catch gracefully
  } finally {
    initialized = true;
  }
}

export function resetPdfWorkerStateForTesting(): void {
  initialized = false;
}
