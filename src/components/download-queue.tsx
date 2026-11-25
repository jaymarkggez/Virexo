"use client";

import Link from "next/link";
import { ArrowDownToLine, X } from "lucide-react";
import { toolById } from "@/lib/catalog";
import type { DownloadJob, DownloadStatus } from "@/lib/download-job";
import { formatSize } from "@/lib/files";
import { DownloadAction, type DownloadState } from "./download-action";
import { EmptyState, ProgressIndicator } from "./ui";
import { useWorkspace } from "./workspace";

const labels: Record<DownloadStatus, string> = {
  waiting: "Waiting", analyzing: "Analyzing", downloading: "Downloading", processing: "Processing",
  ready: "Ready to save", completed: "Completed", "handed-off": "Sent to browser", failed: "Failed", canceled: "Cancelled",
};

export function downloadActivity(job: DownloadJob) {
  if (job.received === undefined) return job.activity ?? labels[job.status];
  const amount = formatSize(job.received) + (job.size !== undefined ? " of " + formatSize(job.size) : "");
  return amount + " received" + (job.bytesPerSecond ? " · " + formatSize(job.bytesPerSecond) + "/s" : "");
}

export function downloadActionState(job?: DownloadJob): DownloadState {
  if (!job) return { status: "available" };
  switch (job.status) {
    case "waiting": return { status: "waiting", activity: job.activity ?? "Waiting in the download queue…" };
    case "analyzing":
    case "processing": return { status: "processing", activity: downloadActivity(job), progress: job.progress };
    case "downloading": return { status: "downloading", activity: downloadActivity(job), progress: job.progress };
    case "ready": return { status: "ready", size: job.size ?? 0 };
    case "completed": return { status: "completed", size: job.size ?? 0 };
    case "handed-off": return { status: "handed-off", size: job.size };
    case "canceled": return { status: "canceled" };
    case "failed": return { status: "failed", message: job.error ?? "Download failed." };
  }
}

const badgeColors: Partial<Record<DownloadStatus, string>> = {
  completed: "completed", "handed-off": "completed", processing: "processing", downloading: "processing",
  failed: "failed", canceled: "canceled",
};

export function DownloadQueue() {
  const { downloads, saveDownload, retryDownload, cancelDownload, dismissDownload } = useWorkspace();
  const showClear = downloads.some((job) => ["completed", "handed-off", "failed", "canceled"].includes(job.status));
  return <section className="panel processing-panel download-queue-panel" aria-label="Download queue">
    <div className="panel-heading">
      <div className="heading-with-icon"><ArrowDownToLine size={18} /><h2>Download queue</h2></div>
      {showClear && <button type="button" className="text-button" onClick={() => dismissDownload()}>Clear finished</button>}
    </div>
    {downloads.length ? <ul className="processing-list">
      {[...downloads].reverse().map((job) => <li className="processing-card download-job" key={job.id}>
        <div className="download-job-header">
          <div className="job-title">
            <strong title={job.filename}>{job.filename}</strong>
            <small>{job.source}{job.size !== undefined ? " · " + formatSize(job.size) : ""}</small>
          </div>
          <span className={"status-pill status-" + (badgeColors[job.status] ?? "queued")}>{labels[job.status]}</span>
          {!job.canCancel && !["waiting", "analyzing", "downloading", "processing"].includes(job.status)
            && <button type="button" className="icon-button" aria-label={"Dismiss download " + job.filename} onClick={() => dismissDownload(job.id)}><X size={16} /></button>}
        </div>
        {job.status === "waiting" && job.activity && <p className="helper-text">{job.activity}</p>}
        {["analyzing", "downloading", "processing"].includes(job.status) && <ProgressIndicator value={job.progress} label={downloadActivity(job)} />}
        {job.error && <p role="status" className="job-error">{job.error}</p>}
        {(job.canCancel || job.canRetry || job.status === "ready" || job.staged) && <div className="downloader-actions">
          {job.canCancel && <button type="button" className="button secondary" aria-label={"Cancel " + job.filename} onClick={() => cancelDownload(job.id)}>Cancel</button>}
          {job.canRetry && <button type="button" className="button secondary" aria-label={"Retry " + job.filename} onClick={() => retryDownload(job.id)}>Retry</button>}
          {job.status === "ready" && <DownloadAction state={downloadActionState(job)} onDownload={() => saveDownload(job.id)} filename={job.filename} showStatus={false} />}
          {job.staged && job.tool && <Link className="button secondary" href={toolById[job.tool].href}>Open {toolById[job.tool].name}</Link>}
        </div>}
      </li>)}
    </ul> : <EmptyState icon={ArrowDownToLine} title="Your download queue is empty">Downloads and link transfers appear here.</EmptyState>}
  </section>;
}

