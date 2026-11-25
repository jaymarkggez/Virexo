import { detectMedia, type FileFormat } from "./validation.ts";

const probeBytes = 64 * 1024;
const previewLimit = 8 * 1024 * 1024;
export const bufferedDownloadLimit = 64 * 1024 * 1024;
export const streamedDownloadLimit = 2 * 1024 ** 3;
// Browsers that implement Local Network Access can reject DNS answers in private address spaces.
const publicAddress = { targetAddressSpace: "public" } as const;

export type DownloadAvailability =
  | { status: "available"; method: "browser" | "stream" }
  | { status: "unsupported"; message: string };

export function originalDownloadAvailability(size: number | undefined, canStream: boolean): DownloadAvailability {
  if (size !== undefined && size > streamedDownloadLimit) {
    return { status: "unsupported", message: "Direct downloads support files up to 2 GB." };
  }
  if (size === undefined || size > bufferedDownloadLimit) {
    if (canStream) return { status: "available", method: "stream" };
    if (size !== undefined) {
      return { status: "unsupported", message: "This file needs a browser that can save directly to disk. The buffered download limit is 64 MB." };
    }
  }
  return { status: "available", method: "browser" };
}

export const remoteFormats = ["MP4", "WebM", "MOV", "MP3", "WAV", "M4A", "AAC"] as const satisfies readonly FileFormat[];
export type RemoteFormat = typeof remoteFormats[number];

const mediaTypes = new Set([
  "video/mp4", "video/x-m4v", "application/mp4", "video/webm", "audio/webm", "video/quicktime",
  "audio/mpeg", "audio/mp3", "audio/x-mp3", "audio/wav", "audio/wave", "audio/x-wav", "audio/vnd.wave",
  "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/aacp", "audio/x-aac",
  "application/octet-stream", "binary/octet-stream",
]);

type Progress = (received: number, total?: number) => void;
type WriteChunk = (chunk: Uint8Array<ArrayBuffer>) => Promise<void>;
export type MediaSource = { url: string; hostname: string };
export type RemoteFile = {
  source: MediaSource;
  filename: string;
  filenameKnown?: boolean;
  format: RemoteFormat;
  kind: "audio" | "video";
  size?: number;
  etag?: string;
};
export type PublicMediaFile = {
  source: MediaSource;
  format: RemoteFormat;
  title: string;
  creator?: string;
  width?: number;
  height?: number;
  duration?: number;
  size?: number;
  thumbnail?: Blob;
  license?: { label: string; url?: string };
};
export type RangeProbe = {
  media: RemoteFile & { size: number };
  prefix: Uint8Array;
};
type SourceAnalysis = {
  media: RemoteFile;
  preview?: Blob;
  rangeProbe?: RangeProbe;
};

export interface SourceAdapter {
  analyze(source: MediaSource, signal: AbortSignal): Promise<SourceAnalysis>;
  transfer(media: RemoteFile, limit: number, write: WriteChunk, onProgress: Progress, signal: AbortSignal): Promise<void>;
}

export class DownloaderError extends Error {
  readonly reason?: "unsupported-media" | "source-unavailable" | "download-unsupported";

  constructor(message: string, reason?: DownloaderError["reason"]) {
    super(message);
    this.reason = reason;
  }
}

const unsupported = "That URL doesn’t return a supported media file. Use a direct MP4, WebM, MOV, MP3, WAV, M4A, or AAC link.";
const changed = "The source file changed or was interrupted. Analyze the URL again and retry.";

export function validateMediaSource(value: string): MediaSource {
  const trimmed = value.trim();
  if (trimmed.length > 8192) throw new DownloaderError("The URL is too long. Use a shorter link.");
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) throw new DownloaderError("Enter a valid HTTPS URL.");
  let url: URL;
  try { url = new URL(trimmed); }
  catch { throw new DownloaderError("Enter a complete HTTPS URL."); }
  if (url.protocol !== "https:") throw new DownloaderError("Use an HTTPS URL.");
  if (!/^https:\/\/[^/]/i.test(trimmed)) throw new DownloaderError("Enter a complete HTTPS URL.");
  if (url.username || url.password || url.port) throw new DownloaderError("Use a URL without credentials or a custom port.");
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname.includes(".") || hostname.includes(":") || /^[\d.]+$/.test(hostname)
    || [".localhost", ".local", ".localdomain", ".internal", ".intranet", ".home.arpa", ".corp", ".lan", ".onion"].some((suffix) => hostname.endsWith(suffix))) {
    throw new DownloaderError("Use the domain name of a public media source.");
  }
  url.hash = "";
  url.hostname = hostname;
  return { url: url.href, hostname };
}

