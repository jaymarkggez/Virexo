"use client";

import { Activity, FileArchive, Layers3, LockKeyhole, Pause, Play, RotateCcw, Settings2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { allowedKinds, toolById, tools, type FileKind, type ToolId } from "@/lib/catalog";
import type { BatchOutput } from "@/lib/batch-archive";
import { createId, formatSize } from "@/lib/files";
import { maxRetainedOutputBytes, type Job, type JobOptions } from "@/lib/job";
import { maxRasterPages, maxTextPages } from "@/lib/pdf-options";
import { FileDownload } from "./download-action";
import { FileQueue, FileUploader } from "./files";
import { PdfPageRange, PdfRasterOptions, PdfSplitMode } from "./pdf-settings";
import { ProcessingQueue } from "./processing";
import { defaultMediaOptions, MediaOutputSettings, PageHeading } from "./tool-page";
import { EmptyState, ErrorState, FormatSelector, ProgressIndicator } from "./ui";
import { useWorkspace } from "./workspace";

const operations = [
  "image-convert", "image-compress", "video-convert", "video-compress", "audio-convert", "audio-extract",
  "pdf-split", "pdf-to-images", "pdf-to-text",
] as const satisfies readonly ToolId[];
const uploadKinds: FileKind[] = ["image", "video", "audio", "pdf"];
type Operation = typeof operations[number];

function initialOptions(tool: Operation): JobOptions {
  if (tool === "pdf-to-images") return { format: "png", pdf: { pages: "", dpi: "150" } };
  if (tool === "pdf-split") return { pdf: { pages: "", separate: false } };
  if (tool === "pdf-to-text") return { pdf: { pages: "" } };
  return defaultMediaOptions(tool);
}

function BatchArchive({ outputs, tool }: { outputs: BatchOutput[]; tool: ToolId }) {
  const [archive, setArchive] = useState<Blob>();
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const running = useRef<AbortController | null>(null);
  const total = outputs.reduce((size, output) => size + output.blob.size, 0);
  const tooLarge = total > maxRetainedOutputBytes;

  useEffect(() => () => {
    const active = running.current;
    running.current = null;
    active?.abort();
  }, []);

  async function prepare() {
    if (running.current || tooLarge) return;
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    setError(undefined);
    setProgress(0);
    try {
      const { createBatchArchive } = await import("@/lib/batch-archive");
      const blob = await createBatchArchive(outputs, maxRetainedOutputBytes, signal, setProgress);
      if (!signal.aborted) setArchive(blob);
    } catch (reason) {
      if (!signal.aborted) setError(reason instanceof Error ? reason.message : "The ZIP couldn’t be prepared.");
    } finally {
      if (running.current === controller) {
        running.current = null;
        setProgress(undefined);
      }
    }
  }

  return <div className="batch-archive">
    {archive ? <div className="batch-actions">
      <FileDownload blob={archive} name={"virexo-" + tool + ".zip"} label="Download ZIP" showStatus />
      <button type="button" className="text-button" onClick={() => setArchive(undefined)}>Discard ZIP</button>
    </div> : progress !== undefined ? <>
      <ProgressIndicator value={progress} label="Preparing ZIP…" />
      <button type="button" className="text-button" onClick={() => running.current?.abort()}>Cancel ZIP preparation</button>
    </> : <>
      <div className="batch-actions">
        <button type="button" className="button secondary" disabled={tooLarge} onClick={() => void prepare()}>
          <FileArchive size={16} /> {error ? "Retry ZIP preparation" : "Prepare ZIP"} ({outputs.length})
        </button>
        <span className="helper-text">{formatSize(total)} across {outputs.length} completed {outputs.length === 1 ? "file" : "files"}</span>
      </div>
      {tooLarge && <p className="helper-text">This batch is too large for one ZIP. Download the results individually below.</p>}
    </>}
    {error && <ErrorState>{error}</ErrorState>}
  </div>;
}

function BatchResults({ batches, batchId, jobs, onChoose }: {
  batches: Map<string, Job[]>; batchId: string; jobs: Job[]; onChoose: (id: string) => void;
}) {
  const { queuePaused, cancelBatch, retryBatch, pauseBatch } = useWorkspace();
  const counts = { queued: 0, processing: 0, completed: 0, failed: 0, canceled: 0 };
  for (const job of jobs) counts[job.status]++;
  const waiting = counts.queued + counts.processing;
  const finished = jobs.length - waiting;
  const paused = jobs.some((job) => job.status === "queued" && job.paused);
  const complete = jobs.filter((job) => job.status === "completed" && job.result && "blob" in job.result);
  const outputs = complete.flatMap(({ result }) => result && "blob" in result ? [result] : []);
  const archiveKey = complete.map(({ id }) => id).join(",");
  const canArchive = !counts.processing && (!counts.queued || paused || queuePaused);
  const tool = jobs[0].tool;

  return <>
    <section className="panel batch-summary" aria-label="Batch status">
      <div className="panel-heading"><div className="heading-with-icon"><Activity size={18} /><h2>{toolById[tool].name} batch</h2></div></div>
      <div className="batch-summary-body">
        {batches.size > 1 && <FormatSelector label="Show batch" value={batchId}
          options={[...batches].reverse().map(([id, [first, ...rest]]) => [id, toolById[first.tool].name + " · "
            + (rest.length + 1) + (rest.length ? " files · " : " file · ") + new Date(first.createdAt).toLocaleTimeString()])}
          onChange={onChoose} />}
        <ProgressIndicator value={Math.floor(finished / jobs.length * 100)} label={finished + " of " + jobs.length + " files finished"} />
        <dl className="batch-counts">
          {([["Queued", counts.queued], ["Processing", counts.processing], ["Completed", counts.completed], ["Failed", counts.failed],
            ["Canceled", counts.canceled]] as const).map(([name, count]) => <div key={name}><dt>{name}</dt><dd>{count}</dd></div>)}
        </dl>
        {(waiting > 0 || counts.failed > 0) && <div className="batch-actions">
          {counts.queued > 0 && <button type="button" className="button secondary" onClick={() => pauseBatch(batchId, !paused)}>
            {paused ? <Play size={16} /> : <Pause size={16} />} {paused ? "Resume batch" : "Pause batch"}
          </button>}
          {waiting > 0 && <button type="button" className="button secondary" onClick={() => cancelBatch(batchId)}><X size={16} /> Cancel batch</button>}
          {counts.failed > 0 && <button type="button" className="button secondary" onClick={() => retryBatch(batchId)}>
            <RotateCcw size={16} /> Retry failed ({counts.failed})
          </button>}
        </div>}
        {paused && <p className="helper-text" role="status">{counts.processing
          ? "The current file will finish before the batch pauses." : "This batch is paused."}</p>}
        {outputs.length > 0 && canArchive && <BatchArchive key={archiveKey} outputs={outputs} tool={tool} />}
      </div>
    </section>
    <ProcessingQueue batchId={batchId} showHistory />
  </>;
}

export function BatchProcessing() {
  const { files, ready, jobs, clearFiles, enqueue } = useWorkspace();
  const [tool, setTool] = useState<Operation>("image-convert");
  const [options, setOptions] = useState(() => initialOptions("image-convert"));
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedBatch, setSelectedBatch] = useState<string>();
  const [queuedCount, setQueuedCount] = useState(0);
  const [error, setError] = useState<string>();
  const kinds = allowedKinds[tool];
  const entries = files.filter((file) => kinds.includes(file.kind));
  const selected = entries.filter(({ id }) => !excluded.has(id));
  const incompatible = files.length - entries.length;
  const batches = new Map<string, Job[]>();
  for (const job of jobs) {
    if (!job.batchId) continue;
    const group = batches.get(job.batchId) ?? [];
    group.push(job);
    batches.set(job.batchId, group);
  }
  const batchId = selectedBatch && batches.has(selectedBatch) ? selectedBatch : [...batches.keys()].at(-1);

  function chooseOperation(value: string) {
    const next = operations.find((item) => item === value);
    if (!next) return;
    setTool(next);
    setOptions(initialOptions(next));
    setQueuedCount(0);
    setError(undefined);
  }

  function updateOptions(value: JobOptions) {
    setOptions(value);
    setQueuedCount(0);
    setError(undefined);
  }

  function toggle(id: string) {
    setQueuedCount(0);
    setExcluded((current) => {
      const next = new Set(files.filter((file) => current.has(file.id)).map((file) => file.id));
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setError(undefined);
  }

  function runBatch() {
    if (!ready || !selected.length) return;
    const id = createId();
    const result = enqueue(tool, options, selected, false, id);
    setError(result.error);
    setQueuedCount(result.ids.length);
    if (result.ids.length) setSelectedBatch(id);
  }

  const split = tool === "pdf-split";
  const render = tool === "pdf-to-images";
  const text = tool === "pdf-to-text";
  const badge = tools.find(({ href }) => href === "/batch-processing");
  return <div className="inner-page">
    <PageHeading title="Batch Processing" description="Apply the same settings to multiple files and download the results together." tool={badge} />
    <div className="tool-work-grid">
      <div className="tool-upload-column">
        <FileUploader kinds={uploadKinds} sizeHint="250 MB per media file · 100 MB per PDF" />
        <FileQueue entries={entries} onClear={() => { clearFiles(kinds); setQueuedCount(0); setError(undefined); }} selection={{ excluded, onToggle: toggle }} />
        {incompatible > 0 && <p className="helper-text">{incompatible === 1 ? "1 selected file is" : incompatible + " selected files are"} for another operation.</p>}
      </div>
      <section className="panel tool-settings">
        <div className="panel-heading"><div className="heading-with-icon"><Settings2 size={19} /><h2>Batch settings</h2></div></div>
        <div className="field-stack">
          <FormatSelector label="Operation" value={tool} options={operations.map((id) => [id, toolById[id].name])} onChange={chooseOperation} />
          {(split || render || text) ? <>
            <PdfPageRange value={options.pdf?.pages ?? ""} onChange={(pages) => updateOptions({ ...options, pdf: { ...options.pdf, pages } })}
              limit={text ? maxTextPages : render || options.pdf?.separate ? maxRasterPages : undefined} />
            {split && <PdfSplitMode separate={!!options.pdf?.separate}
              onChange={(separate) => updateOptions({ ...options, pdf: { ...options.pdf, separate } })} />}
            {render && <PdfRasterOptions format={options.format ?? "png"} dpi={options.pdf?.dpi ?? "150"}
              onFormat={(format) => updateOptions({ ...options, format })}
              onDpi={(dpi) => updateOptions({ ...options, pdf: { ...options.pdf, dpi } })} />}
            {text && <p className="helper-text">Text export works with selectable text. Scanned pages require OCR.</p>}
          </> : <MediaOutputSettings id={tool} options={options} onChange={updateOptions} />}
        </div>
        <button className="button primary process-button" type="button" disabled={!ready || !selected.length} onClick={runBatch}>
          <Layers3 size={17} /> Queue batch{selected.length > 0 && " (" + selected.length + ")"}
        </button>
        {queuedCount > 0 && <p className="helper-text batch-queue-note" role="status">{queuedCount} {queuedCount === 1 ? "file" : "files"} added to the batch queue.</p>}
        {error && <div className="tool-queue-error"><ErrorState>{error}</ErrorState></div>}
        <p className="local-note"><LockKeyhole size={14} /> Processed on this device</p>
      </section>
    </div>
    {batchId ? <BatchResults key={batchId} batches={batches} batchId={batchId} jobs={batches.get(batchId)!} onChoose={setSelectedBatch} />
      : <section className="panel"><EmptyState icon={Layers3} title="No batches in this tab">Queue files to see progress and downloads here.</EmptyState></section>}
  </div>;
}

