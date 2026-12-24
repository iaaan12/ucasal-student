"use client";

import { Check, Download, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

import {
  academicOfflineFileKey,
  getAcademicOfflineFile,
  saveAcademicOfflineFile,
  type AcademicOfflineFile,
} from "@/lib/storage/academic-store";

type OfflineFileButtonProps = {
  userId: number;
  courseId: number;
  moduleId: number;
  contentIndex: number;
  filename: string;
  mimeType?: string;
  downloadPath: string;
};

function readableSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function OfflineFileButton(props: OfflineFileButtonProps) {
  const [savedFile, setSavedFile] = useState<AcademicOfflineFile | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");

  useEffect(() => {
    let active = true;
    void getAcademicOfflineFile(
      props.userId,
      props.courseId,
      props.moduleId,
      props.contentIndex,
    ).then((file) => {
      if (active) setSavedFile(file);
    });
    return () => {
      active = false;
    };
  }, [props.contentIndex, props.courseId, props.moduleId, props.userId]);

  function openSavedFile(file: AcademicOfflineFile) {
    const objectUrl = URL.createObjectURL(file.blob);
    window.open(objectUrl, "_blank", "noopener,noreferrer");
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }

  async function downloadForOffline() {
    if (savedFile) {
      openSavedFile(savedFile);
      return;
    }

    setStatus("loading");
    try {
      const response = await fetch(props.downloadPath, {
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("offline_download_failed");
      const blob = await response.blob();
      const file: Omit<AcademicOfflineFile, "key"> = {
        userId: props.userId,
        courseId: props.courseId,
        moduleId: props.moduleId,
        contentIndex: props.contentIndex,
        filename: props.filename,
        mimeType: props.mimeType ?? blob.type ?? undefined,
        size: blob.size,
        savedAt: Date.now(),
        blob,
      };
      await saveAcademicOfflineFile(file);
      setSavedFile({
        ...file,
        key: academicOfflineFileKey(
          props.userId,
          props.courseId,
          props.moduleId,
          props.contentIndex,
        ),
      });
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  }

  return (
    <button
      type="button"
      className="course-file__offline"
      onClick={() => void downloadForOffline()}
      disabled={status === "loading"}
      title={status === "error" ? "No se pudo guardar el archivo" : undefined}
    >
      {status === "loading" ? (
        <LoaderCircle size={13} className="is-spinning" aria-hidden="true" />
      ) : savedFile ? (
        <Check size={13} aria-hidden="true" />
      ) : (
        <Download size={13} aria-hidden="true" />
      )}
      {status === "loading"
        ? "Guardando…"
        : savedFile
          ? `Descargado · ${readableSize(savedFile.size)}`
          : status === "error"
            ? "Reintentar offline"
            : "Disponible sin conexión"}
    </button>
  );
}
