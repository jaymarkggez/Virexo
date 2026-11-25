"use client";

import Link from "next/link";
import { redirect, useSearchParams } from "next/navigation";
import { ChevronRight, Clock3, LockKeyhole, Settings2, Sparkles } from "lucide-react";
import { useState } from "react";
import { allowedKinds, audioTools, toolById, tools, type Tool, type ToolId } from "@/lib/catalog";
import type { JobOptions, Preset } from "@/lib/job";
import { FileQueue, FileUploader } from "./files";
import { ProcessingQueue } from "./processing";
import { ToolBadge } from "./tool-catalog";
import { ErrorState, FormatSelector, QualitySelector } from "./ui";
import { useWorkspace } from "./workspace";
import { audioBitrates, type AudioBitrate } from "@/lib/audio";
import { audioFormats, resolutions, videoFormats } from "@/lib/media-options";
import { imageFormats } from "@/lib/image-options";
import { ImageToolsHub } from "./image-tools-hub";

const presets = [
  { id: "balanced", label: "Balanced", hint: "Good quality and manageable size", quality: 27 },
  { id: "smaller", label: "Smaller File", hint: "Prioritize size savings", quality: 34 },
  { id: "higher", label: "Higher Quality", hint: "Keep more detail", quality: 21 },
] as const;

const titles = {
  "video-converter": { heading: "Video Converter", description: "Convert compatible MP4, WebM, and MOV videos using your browser.", tabs: ["Video Converter", "Video to GIF"], queries: ["", "gif"] },
  "video-compressor": { heading: "Video Compressor", description: "Adjust video quality and resolution for easier sharing.", tabs: ["Video Compressor"], queries: [""] },
  "image-tools": { heading: "Image Tools", description: "Convert or compress PNG, JPEG, JPG, and WebP images.", tabs: ["Image Converter", "Image Compressor", "Image Resizer"], queries: ["convert", "compress", "resize"] },
  "audio-tools": { heading: "Audio Tools", description: "Save a video’s audio track in the format you need.", tabs: ["Audio Extractor"], queries: [""] },
  "file-utilities": { heading: "File Utilities", description: "Inspect media files and see their available metadata.", tabs: ["Media Inspector"], queries: [""] },
};
export type ToolSection = keyof typeof titles;

export function PageHeading({ title, description, tool }: { title: string; description: string; tool?: Tool }) {
  return <div className="page-heading">
    {tool && <ToolBadge icon={tool.icon} color={tool.color} />}
    <div><h1>{title}</h1><p>{description}</p></div>
  </div>;
}

export function ComingSoon({ tool }: { tool: Tool }) {
  return <section className="panel coming-panel">
    <ToolBadge icon={tool.icon} color={tool.color} />
    <span className="soon-label"><Clock3 size={13} /> Coming soon</span>
    <h2>{tool.name}</h2>
    <p>{tool.description}</p>
    <Link className="button secondary" href="/">Browse available tools <ChevronRight size={16} /></Link>
  </section>;
}

export function CompressionSettings({ value, onChange, disabled }: { value: Preset; onChange: (preset: typeof presets[number]) => void; disabled?: boolean }) {
  return <fieldset className="preset-options" disabled={disabled}>
    <legend>Compression preset</legend>
    {presets.map((preset) => <label key={preset.id} className={value === preset.id ? "selected-preset" : ""}>
      <input type="radio" name="video-preset" checked={value === preset.id} value={preset.id} onChange={() => onChange(preset)} />
      <span><strong>{preset.label}</strong><small>{preset.hint}</small></span>
    </label>)}
  </fieldset>;
}

const actions: Partial<Record<ToolId, string>> = {
  "image-convert": "Convert images", "image-compress": "Compress images",
  "video-convert": "Convert videos", "video-compress": "Compress videos", "video-gif": "Convert to GIF",
  "audio-extract": "Extract audio", "audio-convert": "Convert audio", inspect: "Inspect files",
};

export function AudioToolTabs({ active }: { active: ToolId }) {
  return <nav className="tool-tabs" aria-label="Audio tools">
    {audioTools.map((tool) => <Link key={tool.href} href={tool.href}
      aria-current={tool.id === active ? "page" : undefined}>{tool.name}</Link>)}
  </nav>;
}

export function AudioOutputSettings({ format, bitrate, onFormat, onBitrate }: {
  format: string; bitrate?: AudioBitrate; onFormat: (value: string) => void; onBitrate: (value?: AudioBitrate) => void;
}) {
  const bitrates = [["default", "Default"], ...audioBitrates.map((value) => [value, value + " kbps"] as const)] as const;
  return <>
    <FormatSelector value={format} options={audioFormats} onChange={onFormat} />
    {format === "wav" ? <p className="helper-text">WAV exports uncompressed 16-bit PCM audio.</p>
      : <FormatSelector label="Bitrate" value={bitrate ?? "default"} options={bitrates}
        onChange={(value) => onBitrate(audioBitrates.find((rate) => rate === value))} />}
  </>;
}

export function defaultMediaOptions(id: ToolId): JobOptions {
  const image = id === "image-convert" || id === "image-compress";
  const audio = id === "audio-extract" || id === "audio-convert";
  return {
    format: image ? "webp" : audio ? "mp3" : "mp4",
    quality: image ? 82 : id === "video-compress" ? 27 : 23,
    preset: "balanced",
    resolution: "original",
  };
}

