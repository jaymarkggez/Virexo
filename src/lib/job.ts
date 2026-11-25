import type { ToolId } from "./catalog";
export type { ToolId } from "./catalog";
import type { FileEntry } from "./files";
import type { GifSettings } from "./gif";
import type { AudioBitrate, AudioEdit } from "./audio";
import type { ImageOperation } from "./image-options";
import type { PdfSettings } from "./pdf-options";

export type Preset = "balanced" | "smaller" | "higher";
export type JobOptions = {
  format?: string;
  quality?: number;
  preset?: Preset;
  resolution?: string;
  gif?: GifSettings;
  audioBitrate?: AudioBitrate;
  audioEdit?: AudioEdit;
  image?: ImageOperation;
  pdf?: PdfSettings;
};
export type MediaDetails = {
  filename: string;
  format: string;
  size: number;
  kind: string;
  width?: number;
  height?: number;
  duration?: number;
  frameRate?: number;
  sampleRate?: number;
  channels?: number;
  codec?: string;
  aspectRatio?: string;
  color?: string;
  colorProfile?: string;
  pageCount?: number;
  firstPageSize?: string;
  documentTitle?: string;
  pdfVersion?: string;
  exif?: [string, string][];
};
export type JobResult = { blob: Blob; name: string; originalPreview?: Blob; outputPreview?: Blob } | { details: MediaDetails };
export type JobStatus = "queued" | "processing" | "completed" | "failed" | "canceled";
export type JobOutcome = Extract<JobStatus, "completed" | "failed" | "canceled">;
export type DownloadOutcome = JobOutcome | "handed-off";
export type HistoryItem = {
  id: string;
  batchId?: string;
  filename: string;
  createdAt: number;
  finishedAt: number;
  outputSize?: number;
  outputName?: string;
  error?: string;
  details?: MediaDetails;
} & (
  | { tool: ToolId; originalSize: number; status: JobOutcome; options?: JobOptions; inputIds?: string[] }
  | { tool: "download-original"; originalSize?: number; status: DownloadOutcome }
);
export type Job = {
  id: string;
  batchId?: string;
  paused?: boolean;
  tool: ToolId;
  entry?: FileEntry;
  additionalEntries?: FileEntry[];
  filename: string;
  originalSize: number;
  options: JobOptions;
  status: JobStatus;
  createdAt: number;
  progress?: number;
  message?: string;
  error?: string;
  result?: JobResult;
};

export const maxHistoryItems = 150;
export const maxQueueJobs = 60;
export const maxRetainedOutputBytes = 256 * 1024 * 1024;

export function retainedOutputBytes(jobs: Job[]) {
  return jobs.reduce((total, job) => total + (job.result && "blob" in job.result ? job.result.blob.size + (job.result.originalPreview?.size ?? 0) + (job.result.outputPreview?.size ?? 0) : 0), 0);
}

export function getSavings(original: number, output: number) {
  const percent = ((original - output) / original) * 100;
  if (Math.abs(percent) < 0.1) return "Same size";
  const value = Math.abs(percent).toFixed(Math.abs(percent) < 1 ? 1 : 0);
  return value + "% " + (percent > 0 ? "smaller" : "larger");
}
