import { remoteFormats } from "./download-source.ts";
import { detectSource, platformAdapters, type PlatformAdapter, type SourceDetection } from "./platforms.ts";
import type { MediaAnalysis } from "./downloader.ts";
import type { ToolId } from "./job.ts";
import { downloadOutputs, downloadResolutions } from "./media-options.ts";
import { maxFileSize } from "./validation.ts";

export type SourceCapabilities = {
  name: string;
  recognition: true;
  validation: true;
  preview: "public" | "verified-file" | "unavailable";
  metadata: "public" | "verified-file" | "unavailable";
  download: "verified-file" | "account" | "platform";
  formats: readonly string[];
  resolutions: string;
  audioExtraction: "verified-track" | "unavailable";
  conversion: "verified-track" | "unavailable";
  urlTypes: string;
  workflow: string;
  limitations: string;
  help?: PlatformAdapter["help"];
};

const directSource: SourceCapabilities = {
  name: "Direct media URLs", recognition: true, validation: true,
  preview: "verified-file", metadata: "verified-file", download: "verified-file",
  formats: remoteFormats, resolutions: "Original size and lower local resolutions when the source dimensions are readable.",
  audioExtraction: "verified-track", conversion: "verified-track",
  urlTypes: "Public HTTPS file links, including authorized signed links and URLs without a file extension.",
  workflow: "Analyze the file, then save the original or send compatible media to a Virexo tool.",
  limitations: "The host must allow browser access (CORS) and serve the file directly. File size and codec limits apply.",
};

function platformCapabilities(adapter: PlatformAdapter): SourceCapabilities {
  const { preview, resolvePublicFile, accountDownload } = adapter;
  return {
    name: adapter.name, recognition: true, validation: true,
    preview: preview ? "public" : resolvePublicFile ? "verified-file" : "unavailable",
    metadata: preview ? "public" : resolvePublicFile ? "verified-file" : "unavailable",
    download: resolvePublicFile ? "verified-file" : accountDownload ? "account" : "platform",
    formats: resolvePublicFile ? ["WebM"] : accountDownload ? ["MP4"] : [],
    resolutions: resolvePublicFile ? directSource.resolutions
      : accountDownload ? "Qualities returned as downloadable by Vimeo for the signed-in account." : "Use the source platform’s options.",
    audioExtraction: resolvePublicFile ? "verified-track" : "unavailable",
    conversion: resolvePublicFile ? "verified-track" : "unavailable",
    urlTypes: adapter.linkHint,
    workflow: resolvePublicFile ? "Analyze the file page, review its license, and download the verified original."
      : accountDownload ? "In local Virexo, check for Vimeo-authorized MP4 files with an access token." : adapter.instructions,
    limitations: resolvePublicFile ? "In-app downloads require a supported file and a recognized reuse license."
      : accountDownload ? "Availability depends on Vimeo permissions. The browser handles saves. Live account verification is pending."
        : "Use the platform’s own viewing, download, or export options. Post links don’t provide an in-app download.",
    help: adapter.help,
  };
}

export const sourceRegistry = {
  detect: detectSource,
  profiles: [...platformAdapters.map(platformCapabilities), directSource],
  capabilities(detection: SourceDetection) {
    return detection.kind === "platform" ? platformCapabilities(detection.platform) : directSource;
  },
  media(analysis: MediaAnalysis, originalAvailable: boolean) {
    const { media, tracks, details } = analysis;
    const tools: ToolId[] = [];
    if (media.size === undefined || media.size <= maxFileSize) {
      if (tracks && !tracks.encrypted) {
        if (tracks.hasVideo) tools.push("video-convert", "video-compress");
        if (tracks.hasAudio && media.kind === "video") tools.push("audio-extract");
      }
      tools.push("inspect");
    }
    return { formats: downloadOutputs(media, tracks, originalAvailable), resolutions: downloadResolutions(details?.height), tools };
  },
};