export function MediaOutputSettings({ id, options, onChange }: { id: ToolId; options: JobOptions; onChange: (value: JobOptions) => void }) {
  const image = id === "image-convert" || id === "image-compress";
  const videoCompress = id === "video-compress";
  const video = id === "video-convert" || videoCompress;
  const audio = id === "audio-extract" || id === "audio-convert";
  const format = options.format ?? "";
  const png = format === "png";
  return <>
    {audio ? <AudioOutputSettings format={format} bitrate={options.audioBitrate}
      onFormat={(value) => onChange({ ...options, format: value, audioBitrate: value === "wav" ? undefined : options.audioBitrate })}
      onBitrate={(audioBitrate) => onChange({ ...options, audioBitrate })} />
      : <FormatSelector value={format} options={image ? imageFormats : videoFormats}
        onChange={(value) => onChange({ ...options, format: value })} />}
    {videoCompress && <>
      <CompressionSettings value={options.preset ?? "balanced"} onChange={(preset) => onChange({ ...options, preset: preset.id, quality: preset.quality })} />
      <FormatSelector label="Resolution" value={options.resolution ?? "original"} options={resolutions}
        onChange={(resolution) => onChange({ ...options, resolution })} />
    </>}
    {image && !png && <QualitySelector value={options.quality ?? 82} min={1} max={100}
      onChange={(quality) => onChange({ ...options, quality })} hint="Higher values preserve more detail." />}
    {png && <p className="helper-text">PNG uses lossless compression. Switch to WebP or JPEG to adjust quality.</p>}
    {format === "jpeg" && <p className="helper-text">Transparent areas become white in JPEG.</p>}
    {video && <QualitySelector label="Constant rate factor (CRF)" value={options.quality ?? 27} min={16} max={42}
      onChange={(quality) => onChange({ ...options, quality })} hint="Lower values preserve more detail and usually produce larger files." />}
    {id === "audio-extract" && <p className="helper-text">The first audio track is saved as a separate file.</p>}
  </>;
}

export function ToolWorkspace({ id }: { id: ToolId }) {
  const { files, ready, clearFiles, enqueue } = useWorkspace();
  const kinds = allowedKinds[id];
  const entries = files.filter((file) => kinds.includes(file.kind));
  const inspect = id === "inspect";
  const [queueError, setQueueError] = useState<string>();
  const [options, setOptions] = useState(() => defaultMediaOptions(id));
  const action = actions[id];
  return <div className="tool-page-body">
    <div className="tool-work-grid">
      <div className="tool-upload-column">
        <FileUploader kinds={kinds} />
        <FileQueue entries={entries} onClear={() => clearFiles(kinds)} />
        {!entries.length && files.length > 0 && <p className="helper-text">The files already selected are for a different tool.</p>}
      </div>
      <section className="panel tool-settings">
        <div className="panel-heading"><div className="heading-with-icon"><Settings2 size={19} /><h2>{inspect ? "Inspection" : "Output settings"}</h2></div></div>
        {inspect ? <p className="helper-text">See the format and size, plus dimensions, duration, and frame rate when available.</p>
          : <div className="field-stack"><MediaOutputSettings id={id} options={options} onChange={setOptions} /></div>}
        <button className="button primary process-button" disabled={!entries.length || !ready}
          onClick={() => setQueueError(enqueue(id, options, entries).error)}><Sparkles size={17} /> {action}{entries.length > 1 ? " (" + entries.length + ")" : ""}</button>
        {queueError && <div className="tool-queue-error"><ErrorState>{queueError}</ErrorState></div>}
        <p className="local-note"><LockKeyhole size={14} /> Processed on this device</p>
      </section>
    </div>
    <ProcessingQueue tool={id} />
  </div>;
}

export function AudioConverter() {
  return <div className="inner-page">
    <PageHeading title="Audio Converter" description="Convert MP3, WAV, AAC, and M4A files on this device." tool={toolById["audio-convert"]} />
    <AudioToolTabs active="audio-convert" />
    <ToolWorkspace id="audio-convert" />
  </div>;
}

export function ToolPage({ section }: { section: ToolSection }) {
  const config = titles[section];
  const query = useSearchParams().get("tool") ?? "";
  if (section === "video-converter" && query === "gif") redirect("/video-to-gif");
  if (section === "audio-tools" && query === "convert") redirect("/audio-converter");
  if (section === "image-tools" && query === "resize") redirect("/image-resizer");
  if (section === "image-tools" && !["convert", "compress"].includes(query)) return <ImageToolsHub />;
  const activeIndex = Math.max(config.queries.indexOf(query), 0);
  const active = tools.find((item) => item.name === config.tabs[activeIndex])!;
  return <div className="inner-page">
    <PageHeading title={config.heading} description={config.description} tool={active} />
    {section === "audio-tools" && <AudioToolTabs active="audio-extract" />}
    {config.tabs.length > 1 && <nav className="tool-tabs" aria-label={config.heading}>
      {config.tabs.map((name, index) => <Link key={name} href={name === "Video to GIF" ? "/video-to-gif" : name === "Image Resizer" ? "/image-resizer" : "/" + section + (config.queries[index] ? "?tool=" + config.queries[index] : "")}
        aria-current={index === activeIndex ? "page" : undefined}>{name}</Link>)}
    </nav>}
    {section === "image-tools" && <Link className="text-button" href="/image-tools">All image tools</Link>}
    {active.id ? <ToolWorkspace key={active.id} id={active.id} /> : <ComingSoon tool={active} />}
  </div>;
}