function decodeName(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

export function mediaFilename(source: MediaSource, disposition: string | null, format?: RemoteFormat) {
  const extended = /(?:^|;)\s*filename\*\s*=\s*UTF-8'[^']*'([^;]+)/i.exec(disposition ?? "")?.[1];
  const basic = /(?:^|;)\s*filename\s*=\s*(?:"((?:\\.|[^"])*)"|([^;]+))/i.exec(disposition ?? "");
  const raw = extended ? decodeName(extended.trim()) : basic?.[1] ?? basic?.[2]
    ?? decodeName(new URL(source.url).pathname.split("/").pop() ?? "");
  const name = raw.trim().split(/[/\\]/).pop()?.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, "_")
    .replace(/^\.+|[\s.]+$/g, "");
  if (!name || !format) return name || undefined;
  const stem = name.replace(/\.[a-z\d]{1,8}$/i, "").slice(0, 120).trimEnd().replace(/[. ]+$/, "") || "media";
  const prefix = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem) ? "media-" : "";
  return prefix + stem + "." + format.toLowerCase();
}

function bytesHeader(value: string | null) {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const size = Number(value);
  return Number.isSafeInteger(size) ? size : undefined;
}

function rangeHeader(value: string | null) {
  const parts = /^bytes (\d+)-(\d+)\/(\d+|\*)$/i.exec(value ?? "");
  if (!parts) return undefined;
  const start = bytesHeader(parts[1]);
  const end = bytesHeader(parts[2]);
  const total = bytesHeader(parts[3]);
  if (start === undefined || end === undefined || start > end || (total !== undefined && end >= total)) return undefined;
  return { start, end, total };
}

async function smallPreviewSize(media: RemoteFile, signal: AbortSignal) {
  try {
    const response = await fetch(media.source.url, {
      ...publicAddress, method: "HEAD", mode: "cors", credentials: "omit", redirect: "error",
      referrerPolicy: "no-referrer", cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(3_000)]),
    });
    const encoding = response.headers.get("Content-Encoding");
    const etag = response.headers.get("ETag");
    if (response.status !== 200 || (encoding && encoding !== "identity") || (etag && media.etag && etag !== media.etag)) return;
    const size = bytesHeader(response.headers.get("Content-Length"));
    if (size && size <= previewLimit) return size;
  } catch {
    signal.throwIfAborted();
  }
}

