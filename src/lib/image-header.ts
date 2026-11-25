import { validateImageSize, type ImageSize } from "./image-options.ts";

const scanLimit = 2 * 1024 * 1024;
type ImageHeader = ImageSize & { color?: string; profile?: string };

function tag(bytes: Uint8Array, start: number, length: number) {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function parsePng(bytes: Uint8Array, view: DataView): ImageHeader | undefined {
  if (bytes.length < 33 || bytes[0] !== 137 || tag(bytes, 1, 7) !== "PNG\r\n\x1a\n" || tag(bytes, 12, 4) !== "IHDR" || view.getUint32(8) !== 13) return;
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const model = ({ 0: "grayscale", 2: "RGB", 3: "indexed color", 4: "grayscale with alpha", 6: "RGBA" } as Record<number, string>)[bytes[25]];
  if (!model || ![1, 2, 4, 8, 16].includes(bytes[24])) return;
  let profile: string | undefined;
  let transparent = false;
  for (let i = 33; i + 12 <= bytes.length;) {
    const length = view.getUint32(i);
    const kind = tag(bytes, i + 4, 4);
    if (length > bytes.length - i - 12 || kind === "IDAT" || kind === "IEND") break;
    if (kind === "tRNS") transparent = true;
    if (kind === "sRGB") profile = "sRGB";
    if (kind === "iCCP") profile = "Embedded ICC profile";
    i += length + 12;
  }
  return { width, height, color: bytes[24] + "-bit " + model + (transparent ? " with transparency" : ""), profile };
}

function parseJpeg(bytes: Uint8Array, view: DataView): ImageHeader | undefined {
  if (bytes[0] !== 255 || bytes[1] !== 216) return;
  let profile: string | undefined;
  for (let i = 2; i + 3 < bytes.length;) {
    if (bytes[i++] !== 255) return;
    while (bytes[i] === 255) i++;
    const marker = bytes[i++];
    if (i + 2 > bytes.length || marker === 0xda || marker === 0xd9) break;
    const length = view.getUint16(i);
    if (length < 2 || i + length > bytes.length) break;
    if (marker === 0xe2 && length >= 14 && tag(bytes, i + 2, 12) === "ICC_PROFILE\0") profile = "Embedded ICC profile";
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 8) {
      return { width: view.getUint16(i + 5), height: view.getUint16(i + 3),
        color: bytes[i + 2] + "-bit, " + bytes[i + 7] + " color component" + (bytes[i + 7] === 1 ? "" : "s"), profile };
    }
    i += length;
  }
}

function parseWebp(bytes: Uint8Array, view: DataView): ImageHeader | undefined {
  if (bytes.length < 25 || tag(bytes, 0, 4) !== "RIFF" || tag(bytes, 8, 4) !== "WEBP") return;
  const kind = tag(bytes, 12, 4);
  const length = view.getUint32(16, true);
  const u24 = (offset: number) => bytes[offset] | bytes[offset + 1] << 8 | bytes[offset + 2] << 16;
  if (kind === "VP8X" && length >= 10 && bytes.length >= 30) {
    return { width: u24(24) + 1, height: u24(27) + 1, color: bytes[20] & 0x10 ? "Color with alpha" : "Color",
      profile: bytes[20] & 0x20 ? "Embedded ICC profile" : undefined };
  }
  if (kind === "VP8L" && length >= 5 && bytes[20] === 47) {
    const packed = view.getUint32(21, true);
    return { width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1,
      color: packed & 0x10000000 ? "Lossless color with alpha" : "Lossless color" };
  }
  if (kind === "VP8 " && length >= 10 && bytes.length >= 30 && bytes[23] === 157 && bytes[24] === 1 && bytes[25] === 42) {
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff, color: "Lossy color" };
  }
}

export async function readImageHeader(file: Blob, format: string) {
  const bytes = new Uint8Array(await file.slice(0, format === "WebP" ? 30 : scanLimit).arrayBuffer());
  const view = new DataView(bytes.buffer);
  const header = format === "PNG" ? parsePng(bytes, view) : format === "WebP" ? parseWebp(bytes, view) : parseJpeg(bytes, view);
  if (!header) throw new Error("Couldn’t read valid image dimensions. The image header may be damaged or unsupported.");
  validateImageSize(header);
  return header;
}

