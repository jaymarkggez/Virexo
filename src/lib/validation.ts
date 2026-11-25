import type { FileKind } from "./catalog";

export type FileFormat = "PNG" | "JPEG" | "JPG" | "WebP" | "WAV" | "MP3" | "AAC" | "M4A" | "MP4" | "MOV" | "WebM";

export type DetectedFile = { kind: Exclude<FileKind, "pdf">; format: FileFormat };

export const maxFileSize = 250 * 1024 * 1024;

const imageContainerBrands = /^(avif|avis|mif1|msf1|heic|heix|hevc|hevx|jpeg|j2k[is]|jxl[is])$/;
const mp4Brands = /^(isom|iso[2-9a-m]|mp4[12]|avc1|dash|MSNV|hvc1|hev1|M4V |cmfc|cmfs)$/;

function text(bytes: Uint8Array, start: number, length: number) {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function detectBmff(header: Uint8Array, size: number, legacyMov: boolean): DetectedFile | undefined {
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  let hasLegacyMediaBox = false;
  for (let offset = 0; offset + 8 <= header.length;) {
    const type = text(header, offset + 4, 4);
    const shortSize = view.getUint32(offset);
    const headerSize = shortSize === 1 ? 16 : 8;
    if (offset + headerSize > header.length) break;
    const boxSize = shortSize === 1 ? Number(view.getBigUint64(offset + 8))
      : shortSize === 0 ? size - offset : shortSize;
    if (!Number.isSafeInteger(boxSize) || boxSize < headerSize || boxSize > size - offset) break;

    if (type === "ftyp") {
      const start = offset + headerSize;
      const end = Math.min(offset + boxSize, header.length);
      if (start + 8 > end) return undefined;
      const brands = [text(header, start, 4)];
      for (let cursor = start + 8; cursor + 4 <= end; cursor += 4) {
        brands.push(text(header, cursor, 4));
      }
      if (brands.some((brand) => imageContainerBrands.test(brand))) return undefined;
      if (brands.includes("qt  ")) return { kind: "video", format: "MOV" };
      if (brands.includes("M4A ")) return { kind: "audio", format: "M4A" };
      return brands.some((brand) => mp4Brands.test(brand)) ? { kind: "video", format: "MP4" } : undefined;
    }
    if (type === "moov" || type === "mdat") hasLegacyMediaBox ||= boxSize > headerSize;
    else if (!["free", "wide", "skip", "uuid"].includes(type)) break;
    offset += boxSize;
  }
  if (legacyMov && hasLegacyMediaBox) return { kind: "video", format: "MOV" };
}

function detectMpegAudio(bytes: Uint8Array, remaining: number): DetectedFile | undefined {
  if (bytes.length < 4 || bytes[0] !== 0xff || (bytes[1] & 0xe0) !== 0xe0) return undefined;
  if ((bytes[1] & 0xf6) === 0xf0 && bytes.length >= 7) {
    const samplingIndex = (bytes[2] >> 2) & 0x0f;
    const frameLength = ((bytes[3] & 3) << 11) | (bytes[4] << 3) | (bytes[5] >> 5);
    const headerLength = (bytes[1] & 1) === 1 ? 7 : 9;
    if (samplingIndex < 13 && frameLength > headerLength && frameLength <= remaining) {
      return { kind: "audio", format: "AAC" };
    }
  }
  const version = (bytes[1] >> 3) & 3;
  const layer = (bytes[1] >> 1) & 3;
  const bitrate = bytes[2] >> 4;
  const sampleRate = (bytes[2] >> 2) & 3;
  if (version !== 1 && layer === 1 && bitrate > 0 && bitrate < 15 && sampleRate < 3) {
    const rates = [44100, 48000, 32000];
    const divisor = version === 3 ? 1 : version === 2 ? 2 : 4;
    const bitrates = version === 3
      ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
      : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    const frameLength = Math.floor((version === 3 ? 144_000 : 72_000) * bitrates[bitrate] / (rates[sampleRate] / divisor))
      + ((bytes[2] >> 1) & 1);
    if (frameLength <= remaining) return { kind: "audio", format: "MP3" };
  }
}

export async function detectFile(file: File): Promise<DetectedFile> {
  if (file.size === 0) throw new Error("This file is empty.");
  if (file.size > maxFileSize) throw new Error("This file exceeds the 250 MB limit.");
  return detectMedia({
    name: file.name,
    size: file.size,
    read: async (start, length) => new Uint8Array(await file.slice(start, start + length).arrayBuffer()),
  });
}

export async function detectMedia({ name, size, read }: {
  name: string; size: number; read: (start: number, length: number) => Promise<Uint8Array>;
}): Promise<DetectedFile> {
  const bytes = await read(0, 4096);
  const extension = /\.([^.]+)$/.exec(name.toLowerCase())?.[1];
  const riffType = text(bytes, 0, 4) === "RIFF" ? text(bytes, 8, 4) : "";
  if (bytes.length >= 33 && bytes[0] === 0x89 && text(bytes, 1, 7) === "PNG\r\n\x1a\n" && text(bytes, 12, 4) === "IHDR") {
    return { kind: "image", format: "PNG" };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { kind: "image", format: extension === "jpg" ? "JPG" : "JPEG" };
  }
  if (riffType === "WEBP" && ["VP8 ", "VP8L", "VP8X"].includes(text(bytes, 12, 4))) {
    return { kind: "image", format: "WebP" };
  }
  if (riffType === "WAVE" && bytes.length >= 24) return { kind: "audio", format: "WAV" };
  if (text(bytes, 0, 4) === "\x1a\x45\xdf\xa3" && text(bytes, 4, 128).includes("\x42\x82\x84webm")) {
    return { kind: "video", format: "WebM" };
  }

  const container = detectBmff(bytes, size, extension === "mov");
  if (container) return container;

  let audioOffset = 0;
  if (bytes.length >= 10 && text(bytes, 0, 3) === "ID3" && bytes[3] >= 2 && bytes[3] <= 4) {
    const sizeBytes = bytes.subarray(6, 10);
    if (sizeBytes.every((byte) => byte < 128)) {
      audioOffset = 10 + sizeBytes.reduce((value, byte) => (value << 7) | byte, 0);
      if (bytes[3] === 4 && (bytes[5] & 0x10)) audioOffset += 10;
    }
  }
  const audioHeader = audioOffset + 9 <= bytes.length ? bytes.subarray(audioOffset, audioOffset + 9)
    : await read(audioOffset, 9);
  const audio = detectMpegAudio(audioHeader, size - audioOffset);
  if (audio) return audio;
  throw new Error("Unsupported or unrecognized file format.");
}
