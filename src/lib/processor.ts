import { documentToolIds, type DocumentToolId } from "./catalog";
import type { FFmpeg } from "@ffmpeg/ffmpeg";
import type { FileEntry } from "./files";
import type { JobOptions, JobResult, ToolId } from "./job";
import type { WorkerRequest, WorkerResponse } from "./media.worker";
import type { RangeProbe } from "./download-source";
import type { FileFormat } from "./validation";
import { gifArguments, validateGifSettings } from "./gif";
import { audioBitrates, audioEditArguments, validateAudioEdit } from "./audio";

type Update = (message: string, progress?: number) => void;
type WorkerResult = Extract<WorkerResponse, { result: JobResult }>;

const audioProfiles: Record<string, { codec: string; rate?: string[]; muxer?: string; type: string }> = {
  mp3: { codec: "libmp3lame", rate: ["-q:a", "2"], type: "audio/mpeg" },
  wav: { codec: "pcm_s16le", type: "audio/wav" },
  aac: { codec: "aac", rate: ["-b:a", "192k"], muxer: "adts", type: "audio/aac" },
  m4a: { codec: "aac", rate: ["-b:a", "192k"], muxer: "ipod", type: "audio/mp4" },
};

function runWorker(request: WorkerRequest, signal: AbortSignal) {
  return new Promise<WorkerResult>((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./media.worker.ts", import.meta.url), { type: "module" });
    function cleanup() {
      worker.terminate();
      signal.removeEventListener("abort", abort);
    }
    function abort() {
      cleanup();
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      cleanup();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = () => {
      cleanup();
      reject(new Error("The file worker stopped unexpectedly. Try the job again."));
    };
    worker.onmessageerror = () => {
      cleanup();
      reject(new Error("The browser couldn’t read the file worker’s response."));
    };
    try {
      worker.postMessage(request);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

export async function inspectMedia(input: FileEntry | RangeProbe, signal: AbortSignal) {
  const inspected = await runWorker("file" in input ? { entry: input, tool: "inspect", options: {} } : { remote: input }, signal);
  return { details: "details" in inspected.result ? inspected.result.details : undefined, tracks: inspected.probe };
}

const demuxers: Partial<Record<FileFormat, string>> = {
  MP4: "mov", MOV: "mov", M4A: "mov", WebM: "matroska", MP3: "mp3", WAV: "wav", AAC: "aac",
};

function videoArguments(format: string, options: JobOptions) {
  const quality = options.quality ?? 27;
  const height = ["1080", "720", "480", "360"].includes(options.resolution ?? "") ? options.resolution : undefined;
  const filter = height
    ? "scale=-2:'max(2,trunc(min(ih," + height + ")/2)*2)'"
    : "pad=ceil(iw/2)*2:ceil(ih/2)*2";
  const filters = ["-vf", filter, "-pix_fmt", "yuv420p"];
  if (format === "webm") {
    const crf = Math.round(quality * 63 / 51);
    return [...filters, "-c:v", "libvpx", "-crf", String(crf), "-b:v", "2M",
      "-deadline", "realtime", "-cpu-used", "6", "-threads", "1", "-c:a", "libopus"];
  }
  return [...filters, "-c:v", "libx264", "-preset", "veryfast", "-crf", String(quality),
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart"];
}

export class Processor {
  private engine?: FFmpeg;
  private idleTimer?: ReturnType<typeof setTimeout>;

  dispose() {
    clearTimeout(this.idleTimer);
    this.engine?.terminate();
    this.engine = undefined;
  }

  async run(entry: FileEntry, tool: ToolId, options: JobOptions, update: Update, signal: AbortSignal, additionalEntries: FileEntry[] = []): Promise<JobResult> {
    if (documentToolIds.some((id) => id === tool)) {
      update("Preparing document tools…");
      const { processPdf } = await import("./pdf");
      signal.throwIfAborted();
      return processPdf(tool as DocumentToolId, [entry, ...additionalEntries], options, update, signal);
    }
    if (entry.kind === "pdf") throw new Error("Open this file in PDF & Document Tools.");
    const isImage = entry.kind === "image";
    update(tool === "inspect" || !isImage ? "Reading media information…" : "Processing image…");
    let probe: WorkerResult;
    try {
      probe = await runWorker({ entry, tool, options }, signal);
    } catch (error) {
      if (!isImage || !(error instanceof Error) || !["OFFSCREEN_CANVAS_UNAVAILABLE", "CANVAS_FILTER_UNAVAILABLE"].includes(error.message)) throw error;
      const { imageTask } = await import("./image");
      signal.throwIfAborted();
      try {
        return await imageTask(entry, tool, options, (width, height) => {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          return canvas;
        });
      } catch (failure) {
        if (failure instanceof Error && failure.message === "CANVAS_FILTER_UNAVAILABLE") {
          throw new Error("This browser can’t apply image filters. Try a browser that supports Canvas filters.");
        }
        throw failure;
      }
    }
    signal.throwIfAborted();
    if (isImage || tool === "inspect") return probe.result;

    const convertingGif = tool === "video-gif";
    const extracting = tool === "audio-extract";
    const editingAudio = tool === "audio-edit";
    const audioOnly = editingAudio || extracting || tool === "audio-convert";
    if (probe.probe?.encrypted) throw new Error("Protected media can’t be converted.");
    if (audioOnly && !probe.probe?.hasAudio) throw new Error("This file doesn’t contain an audio track.");
    if (!audioOnly && !probe.probe?.hasVideo) throw new Error("This file doesn’t contain a video track.");
    const format = convertingGif ? "gif" : options.format ?? (audioOnly ? "mp3" : "mp4");
    const audio = Object.hasOwn(audioProfiles, format) ? audioProfiles[format] : undefined;
    if (!convertingGif && (audioOnly ? !audio : !["mp4", "webm"].includes(format))) throw new Error("Unsupported output format.");
    const { audioDuration, videoDuration, containerDuration, hasAudio, hasVideo } = probe.probe ?? {};
    const sourceAudioDuration = audioDuration ?? (hasVideo ? undefined : containerDuration);
    const edit = editingAudio ? options.audioEdit : undefined;
    if (editingAudio) {
      const validation = validateAudioEdit(edit, sourceAudioDuration);
      if (validation) throw new Error(validation);
    }
    const bitrate = audioOnly && format !== "wav" ? options.audioBitrate : undefined;
    if (bitrate !== undefined && !audioBitrates.includes(bitrate)) throw new Error("Unsupported audio bitrate.");
    const audioCodec = audio ? [
      "-c:a", audio.codec, ...(bitrate ? ["-b:a", bitrate + "k"] : audio.rate ?? []),
      ...(audio.muxer ? ["-f", audio.muxer] : []),
    ] : [];
    const gif = convertingGif ? options.gif : undefined;
    if (convertingGif) {
      const validation = validateGifSettings(gif, videoDuration ?? containerDuration,
        "details" in probe.result ? probe.result.details : undefined);
      if (validation) throw new Error(validation);
    }

    clearTimeout(this.idleTimer);
    if (!this.engine) {
      update("Loading the media engine…");
      await this.loadEngine(signal);
    }

    signal.throwIfAborted();
    const engine = this.engine;
    if (!engine) throw new Error("The media engine is unavailable. Try the job again.");
    const input = "input." + entry.format.toLowerCase();
    const output = "output." + format;
    const palette = "gif-palette.png";
    const duration = gif?.duration ?? (edit ? edit.end - edit.start : audioOnly ? sourceAudioDuration
      : hasAudio ? (audioDuration && videoDuration ? Math.max(audioDuration, videoDuration) : containerDuration)
      : videoDuration ?? containerDuration);
    const encodeMessage = gif ? "Encoding GIF…" : editingAudio ? "Editing audio…" : extracting ? "Extracting audio…"
      : audioOnly ? "Converting audio…" : "Encoding video…";
    let measuring = !gif;
    let lastProgress = 0;
    const onProgress = ({ time }: { time: number }) => {
      if (!measuring || !duration || duration <= 0 || !Number.isFinite(time)) return;
      const progress = Math.min(99, Math.floor(time / 10_000 / duration));
      if (progress <= lastProgress) return;
      lastProgress = progress;
      update(encodeMessage, progress);
    };
    const abort = () => this.dispose();
    signal.addEventListener("abort", abort, { once: true });
    engine.on("progress", onProgress);
    try {
      update("Preparing file…");
      const bytes = new Uint8Array(await entry.file.arrayBuffer());
      signal.throwIfAborted();
      await engine.writeFile(input, bytes);
      const demuxer = demuxers[entry.format];
      if (!demuxer) throw new Error("Unsupported input format.");
      const inputArgs = ["-protocol_whitelist", "file", "-f", demuxer, "-i", input];
      const gifPlan = gif && gifArguments(inputArgs, gif, palette);
      if (gifPlan) {
        update("Optimizing the GIF palette…");
        if (await engine.exec(gifPlan.palette, 120_000) !== 0) {
          throw new Error("No GIF palette could be generated. Check the clip range or try a lower resolution.");
        }
        signal.throwIfAborted();
      }
      measuring = true;
      update(encodeMessage);
      const encoding = gifPlan ? gifPlan.encode : [...inputArgs, ...(audioOnly
        ? ["-map", "0:a:0", "-vn", "-abort_on", "empty_output", ...(edit ? audioEditArguments(edit) : []), ...audioCodec]
        : ["-map", "0:V:0", "-map", "0:a:0?", ...videoArguments(format, options)])];
      const code = await engine.exec([...encoding, output], gifPlan ? 120_000 : undefined);
      if (code !== 0) throw new Error("This file couldn’t be processed. Its codec may be unsupported or the file may be damaged.");
      update("Preparing download…");
      const data = await engine.readFile(output);
      if (typeof data === "string" || !data.byteLength) throw new Error("The engine returned an empty file.");
      if (gif && (data.byteLength < 14 || String.fromCharCode(...data.subarray(0, 6)) !== "GIF89a" || data.at(-1) !== 0x3b)) {
        throw new Error("The engine didn’t return a complete GIF. Try a shorter clip or a lower resolution.");
      }
      const copy = data.buffer instanceof ArrayBuffer ? data as Uint8Array<ArrayBuffer> : new Uint8Array(data);
      const blob = new Blob([copy], { type: gif ? "image/gif" : audio?.type ?? "video/" + format });
      const stem = entry.file.name.replace(/\.[^.]+$/, "") || "media";
      const suffix = gif ? "" : editingAudio ? "-edited" : extracting ? "-audio" : tool === "video-compress" ? "-compressed" : "-converted";
      return { blob, name: stem + suffix + "." + format };
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof Error) throw error;
      this.dispose();
      throw new Error("The browser couldn’t finish processing this file. Try a smaller file or a lower resolution.");
    } finally {
      signal.removeEventListener("abort", abort);
      engine.off("progress", onProgress);
      if (this.engine === engine) {
        await Promise.allSettled([engine.deleteFile(input), engine.deleteFile(output), ...(gif ? [engine.deleteFile(palette)] : [])]);
        this.idleTimer = setTimeout(() => this.dispose(), 45_000);
      }
    }
  }

  private async loadEngine(signal: AbortSignal) {
    const base = window.location.origin + "/engines/ffmpeg";
    const moduleURL = base + "/worker/index.js";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const abortLoad = () => this.dispose();
    try {
      const { FFmpeg } = await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ moduleURL) as typeof import("@ffmpeg/ffmpeg");
      signal.throwIfAborted();
      const engine = new FFmpeg();
      this.engine = engine;
      signal.addEventListener("abort", abortLoad, { once: true });
      await Promise.race([
        engine.load({ coreURL: base + "/ffmpeg-core.js", wasmURL: base + "/ffmpeg-core.wasm" }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Media engine startup timed out.")), 60_000);
        }),
      ]);
    } catch (error) {
      this.dispose();
      signal.throwIfAborted();
      throw new Error("The media engine couldn’t load. Try the job again.", { cause: error });
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abortLoad);
    }
  }
}
