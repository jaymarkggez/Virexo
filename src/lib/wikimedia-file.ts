import { validateMediaSource, type PublicMediaFile, type RemoteFormat } from "./download-source.ts";
import { readPublicResponse, textField } from "./platform-preview.ts";

const videoMimeTypes = new Map<string, RemoteFormat>([["video/mp4", "MP4"], ["video/webm", "WebM"], ["video/quicktime", "MOV"]]);
type CommonsFile = {
  url?: unknown;
  mime?: unknown;
  size?: unknown;
  width?: unknown;
  height?: unknown;
  duration?: unknown;
  thumburl?: unknown;
  extmetadata?: Partial<Record<"LicenseShortName" | "LicenseUrl" | "Artist", { value?: unknown }>>;
};

export function commonsFileTitle(title: string) {
  if (!/^File:[^|#?<>\[\]{}\u0000-\u001f\u007f\\]{1,250}\.(?:mp4|webm|mov)$/i.test(title)) return;
  return "File:" + title.slice(5).replaceAll("_", " ");
}

function commonsAsset(input: unknown, hosts: readonly string[], prefix: string) {
  if (typeof input !== "string") return;
  try {
    const source = validateMediaSource(input);
    if (hosts.includes(source.hostname) && new URL(source.url).pathname.startsWith(prefix)) return source;
  } catch { /* Ignore malformed asset URLs. */ }
}

function permittedLicense(file: CommonsFile): PublicMediaFile["license"] {
  const label = textField(file.extmetadata?.LicenseShortName?.value, 60);
  if (!label) return;
  const link = file.extmetadata?.LicenseUrl?.value;
  if (typeof link !== "string" || !link.trim()) {
    if (/^Public domain$/i.test(label)) return { label };
    return;
  }
  try {
    const url = new URL(link);
    if (!["http:", "https:"].includes(url.protocol) || url.hostname !== "creativecommons.org"
      || url.port || url.username || url.password) return;
    const cc = /^CC (BY(?:-SA)?) (\d+\.\d+)(?: [a-z]{2,8})?$/i.exec(label);
    const permitted = /^CC0(?: 1\.0)?$/i.test(label) && url.pathname.startsWith("/publicdomain/zero/1.0/")
      || /^Public domain$/i.test(label) && url.pathname.startsWith("/publicdomain/mark/1.0/")
      || cc && url.pathname.startsWith("/licenses/" + cc[1].toLowerCase() + "/" + cc[2] + "/");
    if (permitted) return { label, url: "https://creativecommons.org" + url.pathname };
  } catch { /* Ignore malformed license URLs. */ }
}

function positiveNumber(value: unknown, integer = false) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && (!integer || Number.isSafeInteger(value))
    ? value : undefined;
}

async function thumbnail(input: unknown, signal: AbortSignal) {
  const source = commonsAsset(input, ["thumb.wikimedia.org", "upload.wikimedia.org"], "/wikipedia/commons/thumb/");
  if (!source) return;
  try {
    return await readPublicResponse(new URL(source.url), 768 * 1024, ["image/jpeg", "image/png", "image/webp"], signal);
  } catch { /* A missing thumbnail doesn't prevent a verified download. */ }
}

export async function getWikimediaFile(title: string, signal: AbortSignal): Promise<PublicMediaFile | undefined> {
  const fileTitle = commonsFileTitle(title);
  if (!fileTitle) return;
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", origin: "*", titles: fileTitle,
    prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "480", iiextmetadatafilter: "LicenseShortName|LicenseUrl|Artist",
  }).toString();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(8_000)]);
  const response = await readPublicResponse(url, 128 * 1024, ["application/json"], deadline);
  if (!response) throw new Error("Wikimedia Commons file information is unavailable.");
  const data = JSON.parse(await response.text());
  const pages = data?.query?.pages;
  if (!Array.isArray(pages)) return;
  const page = pages[0];
  if (page?.ns !== 6 || page.imagerepository !== "local" || !Array.isArray(page.imageinfo)) return;
  const file: CommonsFile | undefined = page.imageinfo[0];
  if (!file || typeof file.mime !== "string" || typeof page.title !== "string") return;
  const format = videoMimeTypes.get(file.mime);
  const license = permittedLicense(file);
  const source = commonsAsset(file.url, ["upload.wikimedia.org"], "/wikipedia/commons/");
  const name = textField(commonsFileTitle(page.title)?.slice(5).replace(/\.[a-z0-9]+$/i, ""), 240);
  if (!format || !license || !source || !name) return;
  const author = textField(file.extmetadata?.Artist?.value, 160);
  const poster = await thumbnail(file.thumburl, AbortSignal.any([deadline, AbortSignal.timeout(3_000)]));
  signal.throwIfAborted();
  return {
    source, format, license, title: name, thumbnail: poster,
    creator: author && !/[<>]/.test(author) ? author : undefined,
    width: positiveNumber(file.width, true), height: positiveNumber(file.height, true),
    duration: positiveNumber(file.duration), size: positiveNumber(file.size, true),
  };
}

