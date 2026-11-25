"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Clipboard, ExternalLink, Link2, Play, ShieldCheck, X } from "lucide-react";
import { toolById, tools, type ToolId } from "@/lib/catalog";
import type { PublicMediaFile } from "@/lib/download-source";
import { analyzeLink, downloaderMessage, getOriginalDownloadAvailability, type LinkAnalysis, type MediaAnalysis } from "@/lib/downloader";
import { formatSize } from "@/lib/files";
import type { JobOptions } from "@/lib/job";
import { downloadResolutions, videoFormats } from "@/lib/media-options";
import type { SourceDetection } from "@/lib/platforms";
import { sourceRegistry } from "@/lib/source-registry";
import { maxFileSize } from "@/lib/validation";
import { FilePreview, usePreviewURL } from "./files";
import { DownloadAction, FileDownload } from "./download-action";
import { DownloadQueue, downloadActionState } from "./download-queue";
import { formatDuration, ProcessingQueue } from "./processing";
import { CompressionSettings, PageHeading } from "./tool-page";
import { EmptyState, ErrorState, FormatSelector, ProgressIndicator } from "./ui";
import { VimeoDownload } from "./vimeo-download";
import { useWorkspace } from "./workspace";

type Convert = (tool: ToolId, settings: JobOptions) => void;

