const previewProviders = {
  youtube: {
    name: "YouTube", endpoint: "https://www.youtube.com/oembed", thumbnailHost: "i.ytimg.com",
    videoUrl: "https://www.youtube.com/watch?v=", id: /^[\w-]{11}$/,
  },
  vimeo: {
    name: "Vimeo", endpoint: "https://vimeo.com/api/oembed.json", thumbnailHost: "i.vimeocdn.com",
    videoUrl: "https://vimeo.com/", id: /^\d{1,20}$/,
  },
} as const;

export type PreviewProvider = keyof typeof previewProviders;
export type PlatformPreview = { title: string; creator?: string; duration?: number; thumbnail?: Blob };

export async function readPublicResponse(url: URL, limit: number, contentTypes: readonly string[], signal: AbortSignal) {
  const response = await fetch(url, {
    mode: "cors", redirect: "error", credentials: "omit", referrerPolicy: "no-referrer", signal,
  });
  return readLimitedResponse(response, limit, contentTypes, signal);
}

export async function readLimitedResponse(response: Response, limit: number, contentTypes: readonly string[], signal: AbortSignal) {
  const mediaType = response.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (!response.ok || !response.body || !mediaType || !contentTypes.includes(mediaType)
    || Number(response.headers.get("Content-Length")) > limit) {
    await response.body?.cancel().catch(() => {});
    return;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > limit) return;
      chunks.push(next.value);
    }
    return new Blob(chunks, { type: mediaType });
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function textField(value: unknown, limit: number) {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ").trim().slice(0, limit)
    : undefined;
}

export async function getPlatformPreview(provider: PreviewProvider, id: string, signal: AbortSignal): Promise<PlatformPreview | undefined> {
  const config = previewProviders[provider];
  if (!config.id.test(id)) return;
  signal.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => controller.abort(), 7_000);
  const deadline = controller.signal;
  const endpoint = new URL(config.endpoint);
  endpoint.searchParams.set("url", config.videoUrl + id);
  if (provider === "youtube") endpoint.searchParams.set("format", "json");
  let preview: PlatformPreview | undefined;
  try {
    const response = await readPublicResponse(endpoint, 64 * 1024, ["application/json", "application/json+oembed"], deadline);
    if (!response) return;
    const data = JSON.parse(await response.text()) as Record<string, unknown> | null;
    if (data?.type !== "video" || data.provider_name !== config.name) return;
    const title = textField(data.title, 240);
    if (!title) return;
    preview = { title, creator: textField(data.author_name, 120) };
    if (typeof data.duration === "number" && Number.isFinite(data.duration) && data.duration > 0) preview.duration = data.duration;

    if (typeof data.thumbnail_url === "string") {
      const thumbnail = new URL(data.thumbnail_url);
      if (thumbnail.protocol === "https:" && thumbnail.hostname === config.thumbnailHost
        && !thumbnail.username && !thumbnail.password && !thumbnail.port) {
        preview.thumbnail = await readPublicResponse(thumbnail, 768 * 1024, ["image/jpeg", "image/png", "image/webp"], deadline);
      }
    }
    return preview;
  } catch {
    signal.throwIfAborted();
    return preview;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
