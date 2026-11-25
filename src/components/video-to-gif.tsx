"use client";

import Link from "next/link";
import { Film, LockKeyhole, Play, Settings2, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { allowedKinds, toolById } from "@/lib/catalog";
import type { FileEntry } from "@/lib/files";
import { canUseOriginalGifSize, gifDurations, gifFrameRates, gifResolutions, maxGifDuration, minGifDuration, validateGifSettings, type GifSettings } from "@/lib/gif";
import { inspectMedia } from "@/lib/processor";
import { FilePreview, FileUploader } from "./files";
import { FileInformation, formatDuration, ProcessingQueue } from "./processing";
import { PageHeading } from "./tool-page";
import { ErrorState, FormatSelector } from "./ui";
import { useWorkspace } from "./workspace";

const qualityOptions = [["compact", "Compact · 64 colors"], ["balanced", "Balanced · 128 colors"], ["detail", "Detail · 256 colors"]] as const;
type Inspection = Awaited<ReturnType<typeof inspectMedia>>;

function GifSettingsPanel({ entry, inspection, inspecting, probeError, settings, onStart, onDuration, onSettings, onConvert, queueError, disabled, durationLimit, startValue, durationValue }: {
  entry?: FileEntry;
  inspection?: Inspection;
  inspecting: boolean;
  probeError?: string;
  settings: GifSettings;
  onStart: (value: string) => void;
  onDuration: (value: string) => void;
  onSettings: (value: Partial<GifSettings>) => void;
  onConvert: () => void;
  queueError?: string;
  disabled: boolean;
  durationLimit: number;
  startValue: string;
  durationValue: string;
}) {
  const { tracks, details } = inspection ?? {};
  const videoDuration = tracks?.videoDuration ?? tracks?.containerDuration;
  const originalAllowed = canUseOriginalGifSize(details);
  const validation = entry && inspection ? validateGifSettings(settings, videoDuration, details) : undefined;
  const unavailable = inspection && (!tracks?.hasVideo ? "This file doesn’t contain a video track."
    : tracks.encrypted ? "Protected video can’t be converted to GIF." : undefined);
  const error = probeError ?? unavailable ?? validation ?? queueError;
  return <section className="panel tool-settings gif-settings">
    <div className="panel-heading"><div className="heading-with-icon"><Settings2 size={19} /><h2>GIF settings</h2></div></div>
    <div className="field-stack">
      <div className="gif-fields">
        <label className="field-label">Start time (seconds)
          <input type="number" min="0" step="0.01" max={videoDuration} disabled={!entry || inspecting}
            value={startValue} onChange={(event) => onStart(event.target.value)} />
        </label>
        <label className="field-label">Duration (seconds)
          <input type="number" min={minGifDuration} max={Math.max(minGifDuration, durationLimit)} step="0.01" disabled={!entry || inspecting}
            value={durationValue} onChange={(event) => onDuration(event.target.value)} />
        </label>
      </div>
      <div className="gif-duration-presets" role="group" aria-label="Duration presets">
        {gifDurations.map((seconds) => <button key={seconds} type="button" className="button secondary"
          aria-pressed={settings.duration === seconds} disabled={!entry || inspecting || !Number.isFinite(settings.start) || seconds > durationLimit + 0.001}
          onClick={() => onDuration(String(seconds))}>{seconds}s</button>)}
      </div>
      <div className="gif-fields">
        <FormatSelector label="Resolution" value={settings.resolution} options={gifResolutions.filter(([value]) => value !== "original" || originalAllowed)}
          onChange={(resolution) => onSettings({ resolution: resolution as GifSettings["resolution"] })} />
        <FormatSelector label="Frame rate" value={String(settings.frameRate)} options={gifFrameRates.map((fps) => [String(fps), fps + " FPS"])}
          onChange={(frameRate) => onSettings({ frameRate: Number(frameRate) as GifSettings["frameRate"] })} />
      </div>
      <FormatSelector label="GIF quality" value={settings.quality} options={qualityOptions}
        onChange={(quality) => onSettings({ quality: quality as GifSettings["quality"] })} />
      <label className="gif-loop"><input type="checkbox" checked={settings.loop} onChange={(event) => onSettings({ loop: event.target.checked })} /> Loop GIF</label>
      <p className="helper-text">GIFs can be larger than the original video. Shorter clips, smaller dimensions, and lower frame rates can reduce file size.</p>
    </div>
    <button className="button primary process-button" type="button" disabled={disabled || inspecting || !inspection || Boolean(unavailable || validation)}
      onClick={onConvert}><Sparkles size={17} /> Convert to GIF</button>
    {error && <div className="tool-queue-error"><ErrorState>{error}</ErrorState></div>}
    <p className="local-note"><LockKeyhole size={14} /> Processed on this device</p>
  </section>;
}

function GifWorkspace({ entry, onSelect, onRemove, alternatives, onChoose }: {
  entry?: FileEntry; onSelect: (entry: FileEntry) => void; onRemove: () => void; alternatives: FileEntry[]; onChoose: (id: string) => void;
}) {
  const { enqueue, jobs, ready } = useWorkspace();
  const [inspection, setInspection] = useState<Inspection>();
  const [probeError, setProbeError] = useState<string>();
  const [queueError, setQueueError] = useState<string>();
  const [start, setStart] = useState("0");
  const [duration, setDuration] = useState<string>();
  const [preferences, setPreferences] = useState<Pick<GifSettings, "resolution" | "frameRate" | "quality" | "loop">>({
    resolution: "320", frameRate: 15, quality: "balanced", loop: true,
  });
  const [loaded, setLoaded] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const clipEnd = useRef<number | null>(null);

  useEffect(() => {
    if (!entry) return;
    const controller = new AbortController();
    void inspectMedia(entry, controller.signal).then((result) => {
      if (!controller.signal.aborted) setInspection(result);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setProbeError(error instanceof Error ? error.message : "Couldn’t read this video.");
    });
    return () => controller.abort();
  }, [entry]);

  const inspecting = Boolean(entry && !inspection && !probeError);
  const videoDuration = inspection?.tracks?.videoDuration ?? inspection?.tracks?.containerDuration;
  const startTime = start.trim() ? Number(start) : NaN;
  const remaining = videoDuration === undefined ? maxGifDuration : Math.max(0, videoDuration - (startTime || 0));
  const durationLimit = Math.min(maxGifDuration, remaining);
  const automaticDuration = Math.max(minGifDuration, Math.floor(Math.min(2, durationLimit) * 100) / 100);
  const settings: GifSettings = { ...preferences, start: startTime,
    duration: duration === undefined ? automaticDuration : duration.trim() ? Number(duration) : NaN };
  const validClip = Number.isFinite(settings.start) && settings.start >= 0 && Number.isFinite(settings.duration)
    && settings.duration >= minGifDuration && settings.duration <= durationLimit + 0.001;
  const pending = entry && jobs.some((job) => job.entry?.id === entry.id && job.tool === "video-gif"
    && (job.status === "queued" || job.status === "processing"));

  function showClip() {
    const player = video.current;
    if (!player || !validClip) return;
    setPreviewError("");
    player.pause();
    player.currentTime = settings.start;
    clipEnd.current = settings.start + settings.duration;
    void player.play().catch(() => {
      clipEnd.current = null;
      setPreviewError("This browser couldn’t play the selected clip.");
    });
  }

  function convert() {
    if (!entry || !inspection || validateGifSettings(settings, videoDuration, inspection.details)) return;
    setQueueError(enqueue("video-gif", { format: "gif", gif: settings }, [entry]).error);
  }

  return <div className="tool-work-grid gif-work-grid">
    <div className="tool-upload-column">
      <FileUploader kinds={allowedKinds["video-gif"]} onSelect={onSelect} />
      {alternatives.length > (entry ? 1 : 0) && <section className="panel gif-source-picker">
        <FormatSelector label="Video from workspace" value={entry?.id ?? ""} options={[
          ...(!entry ? [["", "Choose a video"] as const] : []),
          ...alternatives.map((file) => [file.id, file.file.name] as const),
        ]} onChange={onChoose} />
      </section>}
      {entry && <section className="panel gif-source" aria-label="Source video">
        <div className="panel-heading">
          <div className="heading-with-icon"><Film size={19} /><h2>Source video</h2></div>
          <button className="button secondary gif-remove" type="button" onClick={onRemove}><X size={15} /> Remove video</button>
        </div>
        <FilePreview entry={entry} videoProps={{ ref: video,
          onLoadedMetadata: () => setLoaded(true), onError: () => setLoaded(false),
          onEnded: () => { clipEnd.current = null; },
          onTimeUpdate: (event) => {
            if (clipEnd.current === null || event.currentTarget.currentTime < clipEnd.current) return;
            event.currentTarget.pause();
            clipEnd.current = null;
          },
        }} />
        <div className="gif-source-info">
          {inspection?.details
            ? <FileInformation details={inspection.details} />
            : <FileInformation details={{ filename: entry.file.name, size: entry.file.size, format: entry.format, kind: "Video" }} />}
          {inspecting && <p className="helper-text" role="status">Reading video information…</p>}
          <div className="gif-clip-actions">
            {loaded && <button className="button secondary" type="button" disabled={!validClip || inspecting} onClick={showClip}><Play size={15} /> Preview clip</button>}
            <Link className="text-button" href={toolById.inspect.href}>Open Media Inspector</Link>
          </div>
          {validClip && <p className="helper-text">Selected clip from {formatDuration(settings.start)} for {formatDuration(settings.duration)}</p>}
          {previewError && <p role="status" className="helper-text">{previewError}</p>}
        </div>
      </section>}
    </div>
    <GifSettingsPanel entry={entry} inspection={inspection} inspecting={inspecting} probeError={probeError}
      settings={settings} startValue={start} durationValue={duration ?? String(automaticDuration)} onStart={setStart} onDuration={setDuration}
      onSettings={(changes) => setPreferences((value) => ({ ...value, ...changes }))}
      onConvert={convert} queueError={queueError} disabled={!ready || Boolean(pending)} durationLimit={durationLimit} />
  </div>;
}

export function VideoToGif() {
  const { files, removeFile } = useWorkspace();
  const [selected, setSelected] = useState<string | null>();
  const videos = files.filter((entry) => entry.kind === "video");
  const entry = selected === undefined ? videos[0] : videos.find(({ id }) => id === selected);
  return <div className="inner-page">
    <PageHeading title="Video to GIF" description="Trim a video clip and turn it into an animated GIF on this device." tool={toolById["video-gif"]} />
    <GifWorkspace key={entry?.id ?? "no-video"} entry={entry} onSelect={(file) => setSelected(file.id)}
      onRemove={() => { if (entry) removeFile(entry.id); setSelected(null); }} alternatives={videos} onChoose={setSelected} />
    <ProcessingQueue tool="video-gif" />
  </div>;
}

