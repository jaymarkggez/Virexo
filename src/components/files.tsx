"use client";

import { useEffect, useRef, useState, type ComponentPropsWithRef, type DragEvent } from "react";
import { ArrowDown, ArrowUp, AudioLines, CloudUpload, FileImage, FileText, Files, Film, ImageIcon, LoaderCircle, Play, Trash2, X } from "lucide-react";
import { formatsByKind, type FileKind } from "@/lib/catalog";
import { acceptFiles, formatSize, previewType, type FileEntry } from "@/lib/files";
import { ErrorState, Modal, Tooltip } from "./ui";
import { useWorkspace } from "./workspace";

const fileIcons = { image: FileImage, video: Film, audio: AudioLines, pdf: FileText };

export function FileUploader({ kinds, compact = false, onSelect, sizeHint }: { kinds: FileKind[]; compact?: boolean; onSelect?: (entry: FileEntry) => void; sizeHint?: string }) {
  const { addFiles } = useWorkspace();
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const depth = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const checking = useRef(false);

  async function pick(selected: FileList | File[]) {
    if (!selected.length) return;
    if (onSelect && selected.length !== 1) {
      setErrors(["Choose one " + (kinds.length === 1 ? (kinds[0] === "pdf" ? "PDF" : kinds[0] + " file") : "file") + " at a time."]);
      return;
    }
    if (checking.current) {
      setErrors(["Wait for the current files to finish being checked."]);
      return;
    }
    checking.current = true;
    setBusy(true);
    try {
      setErrors(await addFiles(Array.from(selected), kinds, onSelect && (([entry]) => onSelect(entry))));
    } catch {
      setErrors(["The selected files couldn’t be opened."]);
    } finally {
      setBusy(false);
      checking.current = false;
    }
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    depth.current = 0;
    setDrag(false);
    void pick(event.dataTransfer.files);
  }

  return <div className={compact ? "uploader compact" : "uploader"}>
    <div className={"drop-zone" + (drag ? " dragging" : "")}
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault(); depth.current++; setDrag(true);
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault(); event.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setDrag(false); }}
      onDrop={drop}>
      <span className="upload-icon">{busy ? <LoaderCircle size={26} className="animate-spin" /> : <CloudUpload size={27} />}</span>
      <h2>{busy ? "Checking files…" : "Drag & drop your files"}</h2>
      <p>{compact ? "Video, image, audio, and PDF files" : kinds.flatMap((kind) => formatsByKind[kind]).join(" · ")}</p>
      <input ref={input} type="file" multiple={!onSelect} accept={acceptFiles(kinds)} hidden aria-label="Choose files"
        onChange={(event) => { if (event.target.files) void pick(event.target.files); event.target.value = ""; }} />
      <button id={compact ? "browse-dashboard-files" : undefined} className="button primary" type="button" disabled={busy} onClick={() => input.current?.click()}>
        <Files size={16} /> Browse files
      </button>
      <span className="upload-limit">{sizeHint ?? (compact && kinds.includes("pdf") ? "Up to 250 MB per media file · 100 MB per PDF" : "Up to 250 MB per file")}</span>
    </div>
    {errors.length > 0 && <ErrorState>{errors.map((error, index) => <p key={index}>{error}</p>)}</ErrorState>}
  </div>;
}

export function usePreviewURL(file: Blob | undefined, type = file?.type) {
  const [preview, setPreview] = useState<{ file: Blob; url: string }>();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(!type || file.type === type ? file : file.slice(0, file.size, type));
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file, type]);
  return preview?.file === file ? preview?.url : undefined;
}

function PdfPreview({ file }: { file: File }) {
  const [preview, setPreview] = useState<{ blob: Blob; pages: number }>();
  const [error, setError] = useState<string>();
  const url = usePreviewURL(error ? undefined : preview?.blob);
  useEffect(() => {
    const controller = new AbortController();
    void import("@/lib/pdf").then(({ previewPdf }) => previewPdf(file, controller.signal)).then((result) => {
      if (!controller.signal.aborted) setPreview(result);
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Preview unavailable.");
    });
    return () => controller.abort();
  }, [file]);
  return <div className="file-preview pdf-file-preview">
    {error ? <ErrorState>{error}</ErrorState>
      : url ? <img src={url} alt="First page of the PDF" onError={() => setError("Preview unavailable.")} />
        : <p role="status">Rendering first page…</p>}
    <p>PDF · {formatSize(file.size)}{preview && " · " + preview.pages + (preview.pages === 1 ? " page" : " pages")}</p>
  </div>;
}