async function openMedia(source: MediaSource, signal: AbortSignal, range?: string) {
  signal.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  let body: ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>> | undefined;

  async function withTimeout<T>(read: () => Promise<T>) {
    const timer = setTimeout(() => controller.abort(new DownloaderError("The media source stopped responding. Try again.", "source-unavailable")), 20_000);
    try { return await read(); }
    catch {
      controller.signal.throwIfAborted();
      throw new DownloaderError("Couldn’t reach this media source. The link must allow browser access (CORS) and open without redirects.", "source-unavailable");
    } finally {
      clearTimeout(timer);
    }
  }

  async function close() {
    signal.removeEventListener("abort", abort);
    controller.abort();
    if (body) {
      await body.cancel().catch(() => {});
      body.releaseLock();
      body = undefined;
    }
  }

  try {
    const response = await withTimeout(() => fetch(source.url, {
      ...publicAddress,
      mode: "cors",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      headers: range ? { Range: range } : undefined,
      signal: controller.signal,
    }));
    body = response.body?.getReader() as typeof body;
    if (response.status === 401 || response.status === 403) {
      throw new DownloaderError("The source denied access. Use a current link that you’re authorized to download.", "source-unavailable");
    }
    if (response.status === 404 || response.status === 410) throw new DownloaderError("This media link is missing or has expired.", "source-unavailable");
    if (!response.ok || !body) throw new DownloaderError("The source couldn’t provide the media. Try again or use another link.", "source-unavailable");
    const mime = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
    if (mime && !mediaTypes.has(mime)) throw new DownloaderError(unsupported, "unsupported-media");
    const rawRange = response.headers.get("Content-Range");
    const contentRange = rangeHeader(rawRange);
    if (rawRange && !contentRange) throw new DownloaderError(changed);
    const encoding = response.headers.get("Content-Encoding");
    const length = encoding && encoding !== "identity" ? undefined : bytesHeader(response.headers.get("Content-Length"));
    const size = response.status === 200 ? length : contentRange?.total;
    const reader = body;
    return {
      status: response.status, size, contentRange, disposition: response.headers.get("Content-Disposition"),
      etag: response.headers.get("ETag") ?? undefined,
      read: () => withTimeout(() => reader.read()),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

type Transfer = Awaited<ReturnType<typeof openMedia>>;

async function readPrefix(transfer: Transfer) {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let read = 0;
  let done = false;
  while (read < probeBytes) {
    const item = await transfer.read();
    if (item.done) { done = true; break; }
    chunks.push(item.value);
    read += item.value.byteLength;
  }
  const prefix = new Uint8Array(Math.min(read, probeBytes));
  let offset = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, prefix.length - offset);
    prefix.set(part, offset);
    offset += part.byteLength;
  }
  return { prefix, chunks, read, done };
}

function assertSameSource(transfer: Transfer, media: Pick<RemoteFile, "size" | "etag">) {
  if ((transfer.etag && media.etag && transfer.etag !== media.etag)
    || (transfer.size !== undefined && media.size !== undefined && transfer.size !== media.size)) {
    throw new DownloaderError(changed);
  }
}

export async function readMediaRange(media: Pick<RemoteFile, "source" | "etag"> & { size: number }, offset: number, length: number, signal: AbortSignal) {
  const end = Math.min(media.size, offset + length) - 1;
  if (end < offset) return new Uint8Array(0);
  const transfer = await openMedia(media.source, signal, "bytes=" + offset + "-" + end);
  try {
    const range = transfer.contentRange;
    if (transfer.status !== 206 || range?.start !== offset || range.end !== end || range.total !== media.size) {
      throw new DownloaderError("The source doesn’t allow reading media metadata in ranges.");
    }
    assertSameSource(transfer, media);
    const data = new Uint8Array(end - offset + 1);
    let received = 0;
    for (;;) {
      const entry = await transfer.read();
      if (entry.done) break;
      if (received + entry.value.byteLength > data.byteLength) throw new DownloaderError(changed);
      data.set(entry.value, received);
      received += entry.value.byteLength;
    }
    if (received !== data.byteLength) throw new DownloaderError(changed);
    return data;
  } finally {
    await transfer.close();
  }
}

async function identify(prefix: Uint8Array, name: string, size: number | undefined,
  readMore?: (offset: number, length: number) => Promise<Uint8Array>) {
  try {
    const detected = await detectMedia({
      name, size: size ?? Number.MAX_SAFE_INTEGER,
      read: (offset, length) => offset + length <= prefix.length || offset === 0
        ? Promise.resolve(prefix.subarray(offset, offset + length))
        : readMore?.(offset, length) ?? Promise.resolve(new Uint8Array(0)),
    });
    if (detected.kind !== "image" && remoteFormats.includes(detected.format as RemoteFormat)) {
      return { kind: detected.kind, format: detected.format as RemoteFormat };
    }
  } catch (error) {
    if (error instanceof DownloaderError || (error instanceof DOMException && error.name === "AbortError")) throw error;
  }
  throw new DownloaderError(unsupported, "unsupported-media");
}

async function consume(
  transfer: Transfer, initial: Awaited<ReturnType<typeof readPrefix>>,
  expected: number | undefined, limit: number, write: WriteChunk, onProgress: Progress, signal: AbortSignal,
) {
  let received = 0;
  async function accept(chunk: Uint8Array<ArrayBuffer>) {
    signal.throwIfAborted();
    received += chunk.byteLength;
    assertTransferSize(received, limit);
    if (expected !== undefined && received > expected) throw new DownloaderError(changed);
    await write(chunk);
    onProgress(received, expected);
  }
  for (const chunk of initial.chunks) await accept(chunk);
  if (!initial.done) {
    for (;;) {
      const item = await transfer.read();
      if (item.done) break;
      await accept(item.value);
    }
  }
  signal.throwIfAborted();
  if (received === 0 || (expected !== undefined && received !== expected)) throw new DownloaderError(changed);
}

export function assertTransferSize(bytes: number, limit: number) {
  if (bytes <= limit) return;
  if (limit === bufferedDownloadLimit) throw new DownloaderError("This browser can prepare files up to 64 MB. Use a browser with direct-to-disk saving for this file.", "download-unsupported");
  if (limit === streamedDownloadLimit) throw new DownloaderError("Direct downloads support files up to 2 GB.", "download-unsupported");
  throw new DownloaderError("This file exceeds the size limit for this operation.");
}

export const directMediaAdapter: SourceAdapter = {
  async analyze(source, signal) {
    const transfer = await openMedia(source, signal, "bytes=0-" + (probeBytes - 1));
    try {
      const range = transfer.contentRange;
      if ((transfer.status !== 200 && transfer.status !== 206)
        || (range && (range.start !== 0 || range.end >= probeBytes))) throw new DownloaderError(changed);
      if (transfer.size !== undefined) assertTransferSize(transfer.size, streamedDownloadLimit);
      const initial = await readPrefix(transfer);
      if (range && initial.read !== range.end + 1) throw new DownloaderError(changed);
      const full = transfer.status === 200 || (range?.total !== undefined && range.total === range.end + 1);
      const size = transfer.size ?? (full && initial.done ? initial.read : undefined);
      const name = mediaFilename(source, transfer.disposition);
      const { format, kind } = await identify(initial.prefix, name ?? "", size, range?.total !== undefined
        ? (offset, length) => readMediaRange({ source, size: range.total!, etag: transfer.etag }, offset, length, signal)
        : undefined);
      const media = {
        source, filename: mediaFilename(source, transfer.disposition, format) ?? "media." + format.toLowerCase(),
        filenameKnown: Boolean(name), kind, format, size, etag: transfer.etag,
      };
      if (size !== undefined && size <= previewLimit) {
        const chunks: Uint8Array<ArrayBuffer>[] = [];
        if (full) await consume(transfer, initial, size, previewLimit, async (part) => { chunks.push(part); }, () => {}, signal);
        else {
          await transfer.close();
          await this.transfer(media, previewLimit, async (part) => { chunks.push(part); }, () => {}, signal);
        }
        return { media, preview: new Blob(chunks) };
      }
      if (size === undefined && transfer.status === 206) {
        await transfer.close();
        const previewSize = await smallPreviewSize(media, signal);
        if (previewSize !== undefined) {
          const sizedMedia = { ...media, size: previewSize };
          const chunks: Uint8Array<ArrayBuffer>[] = [];
          try {
            await this.transfer(sizedMedia, previewLimit, async (part) => { chunks.push(part); }, () => {}, signal);
            return { media: sizedMedia, preview: new Blob(chunks) };
          } catch {
            signal.throwIfAborted();
          }
        }
      }
      return {
        media,
        rangeProbe: range?.total !== undefined ? { media: { ...media, size: range.total }, prefix: initial.prefix } : undefined,
      };
    } finally {
      await transfer.close();
    }
  },

  async transfer(media, limit, write, onProgress, signal) {
    if (media.size !== undefined) assertTransferSize(media.size, limit);
    const transfer = await openMedia(media.source, signal);
    try {
      if (transfer.status !== 200) throw new DownloaderError(changed);
      assertSameSource(transfer, media);
      if (transfer.size !== undefined) assertTransferSize(transfer.size, limit);
      const initial = await readPrefix(transfer);
      const knownSize = transfer.size ?? media.size ?? (initial.done ? initial.read : undefined);
      const detected = await identify(initial.prefix, media.filename, knownSize, knownSize !== undefined
        ? (offset, length) => readMediaRange({ ...media, size: knownSize }, offset, length, signal)
        : undefined);
      if (detected.format !== media.format) throw new DownloaderError(changed);
      await consume(transfer, initial, transfer.size ?? media.size, limit, write, onProgress, signal);
    } finally {
      await transfer.close();
    }
  },
};
