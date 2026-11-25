"use client";

import { AudioLines, LockKeyhole, Play, Settings2, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { validateAudioEdit, type AudioBitrate, type AudioEdit } from "@/lib/audio";
import { allowedKinds, toolById } from "@/lib/catalog";
import type { FileEntry } from "@/lib/files";
import { inspectMedia } from "@/lib/processor";
import { FilePreview, FileUploader } from "./files";
import { FileInformation, formatDuration, ProcessingQueue } from "./processing";
import { AudioOutputSettings, AudioToolTabs, PageHeading } from "./tool-page";
import { ErrorState, FormatSelector, QualitySelector } from "./ui";
import { useWorkspace } from "./workspace";

type Inspection = Awaited<ReturnType<typeof inspectMedia>>;

function timeValue(value: string | undefined) {
  return value?.trim() ? Number(value) : NaN;
}

function SecondsField({ label, value, max, disabled, onChange }: {
  label: string; value: string; max?: number; disabled: boolean; onChange: (value: string) => void;
}) {
  return <label className="field-label">{label}
    <input type="number" min="0" step="any" max={max} value={value} disabled={disabled}
      onChange={(event) => onChange(event.target.value)} />
  </label>;
}

function EditorWorkspace({ entry, entries, onSelect, onRemove }: {
  entry?: FileEntry; entries: FileEntry[]; onSelect: (id: string) => void; onRemove: () => void;
}) {
  const { enqueue, jobs, ready } = useWorkspace();
  const [inspection, setInspection] = useState<Inspection>();
  const [probeError, setProbeError] = useState<string>();
  const [queueError, setQueueError] = useState<string>();
  const [start, setStart] = useState("0");
  const [end, setEnd] = useState<string>();
  const [volume, setVolume] = useState(100);
  const [fadeIn, setFadeIn] = useState("0");
  const [fadeOut, setFadeOut] = useState("0");
  const [format, setFormat] = useState("wav");
  const [bitrate, setBitrate] = useState<AudioBitrate>();
  const [previewReady, setPreviewReady] = useState(false);
  const [previewError, setPreviewError] = useState<string>();
  const audio = useRef<HTMLAudioElement>(null);
  const playbackEnd = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!entry) return;
    const controller = new AbortController();
    void inspectMedia(entry, controller.signal).then((result) => {
      if (!controller.signal.aborted) setInspection(result);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setProbeError(error instanceof Error ? error.message : "Couldn’t read this audio file.");
    });
    return () => controller.abort();
  }, [entry]);

  const { tracks, details } = inspection ?? {};
  const duration = tracks?.audioDuration ?? (tracks?.hasVideo ? undefined : tracks?.containerDuration);
  const defaultEnd = duration === undefined ? "" : String(duration);
  const edit: AudioEdit = {
    start: timeValue(start), end: timeValue(end ?? defaultEnd), volume,
    fadeIn: timeValue(fadeIn), fadeOut: timeValue(fadeOut),
  };
  const selection = edit.end - edit.start;
  const inspecting = Boolean(entry && !inspection && !probeError);
  const unavailable = inspection && (!tracks?.hasAudio ? "This file doesn’t contain a readable audio track."
    : tracks.encrypted ? "Protected audio can’t be edited." : undefined);
  const validation = inspection && !unavailable ? validateAudioEdit(edit, duration) : undefined;
  const canEdit = Boolean(inspection && !unavailable && duration !== undefined);
  const validRange = duration !== undefined && edit.start >= 0 && edit.end <= duration && selection > 0;
  const pending = jobs.some((job) => job.tool === "audio-edit" && job.entry?.id === entry?.id
    && (job.status === "queued" || job.status === "processing"));
  const error = probeError ?? unavailable ?? validation ?? queueError;

  function stopSelection() {
    if (playbackEnd.current === undefined) return;
    playbackEnd.current = undefined;
    audio.current?.pause();
  }

  function changeRange(set: (value: string) => void, value: string) {
    stopSelection();
    setQueueError(undefined);
    set(value);
  }

  async function playSelection() {
    const player = audio.current;
    if (!player || !canEdit || !validRange || !previewReady) return;
    setPreviewError(undefined);
    try {
      playbackEnd.current = edit.end;
      player.currentTime = edit.start;
      await player.play();
    } catch {
      playbackEnd.current = undefined;
      setPreviewError("The source selection couldn’t be played in this browser.");
    }
  }

  function exportAudio() {
    if (!entry || !canEdit || validation) return;
    audio.current?.pause();
    playbackEnd.current = undefined;
    setQueueError(enqueue("audio-edit", { format, audioBitrate: bitrate, audioEdit: edit }, [entry]).error);
  }

  return <div className="tool-work-grid">
    <div className="tool-upload-column">
      <FileUploader kinds={allowedKinds["audio-edit"]} onSelect={(file) => onSelect(file.id)} />
      {entries.length > (entry ? 1 : 0) && <section className="panel audio-source-picker">
        <FormatSelector label="Selected audio" value={entry?.id ?? ""}
          options={[["", "Choose a file"], ...entries.map((file) => [file.id, file.file.name] as const)]} onChange={onSelect} />
      </section>}
      {entry && <section className="panel audio-source">
        <div className="panel-heading">
          <div className="heading-with-icon"><AudioLines size={19} /><h2>Source audio</h2></div>
          <button className="button secondary" type="button" onClick={onRemove}><X size={15} /> Remove audio</button>
        </div>
        <FilePreview entry={entry} audioProps={{
          ref: audio,
          onLoadedMetadata: () => setPreviewReady(true),
          onError: () => setPreviewReady(false),
          onTimeUpdate: ({ currentTarget }) => {
            if (playbackEnd.current !== undefined && currentTarget.currentTime >= playbackEnd.current) stopSelection();
          },
          onEnded: () => { playbackEnd.current = undefined; },
        }} />
        <div className="audio-source-info">
          {inspecting && <p className="helper-text" role="status">Reading audio information…</p>}
          {details ? <FileInformation details={details} /> : <p className="audio-source-name">{entry.file.name}</p>}
          <button className="button secondary" type="button" disabled={!canEdit || !validRange || !previewReady}
            onClick={() => void playSelection()}><Play size={15} /> Play source selection</button>
          {previewError && <ErrorState>{previewError}</ErrorState>}
        </div>
      </section>}
    </div>
    <section className="panel tool-settings">
      <div className="panel-heading"><div className="heading-with-icon"><Settings2 size={19} /><h2>Edit settings</h2></div></div>
      <div className="field-stack">
        <div className="audio-fields">
          <SecondsField label="Start time (seconds)" value={start} max={duration} disabled={!canEdit}
            onChange={(value) => changeRange(setStart, value)} />
          <SecondsField label="End time (seconds)" value={end ?? defaultEnd} max={duration} disabled={!canEdit}
            onChange={(value) => changeRange(setEnd, value)} />
        </div>
        {canEdit && validRange &&
          <p className="helper-text">Selected duration {formatDuration(selection)}</p>}
        <QualitySelector label="Volume (%)" min={0} max={200} value={volume} onChange={setVolume}
          hint={volume > 100 ? "Boosting the volume can cause distortion." : undefined} />
        <div className="audio-fields">
          <SecondsField label="Fade in (seconds)" value={fadeIn} disabled={!canEdit} onChange={setFadeIn} />
          <SecondsField label="Fade out (seconds)" value={fadeOut} disabled={!canEdit} onChange={setFadeOut} />
        </div>
        <AudioOutputSettings format={format} bitrate={bitrate} onFormat={(value) => {
          setFormat(value);
          if (value === "wav") setBitrate(undefined);
        }} onBitrate={setBitrate} />
      </div>
      <button className="button primary process-button" type="button" disabled={!ready || !canEdit || !!validation || pending}
        onClick={exportAudio}><Sparkles size={17} /> Export audio</button>
      {error && <div className="tool-queue-error"><ErrorState>{error}</ErrorState></div>}
      <p className="local-note"><LockKeyhole size={14} /> Processed on this device</p>
    </section>
  </div>;
}

export function AudioEditor() {
  const { files, removeFile } = useWorkspace();
  const [selected, setSelected] = useState<string>();
  const entries = files.filter((file) => file.kind === "audio");
  const entry = selected === undefined ? entries[0] : entries.find(({ id }) => id === selected);
  return <div className="inner-page">
    <PageHeading title="Audio Editor" description="Trim a recording, adjust its volume, and add fades before exporting." tool={toolById["audio-edit"]} />
    <AudioToolTabs active="audio-edit" />
    <EditorWorkspace key={entry?.id ?? "no-audio"} entry={entry} entries={entries} onSelect={setSelected}
      onRemove={() => { if (entry) removeFile(entry.id); setSelected(""); }} />
    <ProcessingQueue tool="audio-edit" />
  </div>;
}

