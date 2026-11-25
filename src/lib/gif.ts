export const gifResolutions = [["240", "Up to 240p"], ["320", "Up to 320p"], ["480", "Up to 480p"], ["original", "Original resolution"]] as const;
export const gifFrameRates = [10, 15, 20, 24] as const;
export const gifDurations = [2, 3, 5, 10] as const;
export const maxGifDuration = 10;
export const minGifDuration = 0.1;
export const gifColors = { compact: 64, balanced: 128, detail: 256 } as const;

export type GifSettings = {
  start: number;
  duration: number;
  resolution: typeof gifResolutions[number][0];
  frameRate: typeof gifFrameRates[number];
  quality: keyof typeof gifColors;
  loop: boolean;
};

type VideoSize = { width?: number; height?: number };
const originalMaxSide = 1280;
const originalMaxPixels = 1280 * 720;
const originalFrameBudget = 64_000_000;

export function canUseOriginalGifSize({ width, height }: VideoSize = {}) {
  return Boolean(width && height && width <= originalMaxSide && height <= originalMaxSide && width * height <= originalMaxPixels);
}

export function validateGifSettings(settings: GifSettings | undefined, videoDuration?: number, size?: VideoSize) {
  if (!settings) return "Choose GIF settings to continue.";
  const { start, duration, resolution, frameRate, quality, loop } = settings;
  if (!Number.isFinite(start) || start < 0) return "Enter a start time of zero or later.";
  if (!Number.isFinite(duration) || duration < minGifDuration || duration > maxGifDuration) return "Enter a duration from 0.1 to 10 seconds.";
  if (videoDuration !== undefined && start + duration > videoDuration + 0.001) {
    return "The clip extends past the end of the video. Move the start time or shorten the duration.";
  }
  if (!gifFrameRates.includes(frameRate) || !gifResolutions.some(([value]) => value === resolution)
    || !Object.hasOwn(gifColors, quality) || typeof loop !== "boolean") return "Choose supported GIF settings.";
  if (resolution === "original") {
    if (!canUseOriginalGifSize(size)) return "Choose a lower resolution for this video.";
    if (size?.width && size.height && size.width * size.height * Math.ceil(duration * frameRate) > originalFrameBudget) {
      return "For original resolution, shorten the clip or reduce its frame rate. You can also choose a lower resolution.";
    }
  }
}

export function gifSettingsKey(settings?: GifSettings) {
  return settings ? [settings.start, settings.duration, settings.resolution, settings.frameRate, settings.quality, settings.loop].join("/") : "";
}

export function gifArguments(input: string[], settings: GifSettings, palette: string) {
  const { start, duration, frameRate, resolution, quality, loop } = settings;
  const clip = ["-ss", start.toFixed(3), "-t", duration.toFixed(3), ...input];
  const height = resolution === "original" ? originalMaxSide : Number(resolution);
  const width = resolution === "original" ? originalMaxSide : 960;
  const frames = "fps=" + frameRate + ",scale='min(iw," + width + ")':'min(ih," + height
    + ")':force_original_aspect_ratio=decrease:flags=lanczos,setsar=1";
  const colors = "palettegen=stats_mode=diff:max_colors=" + gifColors[quality];
  const dither = quality === "compact" ? "bayer:bayer_scale=4" : "sierra2_4a";
  return {
    palette: [...clip, "-map", "0:V:0", "-an", "-vf", frames + "," + colors, "-frames:v", "1", "-update", "1", palette],
    encode: [...clip, "-protocol_whitelist", "file", "-f", "image2", "-i", palette,
      "-filter_complex", "[0:V:0]" + frames + "[frames];[frames][1:v:0]paletteuse=dither=" + dither + ":diff_mode=rectangle[out]",
      "-map", "[out]", "-an", "-frames:v", String(Math.ceil(duration * frameRate)), "-loop", loop ? "0" : "-1", "-c:v", "gif"],
  };
}