type PlaybackProps<T extends "video" | "audio"> = Pick<ComponentPropsWithRef<T>, "ref" | "onLoadedMetadata" | "onTimeUpdate" | "onEnded" | "onError">;

export function FilePreview({ entry, thumbnail = false, poster, videoProps, audioProps }: {
  entry: FileEntry; thumbnail?: boolean; poster?: string; videoProps?: PlaybackProps<"video">; audioProps?: PlaybackProps<"audio">;
}) {
  const [failed, setFailed] = useState(false);
  const canPreview = entry.kind !== "pdf" && !failed && (!thumbnail || entry.kind === "image");
  const url = usePreviewURL(canPreview ? entry.file : undefined, previewType(entry.format));
  const Icon = fileIcons[entry.kind];
  if (thumbnail) {
    return <span className={"file-thumb file-thumb-" + entry.kind} aria-hidden="true">
      {url && !failed ? <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> : <Icon size={18} />}
    </span>;
  }
  if (entry.kind === "pdf") return <PdfPreview key={entry.id} file={entry.file} />;
  return <div className="file-preview">
    {!url || failed ? <div className="preview-fallback"><Icon size={28} /><p>{failed ? "Preview is unavailable for this file." : "Loading preview…"}</p></div>
      : entry.kind === "image" ? <img src={url} alt={entry.file.name} onError={() => setFailed(true)} />
      : entry.kind === "video" ? <video {...videoProps} src={url} poster={poster} controls playsInline preload="metadata"
        onError={(event) => { setFailed(true); videoProps?.onError?.(event); }} />
      : <audio {...audioProps} src={url} controls preload="metadata" aria-label="Original audio"
        onError={(event) => { setFailed(true); audioProps?.onError?.(event); }} />}
    <p>{entry.format} · {formatSize(entry.file.size)}</p>
  </div>;
}

export function FileQueue({ entries, onClear, onMove, selection }: {
  entries: FileEntry[]; onClear: () => void; onMove?: (index: number, direction: number) => void;
  selection?: { excluded: ReadonlySet<string>; onToggle: (id: string) => void };
}) {
  const { removeFile } = useWorkspace();
  const [previewId, setPreviewId] = useState<string>();
  const preview = entries.find((entry) => entry.id === previewId);
  if (!entries.length) return null;
  const title = selection ? "Compatible files" : "Selected files";
  return <section className="panel file-queue" aria-label={title}>
    <div className="panel-heading">
      <h2>{title} <span className="count">{entries.length}</span></h2>
      <button className="text-button" onClick={onClear}><Trash2 size={15} /> Clear files</button>
    </div>
    <ul className="file-list">
      {entries.map((entry, index) => <li key={entry.id}>
        {selection && <input type="checkbox" className="batch-file-checkbox" aria-label={"Include " + entry.file.name}
          checked={!selection.excluded.has(entry.id)} onChange={() => selection.onToggle(entry.id)} />}
        <button className="file-main" onClick={() => setPreviewId(entry.id)} aria-label={"Preview " + entry.file.name}>
          <FilePreview entry={entry} thumbnail />
          <span><strong>{entry.file.name}</strong><small>{entry.format} · {formatSize(entry.file.size)}</small></span>
        </button>
        {onMove && <>
          <Tooltip label="Move up"><button type="button" className="icon-button" disabled={index === 0}
            aria-label={"Move " + entry.file.name + " up"} onClick={() => onMove(index, -1)}><ArrowUp size={16} /></button></Tooltip>
          <Tooltip label="Move down"><button type="button" className="icon-button" disabled={index === entries.length - 1}
            aria-label={"Move " + entry.file.name + " down"} onClick={() => onMove(index, 1)}><ArrowDown size={16} /></button></Tooltip>
        </>}
        <Tooltip label="Preview file"><button className="icon-button" onClick={() => setPreviewId(entry.id)} aria-label={"Open preview for " + entry.file.name}>
          {entry.kind === "image" ? <ImageIcon size={16} /> : entry.kind === "pdf" ? <FileText size={16} /> : <Play size={16} />}
        </button></Tooltip>
        <Tooltip label="Remove file"><button className="icon-button" onClick={() => removeFile(entry.id)} aria-label={"Remove " + entry.file.name}><X size={17} /></button></Tooltip>
      </li>)}
    </ul>
    <Modal open={!!preview} title={preview?.file.name ?? "File preview"} onClose={() => setPreviewId(undefined)}>
      {preview && <FilePreview key={preview.id} entry={preview} />}
    </Modal>
  </section>;
}
