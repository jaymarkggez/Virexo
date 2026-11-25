"use client";

import { useState } from "react";
import { ArrowDownToLine, CircleAlert } from "lucide-react";
import { downloadBlob, ErrorState, ProgressIndicator, SuccessState, Tooltip } from "./ui";

export type DownloadState =
  | { status: "available" | "canceled" }
  | { status: "ready" | "completed"; size: number }
  | { status: "handed-off"; size?: number }
  | { status: "waiting" | "downloading" | "processing"; activity: string; progress?: number }
  | { status: "failed" | "unsupported"; message: string };

export function DownloadAction({ state, onDownload, onCancel, cancelLabel = "Cancel download", label = "Download", filename, disabled, compact, showStatus = true }: {
  state: DownloadState;
  onDownload?: () => void;
  onCancel?: () => void;
  cancelLabel?: string;
  label?: string;
  filename?: string;
  disabled?: boolean;
  compact?: boolean;
  showStatus?: boolean;
}) {
  if (state.status === "unsupported") {
    return <p className="helper-text download-action-message" role="status">{state.message}</p>;
  }
  if (state.status === "waiting" || state.status === "downloading" || state.status === "processing") {
    return <div className="download-action-progress">
      {state.status === "waiting" ? <p className="helper-text" role="status">{state.activity}</p>
        : <ProgressIndicator value={state.progress} label={state.activity} />}
      {onCancel && <button className="text-button" onClick={onCancel}>{cancelLabel}</button>}
    </div>;
  }

  const actionLabel = state.status === "failed" ? "Retry download" : state.status === "ready" ? "Save file" : label;
  const accessibleName = filename ? actionLabel + " " + filename : actionLabel;
  if (compact) return <Tooltip label={state.status === "failed" ? state.message : "Download result"}>
    <button className="icon-button download-icon" type="button" aria-label={accessibleName} onClick={onDownload} disabled={disabled || !onDownload}>
      {state.status === "failed" ? <CircleAlert size={17} /> : <ArrowDownToLine size={17} />}
    </button>
  </Tooltip>;

  return <div className="download-action">
    <button className="button primary" type="button" aria-label={accessibleName} onClick={onDownload} disabled={disabled || !onDownload}>
      <ArrowDownToLine size={17} /> {actionLabel}
    </button>
    {showStatus && state.status === "completed" && <SuccessState>File saved.</SuccessState>}
    {showStatus && state.status === "handed-off" && <p className="helper-text" role="status">Download sent to your browser.</p>}
    {showStatus && state.status === "ready" && <p className="helper-text" role="status">The file is ready. Choose Save file to start the browser download.</p>}
    {showStatus && state.status === "canceled" && <p className="helper-text" role="status">Download canceled.</p>}
    {showStatus && state.status === "failed" && <ErrorState>{state.message}</ErrorState>}
  </div>;
}

export function FileDownload({ blob, name, compact, label, showStatus }: {
  blob: Blob; name: string; compact?: boolean; label?: string; showStatus?: boolean;
}) {
  const [state, setState] = useState<DownloadState>({ status: "available" });
  function save() {
    try {
      downloadBlob(blob, name);
      setState({ status: "handed-off", size: blob.size });
    } catch {
      setState({ status: "failed", message: "Download couldn’t start. Try again." });
    }
  }
  return <DownloadAction state={state} filename={name} compact={compact} label={label}
    showStatus={showStatus || state.status === "failed"} onDownload={save} />;
}
