import type { RemoteFile } from "./download-source.ts";
import { maxFileSize } from "./validation.ts";

export const videoFormats = [["mp4", "MP4 · H.264"], ["webm", "WebM · VP8"]] as const;
export const audioFormats = [["mp3", "MP3"], ["wav", "WAV"], ["aac", "AAC"], ["m4a", "M4A"]] as const;
export const resolutions = [["original", "Original resolution"], ["1080", "Up to 1080p"], ["720", "Up to 720p"], ["480", "Up to 480p"], ["360", "Up to 360p"]] as const;

type Tracks = { hasVideo: boolean; hasAudio: boolean; encrypted: boolean };
type DownloadOutput =
  | { id: "original"; label: string; format: string; tool?: undefined }
  | { id: typeof videoFormats[number][0]; label: string; format: string; tool: "video-convert" }
  | { id: typeof audioFormats[number][0]; label: string; format: string; tool: "audio-extract" | "audio-convert" };

export function downloadOutputs(
  media: Pick<RemoteFile, "format" | "kind" | "size">, tracks: Tracks | undefined, downloadOriginal: boolean,
): DownloadOutput[] {
  const choices: DownloadOutput[] = downloadOriginal
    ? [{ id: "original", label: "Original · " + media.format, format: media.format }] : [];
  if (!tracks || tracks.encrypted || (media.size !== undefined && media.size > maxFileSize)) return choices;

  if (tracks.hasVideo) {
    videoFormats.forEach(([id, label]) => choices.push({
      id, label, format: id === "mp4" ? "MP4" : "WebM", tool: "video-convert",
    }));
  }
  if (tracks.hasAudio) {
    const extract = media.kind !== "audio";
    audioFormats.forEach(([id, label]) => choices.push({
      id, label: extract ? "Extract audio · " + label : label,
      format: label, tool: extract ? "audio-extract" : "audio-convert",
    }));
  }
  return choices;
}

export function downloadResolutions(height?: number) {
  return resolutions.filter(([id]) => id === "original" || (height !== undefined && Number(id) < height));
}

