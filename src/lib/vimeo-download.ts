import { readLimitedResponse, textField } from "./platform-preview.ts";

export type VimeoVariant = {
  link: string;
  expires: number;
  width: number;
  height: number;
  size?: number;
  codec?: string;
};

export type VimeoDownloadInfo = {
  title?: string;
  duration?: number;
  variants: VimeoVariant[];
};

function positiveInteger(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function officialDownloadLink(link: unknown): link is string {
  if (typeof link !== "string" || !/^https:\/\//i.test(link) || link.length > 16_384 || /[\u0000-\u0020\u007f\\]/.test(link)) return false;
  try {
    const url = new URL(link);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash
      && ["vimeo.com", "vimeocdn.com"].some((domain) => url.hostname === domain || url.hostname.endsWith("." + domain));
  } catch {
    return false;
  }
}

function getVariants(value: unknown) {
  if (!Array.isArray(value)) return [];
  const variants: VimeoVariant[] = [];
  const seen = new Set<string>();
  const now = Date.now();
  for (const file of value) {
    if (!file || file.type !== "video/mp4" || !officialDownloadLink(file.link) || seen.has(file.link)) continue;
    const width = positiveInteger(file.width);
    const height = positiveInteger(file.height);
    const expires = typeof file.expires === "string" ? Date.parse(file.expires) : NaN;
    if (!width || !height || !(expires > now)) continue;
    seen.add(file.link);
    variants.push({ link: file.link, expires, width, height, size: positiveInteger(file.size), codec: textField(file.codec, 20) });
  }
  return variants.sort((a, b) => b.height - a.height || b.width - a.width || (b.size ?? 0) - (a.size ?? 0));
}

export async function getVimeoDownloads(id: string, token: string, signal: AbortSignal): Promise<VimeoDownloadInfo> {
  if (!/^\d{1,20}$/.test(id)) throw new Error("This Vimeo video link is unsupported.");
  if (!/^[A-Za-z0-9._~+/-]{1,512}={0,2}$/.test(token)) throw new Error("Enter a valid Vimeo access token.");
  const endpoint = new URL("https://api.vimeo.com/videos/" + id);
  endpoint.searchParams.set("fields", "name,duration,download");
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(8_000)]);
  let response: Response;
  try {
    response = await fetch(endpoint, {
      headers: { Accept: "application/vnd.vimeo.*+json;version=3.4", Authorization: "Bearer " + token },
      credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-store", signal: deadline,
    });
  } catch {
    signal.throwIfAborted();
    throw new Error("Vimeo couldn’t be reached. Try again.");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    if (response.status === 401) throw new Error("Vimeo rejected the access token. Check it and try again.");
    if (response.status === 403 || response.status === 404) {
      throw new Error("Vimeo didn’t grant this account access to the video. Check your video access and token scopes.");
    }
    throw new Error("Vimeo couldn’t provide the download options. Try again.");
  }
  try {
    const body = await readLimitedResponse(response, 128 * 1024,
      ["application/json", "application/vnd.vimeo.video+json"], deadline);
    if (!body) throw new Error();
    const data = JSON.parse(await body.text()) as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    return {
      title: textField(data.name, 240),
      duration: typeof data.duration === "number" && Number.isFinite(data.duration) && data.duration > 0 ? data.duration : undefined,
      variants: getVariants(data.download),
    };
  } catch {
    signal.throwIfAborted();
    throw new Error("Vimeo returned unreadable download options. Try again.");
  }
}

