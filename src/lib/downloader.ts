import {
  bufferedDownloadLimit, directMediaAdapter, DownloaderError,
  originalDownloadAvailability, streamedDownloadLimit, type MediaSource, type PublicMediaFile, type RemoteFile, type SourceAdapter,
} from "./download-source";
import { createId, previewType, type FileEntry } from "./files";
import { inspectMedia } from "./processor";
import { maxFileSize } from "./validation";
import { getPlatformPreview, type PlatformPreview } from "./platform-preview";
import type { FileDetection, PlatformDetection, SourceDetection } from "./platforms";

type Inspected = Awaited<ReturnType<typeof inspectMedia>>;
type Progress = (received: number, total?: number) => void;

export type MediaAnalysis = {
  adapter: SourceAdapter;
  media: RemoteFile;
  preview?: Exclude<FileEntry, { kind: "pdf" }>;
  details?: Inspected["details"];
  tracks?: Inspected["tracks"];
};

type SavePicker = (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;

function savePicker() {
  return typeof window === "undefined" ? undefined : (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
}

export function getOriginalDownloadAvailability(analysis: MediaAnalysis) {
  return originalDownloadAvailability(analysis.preview?.file.size ?? analysis.media.size, typeof savePicker() === "function");
}

export type LinkAnalysis =
  | { kind: "media"; analysis: MediaAnalysis; detection: FileDetection }
  | { kind: "media"; analysis: MediaAnalysis; detection: PlatformDetection; sourceInfo: PublicMediaFile }
  | { kind: "platform"; detection: PlatformDetection; preview?: PlatformPreview; fileUnavailable?: string }
  | { kind: "website"; hostname: string };

export async function analyzeLink(detection: SourceDetection, signal: AbortSignal): Promise<LinkAnalysis> {
  signal.throwIfAborted();
  if (detection.kind === "platform") {
    const { target, platform } = detection;
    if (target?.publicFileId && platform.resolvePublicFile) {
      try {
        const sourceInfo = await platform.resolvePublicFile(target.publicFileId, signal);
        if (!sourceInfo) return { kind: "platform", detection,
          fileUnavailable: platform.name + " didn’t provide a supported video with a recognized reuse license." };
        const analysis = await analyzeDirectMedia(sourceInfo.source, signal);
        const { media } = analysis;
        if (media.format !== sourceInfo.format || media.kind !== "video"
          || (media.size !== undefined && sourceInfo.size !== undefined && media.size !== sourceInfo.size)) {
          throw new DownloaderError("The source file changed.");
        }
        media.size ??= sourceInfo.size;
        return { kind: "media", analysis, detection, sourceInfo };
      } catch {
        signal.throwIfAborted();
        return { kind: "platform", detection,
          fileUnavailable: "Virexo couldn’t verify the file from " + platform.name + ". Try analyzing it again or open the original file page." };
      }
    }
    const preview = platform.preview && target?.publicVideoId
      ? await getPlatformPreview(platform.preview, target.publicVideoId, signal) : undefined;
    return { kind: "platform", detection, preview };
  }
  try {
    const analysis = await analyzeDirectMedia(detection.source, signal);
    return { kind: "media", analysis, detection };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof DownloaderError) {
      if (detection.kind === "unknown" && error.reason === "unsupported-media") {
        return { kind: "website", hostname: detection.source.hostname };
      }
      if (detection.platform && (error.reason === "unsupported-media" || error.reason === "source-unavailable")) {
        return {
          kind: "platform", fileUnavailable: detection.platform.name + " didn’t provide an accessible direct file.",
          detection: { kind: "platform", platform: detection.platform, source: detection.source },
        };
      }
    }
    throw error;
  }
}

async function analyzeDirectMedia(source: MediaSource, signal: AbortSignal): Promise<MediaAnalysis> {
  const adapter = directMediaAdapter;
  const analyzed = await adapter.analyze(source, signal);
  const { media } = analyzed;
  let preview: MediaAnalysis["preview"];
  if (analyzed.preview) {
    const file = new File([analyzed.preview], media.filename, { type: previewType(media.format) });
    preview = { id: createId(), file, kind: media.kind, format: media.format };
  }
  const inspectable = preview ?? analyzed.rangeProbe;
  if (!inspectable) return { adapter, media };
  try {
    const inspected = await inspectMedia(inspectable, signal);
    if (preview && inspected.details?.kind === "Audio") preview.kind = "audio";
    return { adapter, media, preview, ...inspected };
  } catch (error) {
    signal.throwIfAborted();
    if (preview && error instanceof Error && error.message === "No readable video or audio tracks were found.") {
      throw new DownloaderError("The file doesn’t contain readable audio or video tracks.");
    }
    return { adapter, media, preview };
  }
}

export async function fetchForConversion(analysis: MediaAnalysis, onProgress: Progress, signal: AbortSignal) {
  const { adapter, media, preview } = analysis;
  if (preview) return { ...preview, kind: media.kind };
  const parts: Uint8Array<ArrayBuffer>[] = [];
  await adapter.transfer(media, maxFileSize, async (part) => { parts.push(part); }, onProgress, signal);
  return {
    id: createId(),
    file: new File(parts, media.filename, { type: previewType(media.format) }),
    kind: media.kind, format: media.format,
  };
}

export async function chooseDownloadDestination(analysis: MediaAnalysis) {
  const availability = getOriginalDownloadAvailability(analysis);
  if (availability.status === "unsupported") throw new DownloaderError(availability.message, "download-unsupported");
  if (availability.method === "browser") return;
  const picker = savePicker();
  try {
    return await picker?.call(window, { suggestedName: analysis.media.filename });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    if (!(error instanceof DOMException && error.name === "SecurityError")) {
      throw new DownloaderError("Couldn’t open the save dialog. Try again.");
    }
  }
  const fallback = originalDownloadAvailability(analysis.media.size, false);
  if (fallback.status === "unsupported") throw new DownloaderError(fallback.message, "download-unsupported");
}

export async function downloadOriginal(
  analysis: MediaAnalysis, destination: FileSystemFileHandle | undefined, onProgress: Progress,
  onSaving: () => void, signal: AbortSignal,
): Promise<{ saved: true; size: number } | { saved: false; file: Blob }> {
  const { media, adapter, preview } = analysis;
  signal.throwIfAborted();
  if (preview) return { saved: false, file: preview.file };

  if (destination) {
    let writable: FileSystemWritableFileStream | undefined;
    try {
      const sink = await destination.createWritable();
      writable = sink;
      signal.throwIfAborted();
      let size = 0;
      await adapter.transfer(media, streamedDownloadLimit, (part) => sink.write(part), (received, total) => {
        size = received;
        onProgress(received, total);
      }, signal);
      signal.throwIfAborted();
      onSaving();
      await sink.close();
      return { saved: true, size };
    } catch (error) {
      await writable?.abort().catch(() => {});
      throw error;
    }
  }
  const parts: Uint8Array<ArrayBuffer>[] = [];
  await adapter.transfer(media, bufferedDownloadLimit, async (part) => { parts.push(part); }, onProgress, signal);
  return { saved: false, file: new Blob(parts, { type: previewType(media.format) }) };
}

export function downloaderMessage(error: unknown) {
  return error instanceof DownloaderError ? error.message : "Couldn’t finish this operation. Try again and check access to the source or save location.";
}
