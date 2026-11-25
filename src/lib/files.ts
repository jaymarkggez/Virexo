import { formatsByKind, type FileKind } from "./catalog";
import { detectFile, type DetectedFile, type FileFormat } from "./validation";
import { hasPdfHeader, maxDocumentBytes } from "./pdf-options";
import { readImageHeader } from "./image-header";

export type FileEntry = { id: string; file: File } & (DetectedFile | { kind: "pdf"; format: "PDF" });
export const maxFiles = 30;

const mimeTypes: Record<FileFormat | "PDF", string> = {
  PDF: "application/pdf",
  PNG: "image/png", JPEG: "image/jpeg", JPG: "image/jpeg", WebP: "image/webp",
  MP4: "video/mp4", MOV: "video/quicktime", WebM: "video/webm",
  MP3: "audio/mpeg", WAV: "audio/wav", AAC: "audio/aac", M4A: "audio/mp4",
};

export function previewType(format: FileEntry["format"]) {
  return mimeTypes[format];
}

export function createId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, "0")).join("");
}

export function acceptFiles(kinds: FileKind[]) {
  return kinds.flatMap((kind) => formatsByKind[kind].map((format) => "." + format.toLowerCase())).join(",");
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0) + " KB";
  return (bytes / 1024 ** 2).toFixed(1) + " MB";
}

export async function validateFile(file: File, kinds: FileKind[]): Promise<FileEntry> {
  let detected: DetectedFile;
  try {
    detected = await detectFile(file);
  } catch (error) {
    if (!file.size || !hasPdfHeader(new Uint8Array(await file.slice(0, 1024).arrayBuffer()))) throw error;
    if (!kinds.includes("pdf")) throw new Error("PDF files aren’t supported by this tool.");
    if (file.size > maxDocumentBytes) throw new Error("This PDF exceeds the 100 MB limit.");
    return { id: createId(), file, kind: "pdf", format: "PDF" };
  }
  if (!kinds.includes(detected.kind)) throw new Error(detected.format + " files aren’t supported by this tool.");
  if (detected.kind === "image") await readImageHeader(file, detected.format);
  return { id: createId(), file, ...detected };
}
