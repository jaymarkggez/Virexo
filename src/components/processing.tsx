"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, Check, CircleAlert, Clock3, Eye, FileSearch, FileText, ListTodo, RotateCcw, X } from "lucide-react";
import { toolById, type ToolId } from "@/lib/catalog";
import { formatSize, type FileEntry } from "@/lib/files";
import { historyHref } from "@/lib/history";
import { getSavings, type Job, type MediaDetails } from "@/lib/job";
import { FileDownload } from "./download-action";
import { FilePreview, usePreviewURL } from "./files";
import { EmptyState, Modal, ProgressIndicator, Tooltip } from "./ui";
import { useWorkspace } from "./workspace";

const statusLabels = { queued: "Queued", processing: "Processing", completed: "Completed", failed: "Failed", canceled: "Canceled" };

export function formatDuration(seconds: number) {
  const hundredths = Math.round(seconds * 100);
  const minutes = Math.floor(hundredths / 6000);
  const remainder = ((hundredths % 6000) / 100).toFixed(2);
  return minutes ? minutes + "m " + remainder + "s" : remainder + " s";
}

export function FileInformation({ details }: { details: MediaDetails }) {
  const properties = [
    ["Filename", details.filename],
    ["Format", details.format],
    ["File size", formatSize(details.size)],
    ["Media type", details.kind],
    ["Pages", details.pageCount],
    ["First page", details.firstPageSize],
    ["PDF version", details.pdfVersion],
    ["Document title", details.documentTitle],
    ["Dimensions", details.width && details.height ? details.width + " × " + details.height + " px" : undefined],
    ["Duration", typeof details.duration === "number" ? formatDuration(details.duration) : undefined],
    ["Frame rate", details.frameRate ? details.frameRate + " fps" : undefined],
    ["Sample rate", details.sampleRate ? details.sampleRate + " Hz" : undefined],
    ["Channels", details.channels],
    ["Codec", details.codec],
    ["Aspect ratio", details.aspectRatio],
    ["Color", details.color],
    ["Color profile", details.colorProfile],
    ...(details.exif ?? []),
  ];
  return <dl className="file-information">
    {properties.filter(([, value]) => value).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
  </dl>;
}

function GifOutputPreview({ blob, name }: { blob: Blob; name: string }) {
  const url = usePreviewURL(blob);
  const [failed, setFailed] = useState(false);
  return <figure className="gif-result-preview">
    {url && !failed
      ? <img src={url} alt={"GIF preview of " + name} loading="lazy" decoding="async" onError={() => setFailed(true)} />
      : <p className="helper-text" role="status">{failed ? "Preview unavailable. You can still download the GIF." : "Loading GIF preview…"}</p>}
  </figure>;
}

function AudioOutputPreview({ blob, name }: { blob: Blob; name: string }) {
  const [failed, setFailed] = useState(false);
  const url = usePreviewURL(failed ? undefined : blob);
  return <div className="audio-output-preview">
    <p>{name}</p>
    {url && !failed && <audio src={url} controls preload="none" aria-label="Output audio" onError={() => setFailed(true)} />}
    {failed && <p className="helper-text" role="status">This browser can’t play the output. You can still download the audio.</p>}
  </div>;
}

function ImageComparison({ before, after }: { before: Blob; after: Blob }) {
  const original = usePreviewURL(before);
  const result = usePreviewURL(after);
  return <div className="image-comparison">
    <figure><figcaption>Original</figcaption>{original && <img src={original} alt="Original image" />}</figure>
    <figure><figcaption>Output</figcaption>{result && <img src={result} alt="Output image" />}</figure>
  </div>;
}

export function ProcessingCard({ job, compact = false }: { job: Job; compact?: boolean }) {
  const { cancel, retry, removeJob } = useWorkspace();
  const [preview, setPreview] = useState<FileEntry>();
  const [compare, setCompare] = useState(false);
  const tool = toolById[job.tool];
  const result = job.result;
  const output = result && "blob" in result ? result : undefined;
  const details = result && "details" in result ? result.details : undefined;
  const gif = output?.blob.type === "image/gif";
  const audio = output?.blob.type.startsWith("audio/");
  const running = job.status === "queued" || job.status === "processing";
  const statusIcon = job.status === "completed" ? <Check size={12} /> : job.status === "failed" ? <CircleAlert size={12} /> : null;
  return <li className={"processing-card" + (compact ? " processing-compact" : "")}>
    <div className="job-row">
      <span className={"job-icon tone-" + tool.color}><tool.icon size={17} /></span>
      <div className="job-title"><strong title={job.filename}>{job.filename}</strong><small>{tool.name} · {formatSize(job.originalSize)}</small></div>
      <span className={"status-pill status-" + job.status}>{statusIcon}{job.status === "queued" && job.paused ? "Paused" : statusLabels[job.status]}</span>
      {running && <Tooltip label="Cancel job"><button className="icon-button" onClick={() => cancel(job.id)} aria-label={"Cancel " + job.filename}><X size={16} /></button></Tooltip>}
      {job.status === "failed" && <Tooltip label="Retry job"><button className="icon-button" onClick={() => retry(job.id)} aria-label={"Retry " + job.filename}><RotateCcw size={16} /></button></Tooltip>}
      {compact && output && <FileDownload compact {...output} />}
      {!running && !compact && <Tooltip label="Dismiss result"><button className="icon-button" onClick={() => removeJob(job.id)} aria-label={"Dismiss " + job.filename}><X size={16} /></button></Tooltip>}
    </div>
    {job.status === "processing" && <ProgressIndicator value={job.progress} label={job.message ?? "Starting…"} />}
    {job.error && <p className="job-error" role="status">{job.error}</p>}
    {details && !compact && <FileInformation details={details} />}
    {details && job.tool === "image-inspect" && !compact && !details.exif?.length
      && <p className="helper-text">No supported EXIF tags were found in the inspected metadata.</p>}
    {output && gif && !compact && <GifOutputPreview key={output.name} {...output} />}
    {output && audio && !compact && <AudioOutputPreview key={output.name} {...output} />}
    {output && !compact && (job.tool.startsWith("pdf-") || job.tool === "images-to-pdf") && !audio &&
      <p className="document-result-name">{output.name}</p>}
    {output && <div className="job-output">
      <div>
        <span>{gif ? "Original video " : job.tool.startsWith("image-") ? "Original " : ""}{formatSize(job.originalSize)} <span aria-hidden="true">→</span> {gif ? "GIF " : job.tool.startsWith("image-") ? "Output " : ""}{formatSize(output.blob.size)}</span>
        <strong>{getSavings(job.originalSize, output.blob.size)}</strong>
      </div>
      {!compact && <div className="job-output-actions">
        {output.blob.type === "application/pdf" && <button className="button secondary" onClick={() => {
          const file = new File([output.blob], output.name, { type: output.blob.type });
          setPreview({ id: job.id, file, kind: "pdf", format: "PDF" });
        }}><Eye size={16} /> Preview PDF</button>}
        {!gif && output.blob.type.startsWith("image/") && <button className="button secondary" onClick={() => {
          if (output.originalPreview && output.outputPreview) { setCompare(true); return; }
          const file = new File([output.blob], output.name, { type: output.blob.type });
          const subtype = output.blob.type.slice("image/".length);
          setPreview({ id: job.id, file, kind: "image", format: subtype === "webp" ? "WebP" : subtype === "jpeg" ? "JPEG" : "PNG" });
        }}><Eye size={16} /> Preview result</button>}
        <FileDownload {...output} label={gif ? "Download GIF" : undefined} />
      </div>}
    </div>}
    {details && compact && <Link className="text-button" href={tool.href}><FileSearch size={14} /> View file details</Link>}
    {compare && output?.originalPreview && output.outputPreview && <Modal open title={output.name} onClose={() => setCompare(false)}>
      <ImageComparison before={output.originalPreview} after={output.outputPreview} />
    </Modal>}
    {preview && <Modal open title={preview.file.name} onClose={() => setPreview(undefined)}>
      <FilePreview entry={preview} />
    </Modal>}
  </li>;
}

export function ProcessingQueue({ compact = false, tool, ids, batchId, showHistory = false }: { compact?: boolean; tool?: ToolId; ids?: string[]; batchId?: string; showHistory?: boolean }) {
  const { jobs, clearFinished, queuePaused } = useWorkspace();
  const matching = jobs.filter((job) => (!tool || job.tool === tool) && (!ids || ids.includes(job.id))
    && (!batchId || job.batchId === batchId));
  const sorted = [...matching].sort((a, b) => {
    const order = { processing: 0, queued: 1, failed: 2, completed: 2, canceled: 2 };
    return order[a.status] - order[b.status] || (order[a.status] === 2 ? b.createdAt - a.createdAt : a.createdAt - b.createdAt);
  });
  const pending = matching.filter((job) => job.status === "queued" || job.status === "processing").length;
  return <section className={"panel processing-panel" + (compact ? " compact-panel" : "")} aria-label="Processing queue">
    <div className="panel-heading">
      <div className="heading-with-icon"><Activity size={18} /><h2>{batchId ? "Batch files" : ids ? "Local conversion results" : tool ? "Results & queue" : "Processing queue"}</h2></div>
      {pending > 0 && <span className="count">{pending}</span>}
      {!compact && !ids && matching.some((job) => job.status !== "queued" && job.status !== "processing")
        && <button className="text-button" onClick={() => clearFinished(tool, batchId)}>Clear finished</button>}
    </div>
    {queuePaused && pending > 0 && <div className="queue-notice" role="status">
      <p>Processing is paused to free up memory. Download the results you want to keep, then clear finished jobs.</p>
      <button className="text-button" onClick={() => clearFinished()}>Clear all finished jobs</button>
    </div>}
    {sorted.length ? <ul className="processing-list">{sorted.map((job) => <ProcessingCard key={job.id} job={job} compact={compact} />)}</ul>
      : <EmptyState icon={ListTodo} title="Your queue is empty">Jobs will appear here while they run.</EmptyState>}
    {showHistory && !!sorted.length && <Link href={historyHref(batchId)} className="panel-footer-link">View processing history</Link>}
  </section>;
}

export function RecentFiles() {
  const { history, ready } = useWorkspace();
  const recent = history.filter((item) => item.status === "completed" || item.status === "handed-off").slice(0, 4);
  return <section className="panel compact-panel recent-panel">
    <div className="panel-heading">
      <div className="heading-with-icon"><Clock3 size={18} /><h2>Recent files</h2></div>
      <Link className="quiet-link" href="/history">View all</Link>
    </div>
    {recent.length ? <ul className="recent-list">
      {recent.map((item) => <li key={item.id}><span className="job-icon tone-mint"><FileText size={17} /></span>
        <div className="job-title"><strong title={item.filename}>{item.filename}</strong><small>{item.tool === "download-original" ? "Original download" : toolById[item.tool].name}{item.originalSize !== undefined && " · " + formatSize(item.originalSize)}</small></div></li>)}
    </ul> : <EmptyState icon={FileText} title={ready ? "No recent files" : "Loading files…"}>{ready && "Processed files will appear here."}</EmptyState>}
  </section>;
}