function URLInput({ value, busy, detection, onInput, onAnalyze, error }: {
  value: string; busy: boolean; detection?: SourceDetection; onInput: (value: string, analyze?: boolean) => void;
  onAnalyze: (event: FormEvent<HTMLFormElement>) => void; error?: string;
}) {
  const field = useRef<HTMLInputElement>(null);
  const revision = useRef(0);
  const [pasteError, setPasteError] = useState("");
  const platform = detection?.kind === "platform" && detection.target ? detection.platform : undefined;
  const target = detection?.kind === "platform" ? detection.target : undefined;
  const shortcut = platform?.downloadShortcut;

  function change(next: string, analyze = false) {
    revision.current++;
    setPasteError("");
    onInput(next, analyze);
  }

  async function paste() {
    const current = ++revision.current;
    try {
      const text = await navigator.clipboard.readText();
      if (revision.current !== current) return;
      if (!text.trim()) { setPasteError("The clipboard is empty. Copy a media link or enter it below."); return; }
      change(text.trim(), true);
    } catch {
      if (revision.current === current) setPasteError("Clipboard access is unavailable. Paste the link into the URL field.");
    } finally {
      field.current?.focus();
    }
  }

  return <section className="panel downloader-source">
    <div className="panel-heading"><div className="heading-with-icon"><Link2 size={19} /><h2>Media source</h2></div></div>
    <form onSubmit={onAnalyze} noValidate>
      <label className="field-label">Media URL
        <input ref={field} type="url" autoComplete="off" spellCheck={false} maxLength={8192}
          value={value} aria-invalid={Boolean(error)} placeholder="Paste a video or direct media link"
          onChange={(event) => change(event.target.value)}
          onPaste={(event) => {
            const text = event.clipboardData.getData("text").trim();
            try { sourceRegistry.detect(text); } catch { if (!/^https?:\/\//i.test(text)) return; }
            event.preventDefault();
            change(text, true);
          }} />
      </label>
      {detection && <div className="source-detection" role="status">
        <span className="source-indicator">{detection.platform?.name ?? (detection.kind === "direct" ? "Possible media file" : "Other website")}</span>
        {detection.kind === "direct" && detection.platform && <span>Possible media file</span>}
      </div>}
      <div className="downloader-actions">
        <button className="button primary" disabled={busy || !value.trim()}>Analyze URL</button>
        <button className="button secondary" type="button" disabled={busy} onClick={() => void paste()}><Clipboard size={16} /> Paste URL</button>
        <button className="button secondary" type="button" disabled={!value}
          onClick={() => { change(""); field.current?.focus(); }}><X size={16} /> Clear</button>
      </div>
      {platform && target && <div className="downloader-actions">
        <a className={"button " + (shortcut ? "primary" : "secondary")}
          href={shortcut?.url ?? target.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={16} /> {shortcut?.label ?? platform.viewLabel ?? "Open on " + platform.name}
        </a>
        {shortcut && <p className="helper-text">{shortcut.hint}</p>}
      </div>}
    </form>
    {pasteError && <ErrorState>{pasteError}</ErrorState>}
    {error && <ErrorState>{error}</ErrorState>}
    <div className="downloader-sources">
      <h3>Supported sources</h3>
      <p>Paste a video link to check for a preview, official platform options, or a verified media download.</p>
      <Link className="text-button" href="/supported-sources">View supported sources</Link>
    </div>
    <p className="local-note"><ShieldCheck size={15} /> Virexo keeps links for this tab. Analysis can contact the source to check a file or load a public preview.</p>
  </section>;
}

function MediaDetails({ analysis, platform, size, sourceInfo }: {
  analysis: MediaAnalysis; platform?: string; size?: number; sourceInfo?: PublicMediaFile;
}) {
  const { media, details } = analysis;
  const width = details?.width ?? sourceInfo?.width;
  const height = details?.height ?? sourceInfo?.height;
  const duration = details?.duration ?? sourceInfo?.duration;
  const fields = [
    ["Title", sourceInfo?.title],
    ["Creator", sourceInfo?.creator],
    ["Filename", media.filenameKnown ? media.filename : undefined],
    ["Source", platform ?? "Direct media"],
    ["Format", media.format],
    ["File size", size !== undefined ? formatSize(size) : undefined],
    ["Duration", duration ? formatDuration(duration) : undefined],
    ["Resolution", width && height ? width + " × " + height + " px" : undefined],
  ];
  return <dl className="file-information download-details">
    {fields.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    {sourceInfo?.license && <div><dt>License</dt><dd>{sourceInfo.license.url
      ? <a href={sourceInfo.license.url} target="_blank" rel="noopener noreferrer">{sourceInfo.license.label}</a>
      : sourceInfo.license.label}</dd></div>}
  </dl>;
}

function MediaPreview({ preview, thumbnail }: { preview: MediaAnalysis["preview"]; thumbnail?: Blob }) {
  const poster = usePreviewURL(thumbnail);
  if (preview) return <div className="download-preview-media"><FilePreview key={preview.id} entry={preview} poster={poster} /></div>;
  if (poster) return <div className="download-preview-media"><img className="platform-thumbnail" src={poster} alt="" /></div>;
  return null;
}

function PlatformResult({ result }: { result: Extract<LinkAnalysis, { kind: "platform" }> }) {
  const { detection: { platform, target }, preview, fileUnavailable } = result;
  const thumbnail = usePreviewURL(preview?.thumbnail);
  const capabilities = sourceRegistry.capabilities(result.detection);
  const vimeoId = capabilities.download === "account" ? target?.vimeoVideoId : undefined;
  const status = vimeoId ? undefined : target || fileUnavailable ? "In-app download unavailable" : "Link type unsupported";

  return <div className="platform-result">
    <div className="platform-result-heading">
      <div><h3>{platform.name}</h3>{target && <p className="helper-text">{target.label}</p>}</div>
      {status && <span className="source-indicator platform-download-status">{status}</span>}
    </div>
    {!vimeoId && (fileUnavailable || target) && <DownloadAction state={{ status: "unsupported",
      message: fileUnavailable ?? platform.unavailableMessage ?? "Use an authorized direct file link to download in Virexo." }} />}
    {thumbnail && <img className="platform-thumbnail" src={thumbnail} alt="" />}
    {preview ? <dl className="file-information platform-metadata">
      <div><dt>Title</dt><dd>{preview.title}</dd></div>
      {preview.creator && <div><dt>Creator</dt><dd>{preview.creator}</dd></div>}
      {preview.duration && <div><dt>Duration</dt><dd>{formatDuration(preview.duration)}</dd></div>}
    </dl> : target && platform.preview && <p className="helper-text">A public preview is unavailable for this link.</p>}
    {vimeoId && <VimeoDownload key={target?.url} videoId={vimeoId}
      showTitle={!preview?.title} showDuration={!preview?.duration} />}
    <p className="platform-instructions">{target ? platform.instructions : platform.linkHint}</p>
    {(target || platform.help) && <div className="downloader-actions">
      {target && <a className={"button " + (platform.downloadShortcut?.url ? "secondary" : "primary")} href={target.url} target="_blank" rel="noopener noreferrer">
        <ExternalLink size={16} /> {platform.viewLabel ?? "Open on " + platform.name}
      </a>}
      {platform.help && <a className="button secondary" href={platform.help.url} target="_blank" rel="noopener noreferrer">
        {platform.help.label}
      </a>}
    </div>}
  </div>;
}

function CompressionOptions({ analysis, disabled, onConvert }: { analysis: MediaAnalysis; disabled: boolean; onConvert: Convert }) {
  const { media, details, tracks } = analysis;
  const [format, setFormat] = useState("mp4");
  const [quality, setQuality] = useState(27);
  const [preset, setPreset] = useState<"balanced" | "smaller" | "higher">("balanced");
  const [resolution, setResolution] = useState("original");
  if (media.size !== undefined && media.size > maxFileSize) {
    return <p className="helper-text download-limit">Local processing supports files up to 250 MB.</p>;
  }
  if (tracks?.encrypted) return <p className="helper-text download-limit">Protected media can’t be converted or compressed.</p>;
  if (!tracks?.hasVideo) return null;

  return <details className="download-convert">
    <summary>Compress video</summary>
    <div className="field-stack">
      <FormatSelector value={format} options={videoFormats} disabled={disabled} onChange={setFormat} />
      <CompressionSettings value={preset} disabled={disabled} onChange={(option) => { setPreset(option.id); setQuality(option.quality); }} />
      <FormatSelector label="Output resolution cap" value={resolution} disabled={disabled}
        options={downloadResolutions(details?.height)} onChange={setResolution} />
      <button className="button secondary" disabled={disabled}
        onClick={() => onConvert("video-compress", { format, quality, resolution })}>Queue compression</button>
    </div>
  </details>;
}

function SendToTool({ destinations, disabled, onSend }: { destinations: ToolId[]; disabled: boolean; onSend: (tool: ToolId) => void }) {
  if (!destinations.length) return null;
  return <details className="download-convert">
    <summary>Send to a Virexo tool</summary>
    <div className="field-stack download-tool-actions">
      {destinations.map((id) => <button key={id} type="button" className="button secondary" disabled={disabled}
        onClick={() => onSend(id)}>{toolById[id].name}</button>)}
    </div>
  </details>;
}

export function Downloader() {
  const { downloads, jobs, ready, queueDownload, saveDownload, cancelDownload, retryDownload } = useWorkspace();
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<LinkAnalysis>();
  const [analyzing, setAnalyzing] = useState(false);
  const [sourceError, setSourceError] = useState("");
  const [queueError, setQueueError] = useState("");
  const [notice, setNotice] = useState("");
  const [originalId, setOriginalId] = useState<string>();
  const [format, setFormat] = useState("original");
  const [resolution, setResolution] = useState("original");
  const [outputIds, setOutputIds] = useState<Record<string, string>>({});
  const active = useRef<AbortController | null>(null);

  const analysis = result?.kind === "media" ? result.analysis : undefined;
  const sourceInfo = result?.kind === "media" && "sourceInfo" in result ? result.sourceInfo : undefined;
  let detection: SourceDetection | undefined;
  if (url.trim()) {
    try { detection = sourceRegistry.detect(url); } catch { /* Report URL errors when submitted. */ }
  }

  useEffect(() => () => {
    const controller = active.current;
    active.current = null;
    controller?.abort();
  }, []);

  function resetResult() {
    setResult(undefined);
    setSourceError("");
    setQueueError("");
    setNotice("");
    setOriginalId(undefined);
    setFormat("original");
    setResolution("original");
    setOutputIds({});
  }

  function analyze(value: string) {
    if (active.current || !value.trim()) return;
    resetResult();
    const controller = new AbortController();
    active.current = controller;
    setAnalyzing(true);
    void (async () => {
      try {
        const evaluated = await analyzeLink(sourceRegistry.detect(value), controller.signal);
        if (active.current === controller && !controller.signal.aborted) setResult(evaluated);
      } catch (error) {
        if (active.current === controller && !controller.signal.aborted) setSourceError(downloaderMessage(error));
      } finally {
        if (active.current === controller) {
          active.current = null;
          setAnalyzing(false);
        }
      }
    })();
  }

  function cancelAnalysis() {
    const controller = active.current;
    active.current = null;
    controller?.abort();
    setAnalyzing(false);
  }

  function changeUrl(value: string, analyzeOnPaste = false) {
    cancelAnalysis();
    setUrl(value);
    resetResult();
    if (analyzeOnPaste) analyze(value);
  }

  const sourceName = result?.kind === "media"
    ? result.detection.platform?.name ?? result.analysis.media.source.hostname : "";
  const originalJob = downloads.find(({ id }) => id === originalId);
  const availability = analysis && getOriginalDownloadAvailability(analysis);
  const originalState = availability?.status === "unsupported" ? availability
    : originalJob?.status === "failed" && !originalJob.canRetry
      ? { status: "unsupported", message: originalJob.error ?? "This download is unavailable." } as const
      : downloadActionState(originalJob);
  const originalSize = originalJob?.size ?? analysis?.media.size;
  const capabilities = analysis && sourceRegistry.media(analysis, originalState.status !== "unsupported");
  const formats = capabilities?.formats ?? [];
  const output = formats.find(({ id }) => id === format) ?? formats[0];
  const videoOutput = output?.tool === "video-convert";
  const outputKey = output?.tool ? output.id + "/" + (videoOutput ? resolution : "original") : "";
  const transfer = downloads.find(({ id }) => id === outputIds[outputKey]);
  const job = jobs.find(({ id }) => id === transfer?.processingId);
  const file = job?.result && "blob" in job.result ? job.result : undefined;
  const outputState = transfer?.status === "completed" && !file ? { status: "available" } as const : downloadActionState(transfer);
  const activeOriginal = originalJob?.canCancel ? () => cancelDownload(originalJob.id) : undefined;
  const activeOutput = transfer?.canCancel ? () => cancelDownload(transfer.id) : undefined;
  const processingJobs = downloads.flatMap(({ processingId }) => processingId && jobs.some(({ id }) => id === processingId) ? [processingId] : []);

  function download() {
    if (!analysis || !ready || availability?.status === "unsupported") return;
    setQueueError("");
    if (originalJob?.status === "ready") saveDownload(originalJob.id);
    else if (originalJob?.canRetry) retryDownload(originalJob.id);
    else {
      const queued = queueDownload(analysis, sourceName, { kind: "original" });
      if (queued.error) setQueueError(queued.error);
      if (queued.id) setOriginalId(queued.id);
    }
  }

  function convert(tool: ToolId, options: JobOptions, key?: string) {
    if (!analysis || !ready) return;
    setQueueError("");
    const queued = queueDownload(analysis, sourceName, { kind: "process", tool, options });
    if (queued.error) setQueueError(queued.error);
    const id = queued.id;
    if (key !== undefined && id) setOutputIds((current) => ({ ...current, [key]: id }));
  }

  function prepareOutput() {
    if (!output?.tool) return;
    if (transfer?.canRetry) retryDownload(transfer.id);
    else convert(output.tool, { format: output.id, ...(videoOutput ? { resolution, quality: 23 } : {}) }, outputKey);
  }

  function sendToTool(tool: ToolId) {
    if (!analysis || !ready) return;
    setQueueError("");
    setNotice("");
    const queued = queueDownload(analysis, sourceName, { kind: "stage", tool });
    if (queued.error) setQueueError(queued.error);
    else setNotice("Added to the download queue. Open the tool from the queue when the file is ready.");
  }

  return <div className="inner-page">
    <PageHeading title="Video Downloader" description="Analyze video links and download or convert authorized media."
      tool={tools.find((tool) => tool.href === "/video-downloader")} />
    <div className="tool-work-grid downloader-grid">
      <URLInput value={url} busy={analyzing} detection={detection} onInput={changeUrl}
        onAnalyze={(event) => { event.preventDefault(); analyze(url); }} error={sourceError || undefined} />
      <section className="panel downloader-preview" aria-label="Media result">
        <div className="panel-heading"><div className="heading-with-icon"><Play size={18} /><h2>Preview & download</h2></div></div>
        {(analyzing || notice || queueError) && <div className="download-status">
          {analyzing && <>
            <ProgressIndicator label="Analyzing the media link…" />
            <button type="button" className="text-button" onClick={() => { cancelAnalysis(); setNotice("Analysis canceled."); }}>Cancel analysis</button>
          </>}
          {notice && <p role="status" className="helper-text">{notice}</p>}
          {queueError && <ErrorState>{queueError}</ErrorState>}
        </div>}
        {result?.kind === "platform" && <PlatformResult result={result} />}
        {result?.kind === "website" && <EmptyState icon={Link2} title="Other website">
          {result.hostname} returned a page or an unsupported file. Use an authorized direct link to the media file.
        </EmptyState>}
        {!result && <EmptyState icon={Play} title={analyzing ? "Checking the media source" : "No media analyzed"}>
          {analyzing ? undefined : "Enter a video or media link to see the available options."}
        </EmptyState>}
        {result?.kind === "media" && analysis && <>
          <MediaPreview preview={analysis.preview} thumbnail={sourceInfo?.thumbnail} />
          <MediaDetails analysis={analysis} platform={result.detection.platform?.name} size={originalSize} sourceInfo={sourceInfo} />
          <div className="download-original">
            <div className="download-options-title">
              <h3>Download options</h3>
              <span className="source-indicator">{availability?.status === "unsupported" ? "Verified media" : "Download available"}</span>
            </div>
            {formats.length > 1 && output && <div className="download-selectors">
              <FormatSelector label="Download format" value={output.id} options={formats.map(({ id, label }) => [id, label])}
                onChange={setFormat} disabled={!ready} />
              {videoOutput && <FormatSelector label="Video quality" value={resolution} options={capabilities?.resolutions ?? []}
                onChange={setResolution} disabled={!ready} />}
            </div>}
            {output?.id === "original" && <p className="helper-text">Original file · {analysis.media.filename}
              {originalSize !== undefined && " · " + formatSize(originalSize)}</p>}
            {output?.tool && !file && !transfer && <p className="helper-text">Virexo prepares this format on your device before download.</p>}
            {file && <p className="helper-text">{file.name} · {formatSize(file.blob.size)}</p>}
            {originalState.status === "unsupported" && <DownloadAction state={originalState} />}
            <div className="download-choices">
              {output?.id === "original" && <DownloadAction state={originalState}
                label={analysis.media.format === "MP4" ? "Download MP4" : "Download original"}
                filename={originalState.status === "ready" ? analysis.media.filename : undefined}
                onDownload={download} disabled={!ready} onCancel={activeOriginal} />}
              {output?.tool && (file
                ? <FileDownload key={job?.id} {...file} label={"Download " + output.format} showStatus />
                : <DownloadAction state={outputState} label={"Prepare " + output.format} disabled={!ready}
                  onDownload={prepareOutput} onCancel={activeOutput} cancelLabel="Cancel processing" />)}
              <a className="button secondary" href={result.detection.kind === "platform" ? result.detection.target?.url : analysis.media.source.url}
                target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> Open original source</a>
            </div>
          </div>
          <CompressionOptions key={analysis.media.source.url} analysis={analysis} disabled={!ready} onConvert={convert} />
          <SendToTool destinations={capabilities?.tools ?? []} disabled={!ready} onSend={sendToTool} />
        </>}
      </section>
    </div>
    <DownloadQueue />
    {!!processingJobs.length && <ProcessingQueue ids={processingJobs} />}
  </div>;
}
