import { readMediaRange, type RangeProbe } from "./download-source";
import { imageTask } from "./image";
import type { FileEntry } from "./files";
import type { JobOptions, JobResult, ToolId } from "./job";
import type { MediaInfoResult } from "mediainfo.js";

export type WorkerRequest = { entry: FileEntry; tool: ToolId; options: JobOptions } | { remote: RangeProbe };
export type WorkerResponse =
  | { result: JobResult; probe?: {
      audioDuration?: number; videoDuration?: number; containerDuration?: number;
      hasAudio: boolean; hasVideo: boolean; encrypted: boolean;
    } }
  | { error: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

function positive(value: number | undefined) {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : undefined;
}

type MediaDescription = { filename: string; size: number; format: string };
function inspectTracks(media: MediaDescription, tracks: NonNullable<MediaInfoResult["media"]>["track"] | undefined): WorkerResponse {
  const general = tracks?.find((track) => track["@type"] === "General");
  const video = tracks?.find((track) => track["@type"] === "Video");
  const audio = tracks?.find((track) => track["@type"] === "Audio");
  if (!video && !audio) throw new Error("No readable video or audio tracks were found.");
  const audioDuration = positive(audio?.Duration);
  const videoDuration = positive(video?.Duration);
  const containerDuration = positive(general?.Duration);
  const duration = containerDuration ?? (Math.max(audioDuration ?? 0, videoDuration ?? 0) || undefined);
  const encrypted = [general?.Encryption, video?.Encryption, audio?.Encryption]
    .some((value) => value && !/^(none|no|clear|unencrypted)$/i.test(value.trim()));
  return {
    result: { details: {
      ...media, kind: video ? "Video" : "Audio",
      width: positive(video?.Width), height: positive(video?.Height), frameRate: positive(video?.FrameRate),
      duration, codec: video?.Format ?? audio?.Format,
      sampleRate: positive(audio?.SamplingRate), channels: positive(audio?.Channels),
    } },
    probe: { audioDuration, videoDuration, containerDuration, hasAudio: Boolean(audio), hasVideo: Boolean(video), encrypted },
  };
}

function rangeReader({ media, prefix }: RangeProbe) {
  let requests = 0;
  let bytes = 0;
  const signal = new AbortController().signal;
  return async (length: number, offset: number) => {
    const end = Math.min(offset + length, media.size);
    if (end <= offset) return new Uint8Array(0);
    if (end <= prefix.length) return prefix.subarray(offset, end);
    requests++;
    bytes += end - offset;
    if (requests > 8 || bytes > 512 * 1024) throw new Error("The metadata scan reached its read limit.");
    return readMediaRange(media, offset, end - offset, signal);
  };
}

scope.onmessage = async ({ data }) => {
  try {
    if ("entry" in data && data.entry.kind === "image") {
      const { entry, tool, options } = data;
      if (typeof createImageBitmap === "undefined" || (tool !== "inspect" && tool !== "image-inspect" && typeof OffscreenCanvas === "undefined")) {
        throw new Error("OFFSCREEN_CANVAS_UNAVAILABLE");
      }
      const result = await imageTask(entry, tool, options, (width, height) => new OffscreenCanvas(width, height));
      scope.postMessage({ result });
      return;
    }
    const remote = "remote" in data ? data.remote : undefined;
    const entry = "entry" in data ? data.entry : undefined;
    const media = remote?.media ?? { filename: entry!.file.name, size: entry!.file.size, format: entry!.format };
    const moduleURL = self.location.origin + "/engines/mediainfo/index.js";
    const { default: mediaInfoFactory } = await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ moduleURL) as typeof import("mediainfo.js");
    const mediaInfo = await mediaInfoFactory({
      ...(remote ? { chunkSize: 64 * 1024 } : {}),
      locateFile: () => self.location.origin + "/engines/mediainfo/MediaInfoModule.wasm",
    });
    let response: WorkerResponse;
    try {
      const info = await mediaInfo.analyzeData(
        media.size,
        remote ? rangeReader(remote) : async (size, offset) => new Uint8Array(await entry!.file.slice(offset, offset + size).arrayBuffer()),
      );
      response = inspectTracks(media, info.media?.track);
    } finally {
      mediaInfo.close();
    }
    scope.postMessage(response);
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : "The file could not be read." });
  }
};
