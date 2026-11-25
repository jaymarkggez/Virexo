"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, FolderOpen, RotateCcw, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { allowedKinds, toolById } from "@/lib/catalog";
import { acceptFiles, formatSize, validateFile, type FileEntry } from "@/lib/files";
import { historyHref, historyStatuses, historyToolName, savedSettings } from "@/lib/history";
import type { HistoryItem, Job } from "@/lib/job";
import { FileDownload } from "./download-action";
import { FileInformation } from "./processing";
import { ErrorState, Modal } from "./ui";
import { useWorkspace } from "./workspace";

export function HistoryDetails({ item, job, onClose, onQueued, onViewBatch }: {
  item: HistoryItem; job?: Job; onClose: () => void; onQueued: () => void; onViewBatch: () => void;
}) {
  const { files, enqueue, clearHistory, ready } = useWorkspace();
  const chooser = useRef<HTMLInputElement>(null);
  const [checking, setChecking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [replacement, setReplacement] = useState<FileEntry[]>();
  const processing = item.tool === "download-original" ? undefined : item;
  const kinds = processing ? allowedKinds[processing.tool] ?? [] : [];
  const expected = processing?.inputIds?.length ?? 0;
  const available = [...files, ...(job?.entry ? [job.entry, ...(job.additionalEntries ?? [])] : [])];
  const originals = processing?.inputIds?.flatMap((id) => available.find((file) => file.id === id) ?? []) ?? [];
  const canUseOriginals = expected > 0 && originals.length === expected;
  const inputs = replacement ?? (canUseOriginals ? originals : []);
  const resumable = Boolean(processing?.options && expected && kinds.length);
  const settings = processing?.options ? savedSettings(processing.tool, processing.options) : [];
  const output = job?.status === "completed" && job.result && "blob" in job.result ? job.result : undefined;
  const href = processing ? toolById[processing.tool]?.href : "/video-downloader";

  async function select(selected: File[]) {
    if (!selected.length || checking) return;
    setReplacement([]);
    setError("");
    if (selected.length !== expected) {
      setError(expected === 1 ? "Choose one compatible file." : "Choose exactly " + expected + " compatible files.");
      return;
    }
    setChecking(true);
    try {
      const entries = await Promise.all(selected.map(async (file) => {
        try { return await validateFile(file, kinds); }
        catch (reason) { throw new Error(file.name + " — " + (reason instanceof Error ? reason.message : "This file couldn’t be read.")); }
      }));
      setReplacement(entries);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The selected files couldn’t be read.");
    } finally {
      setChecking(false);
    }
  }

  function move(index: number, direction: number) {
    if (!replacement) return;
    const next = [...replacement];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setReplacement(next);
  }

  function rerun() {
    if (!ready || !processing?.options || !expected || inputs.length !== expected) return;
    const result = enqueue(processing.tool, processing.options, inputs, expected > 1);
    if (result.ids.length) onQueued();
    else setError(result.error ?? "These files and settings are already in the queue.");
  }

  async function remove() {
    setRemoving(true);
    setError("");
    try {
      await clearHistory(item.id);
      onClose();
    } catch {
      setError("This history entry couldn’t be removed.");
      setRemoving(false);
    }
  }

  return <Modal open title="Run details" onClose={() => { if (!removing) onClose(); }}>
    <div className="history-detail">
      <h3 className="history-detail-filename">{item.filename}</h3>
      <dl className="file-information">
        <div><dt>Tool</dt><dd>{historyToolName(item.tool)}</dd></div>
        <div><dt>Outcome</dt><dd>{historyStatuses[item.status]}</dd></div>
        <div><dt>Finished</dt><dd>{new Date(item.finishedAt).toLocaleString()}</dd></div>
        {item.originalSize !== undefined && <div><dt>Input size</dt><dd>{formatSize(item.originalSize)}</dd></div>}
        {item.outputName && <div><dt>Output filename</dt><dd>{item.outputName}</dd></div>}
        {item.outputSize !== undefined && <div><dt>Output size</dt><dd>{formatSize(item.outputSize)}</dd></div>}
      </dl>
      {item.error && <p className="job-error">{item.error}</p>}
      {item.details && <FileInformation details={item.details} />}
      {settings.length > 0 && <section className="history-detail-section">
        <h4>Saved settings</h4>
        <dl className="file-information">
          {settings.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </section>}
      <div className="history-actions">
        {output && <FileDownload {...output} label="Download output" showStatus />}
        {href && <Link className="button secondary" href={href} onClick={onClose}><FolderOpen size={16} /> Open tool</Link>}
        {item.batchId && <Link className="button secondary" href={historyHref(item.batchId)} onClick={onViewBatch}>View batch history</Link>}
      </div>
      {item.outputName && !output && <p className="helper-text">Downloads are available while the result is in this tab’s queue.</p>}
      {resumable && <section className="history-detail-section">
        <h4>Run again</h4>
        {!inputs.length && <p className="helper-text">{expected === 1 ? "Choose a compatible file to apply the saved settings."
          : "Choose " + expected + " compatible files to apply the saved settings."}</p>}
        {inputs.length > 0 && <ul className="history-inputs" aria-label="Files to process">
          {inputs.map((file, index) => <li key={file.id}><span>{file.file.name}</span>
            {replacement && expected > 1 && <span>
              <button type="button" className="icon-button" disabled={index === 0}
                aria-label={"Move " + file.file.name + " up"} onClick={() => move(index, -1)}><ArrowUp size={15} /></button>
              <button type="button" className="icon-button" disabled={index + 1 === expected}
                aria-label={"Move " + file.file.name + " down"} onClick={() => move(index, 1)}><ArrowDown size={15} /></button>
            </span>}
          </li>)}
        </ul>}
        <input ref={chooser} type="file" hidden accept={acceptFiles(kinds)} multiple={expected > 1} aria-label="Select files to run again"
          onChange={(event) => {
            if (event.target.files) void select(Array.from(event.target.files));
            event.target.value = "";
          }} />
        <div className="history-actions">
          <button type="button" className="button primary" disabled={!ready || checking || removing || inputs.length !== expected}
            onClick={rerun}><RotateCcw size={16} /> Queue again</button>
          <button type="button" className="button secondary" disabled={checking || removing}
            onClick={() => chooser.current?.click()}>{checking ? "Checking files…" : expected === 1 ? "Choose file" : "Choose files"}</button>
          {replacement !== undefined && canUseOriginals && <button type="button" className="text-button" disabled={checking || removing}
            onClick={() => { setReplacement(undefined); setError(""); }}>Use original {expected === 1 ? "file" : "files"}</button>}
        </div>
      </section>}
      {error && <ErrorState>{error}</ErrorState>}
      <div className="history-detail-remove">
        {confirm ? <>
          <p className="helper-text">Remove this run from saved history?</p>
          <div className="history-actions">
            <button type="button" className="button secondary" disabled={removing} onClick={() => { setConfirm(false); setError(""); }}>Keep entry</button>
            <button type="button" className="button danger" disabled={removing} onClick={() => void remove()}>
              {removing ? "Removing…" : "Remove entry"}
            </button>
          </div>
        </> : <button type="button" className="text-button" onClick={() => { setConfirm(true); setError(""); }}>
          <Trash2 size={15} /> Remove from history
        </button>}
      </div>
    </div>
  </Modal>;
}

