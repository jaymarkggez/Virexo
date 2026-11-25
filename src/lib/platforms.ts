import { validateMediaSource, type MediaSource, type PublicMediaFile } from "./download-source.ts";
import type { PreviewProvider } from "./platform-preview.ts";
import { commonsFileTitle, getWikimediaFile } from "./wikimedia-file.ts";

type PlatformTarget = {
  label: string;
  url: string;
  publicVideoId?: string;
  vimeoVideoId?: string;
  publicFileId?: string;
};

export type PlatformAdapter = {
  name: string;
  domains: readonly string[];
  directDomains?: readonly string[];
  linkHint: string;
  instructions: string;
  help?: { label: string; url: string };
  downloadShortcut?: { label: string; hint: string; url?: string };
  viewLabel?: string;
  preview?: PreviewProvider;
  accountDownload?: "vimeo";
  unavailableMessage?: string;
  resolvePublicFile?: (id: string, signal: AbortSignal) => Promise<PublicMediaFile | undefined>;
  match: (url: URL) => PlatformTarget | undefined;
};

export type PlatformDetection = { kind: "platform"; source: MediaSource; platform: PlatformAdapter; target?: PlatformTarget };
export type FileDetection = { kind: "direct" | "unknown"; source: MediaSource; platform?: PlatformAdapter };
export type SourceDetection = PlatformDetection | FileDetection;

const mediaPath = /\.(?:mp4|webm|mov|mp3|wav|aac|m4a)$/i;
const youtubeId = /^[\w-]{11}$/;
const videoNumber = /^\d{1,20}$/;

function external(url: URL, label: string): PlatformTarget {
  return { label, url: url.href };
}

function hostIs(hostname: string, domain: string) {
  return hostname === domain || hostname.endsWith("." + domain);
}

export const platformAdapters: readonly PlatformAdapter[] = [
  {
    name: "YouTube",
    domains: ["youtube.com", "youtu.be", "youtube-nocookie.com", "googlevideo.com"],
    linkHint: "Use a YouTube watch, Shorts, share, embed, or live video link.",
    instructions: "For your own upload, open YouTube Studio, go to Content, then open the video’s menu and choose Download. For other YouTube videos, Virexo can display a preview when available and open the video on YouTube.",
    downloadShortcut: { label: "Download in YouTube Studio", hint: "For videos you uploaded.", url: "https://studio.youtube.com/" },
    viewLabel: "Open video",
    help: { label: "YouTube Studio download help", url: "https://support.google.com/youtube/answer/56100" },
    preview: "youtube",
    unavailableMessage: "Virexo can’t download MP4s directly from YouTube video links.",
    match(url) {
      const path = url.pathname.replace(/\/$/, "");
      const host = url.hostname;
      const match = host === "youtu.be" ? /^\/([\w-]+)$/.exec(path)
        : hostIs(host, "youtube.com") ? /^\/(?:shorts|embed|live)\/([\w-]+)$/.exec(path)
        : hostIs(host, "youtube-nocookie.com") ? /^\/embed\/([\w-]+)$/.exec(path) : null;
      if (hostIs(host, "youtube.com") && /^\/(?:@[\w.%-]+|channel\/[\w-]+)\/live$/.test(path)) return external(url, "Channel live page");
      const id = hostIs(host, "youtube.com") && path === "/watch" ? url.searchParams.get("v") : match?.[1];
      if (!id || !youtubeId.test(id)) return;
      const target = new URL("https://www.youtube.com/watch");
      target.searchParams.set("v", id);
      const timestamp = url.searchParams.get("t") ?? url.searchParams.get("start");
      if (timestamp && /^(?:\d{1,8}s?|\d{1,4}h(?:\d{1,2}m)?(?:\d{1,2}s)?|\d{1,4}m(?:\d{1,2}s)?)$/.test(timestamp)) {
        target.searchParams.set("t", timestamp);
      }
      return { label: path.startsWith("/shorts/") ? "Short" : path.startsWith("/live/") ? "Live video" : "Video",
        url: target.href, publicVideoId: id };
    },
  },
  {
    name: "Facebook",
    unavailableMessage: "Facebook post links don’t provide a supported download in Virexo. Use Facebook’s export for your own uploads.",
    domains: ["facebook.com", "fb.watch", "fbcdn.net"],
    directDomains: ["fbcdn.net"],
    linkHint: "Use a Facebook Watch, video, Reel, or video share link.",
    instructions: "Open this video or Reel on Facebook and check the options available to your account. Use Facebook’s information export for media you posted yourself.",
    downloadShortcut: { label: "Export Facebook uploads", hint: "For your own uploads in Meta Accounts Center.", url: "https://accountscenter.facebook.com/info_and_permissions/dyi/" },
    help: { label: "Export your Facebook information", url: "https://www.facebook.com/help/212802592074644" },
    match(url) {
      const path = url.pathname.replace(/\/$/, "");
      if (url.hostname === "fb.watch" && /^\/[\w-]+$/.test(path)) return external(url, "Shared video");
      if (!hostIs(url.hostname, "facebook.com")) return;
      if (/^\/(?:watch(?:\/live)?|video\.php)$/.test(path) && videoNumber.test(url.searchParams.get("v") ?? "")) return external(url, "Video");
      if (/^\/reels?\/\d+$/.test(path)) return external(url, "Reel");
      if (/^\/(?:[\w.%-]+\/)?videos\/(?:[\w.%-]+\/)?\d+(?:\/[^/]+)?$/.test(path)) return external(url, "Video");
      if (/^\/share\/[vr]\/[\w-]+$/.test(path)) return external(url, "Shared video");
    },
  },
  {
    name: "Instagram",
    unavailableMessage: "Instagram post links don’t provide a supported download in Virexo. Use Instagram’s export for your own uploads.",
    domains: ["instagram.com", "cdninstagram.com"],
    directDomains: ["cdninstagram.com"],
    linkHint: "Copy the link to an individual Instagram Reel or post.",
    instructions: "Open the Reel or post in Instagram and use any download option available there. For your own posts, you can request an export from Accounts Center.",
    downloadShortcut: { label: "Export Instagram uploads", hint: "For your own uploads in Meta Accounts Center.", url: "https://accountscenter.instagram.com/info_and_permissions/dyi/" },
    help: { label: "Export your Instagram information", url: "https://help.instagram.com/181231772500920" },
    match(url) {
      if (!hostIs(url.hostname, "instagram.com")) return;
      const post = /^\/(?:[\w.]+\/)?(p|reels?|tv)\/[\w-]+(?:\/embed(?:\/captioned)?)?\/?$/.exec(url.pathname);
      if (post) return external(url, post[1].startsWith("reel") ? "Reel" : "Post");
      if (/^\/share\/(?:reel\/|p\/)?[\w-]+\/?$/.test(url.pathname)) return external(url, "Shared post");
    },
  },
  {
    name: "TikTok",
    domains: ["tiktok.com"],
    linkHint: "Use a TikTok video, player, or share link.",
    instructions: "In the TikTok app, open the video and choose Share, then Save video if the creator has enabled downloads.",
    downloadShortcut: { label: "Download options on TikTok", hint: "In the TikTok app, choose Share → Save video if enabled." },
    help: { label: "TikTok download help", url: "https://support.tiktok.com/en/using-tiktok/exploring-videos/video-downloads" },
    match(url) {
      if (["vm.tiktok.com", "vt.tiktok.com"].includes(url.hostname) && /^\/[\w-]+\/?$/.test(url.pathname)) return external(url, "Shared video");
      if (/^\/(?:@[\w.%-]+\/video|embed\/v2|player\/v1)\/\d+\/?$/.test(url.pathname)) return external(url, "Video");
      if (/^\/t\/[\w-]+\/?$/.test(url.pathname)) return external(url, "Shared video");
    },
  },
  {
    name: "X (Twitter)",
    domains: ["x.com", "twitter.com", "video.twimg.com"],
    directDomains: ["video.twimg.com"],
    linkHint: "Copy the link to an individual X post or broadcast.",
    instructions: "Open the post in X and use Download video if it’s available in the video menu. Availability depends on the account and the creator’s settings.",
    downloadShortcut: { label: "Download options on X", hint: "Look for Download video in the video menu." },
    help: { label: "X video download help", url: "https://help.x.com/en/using-x/x-videos" },
    match(url) {
      if (/^\/i\/broadcasts\/[\w-]+\/?$/.test(url.pathname)) return external(url, "Broadcast");
      if (/^\/(?:[\w]+|i\/web)\/status\/\d+(?:\/video\/\d+)?\/?$/.test(url.pathname)) return external(url, "Post");
    },
  },
  {
    name: "Reddit",
    domains: ["reddit.com", "redd.it"],
    directDomains: ["v.redd.it"],
    linkHint: "Use the link to an individual Reddit post, share link, or supported media file.",
    instructions: "Open the post to identify the original video source. If the uploader offers a direct file you’re authorized to save, paste that file link into Virexo.",
    match(url) {
      if (url.hostname === "v.redd.it" && /^\/[a-z\d]+\/?$/i.test(url.pathname)) return external(url, "Hosted video");
      if (url.hostname === "redd.it" && /^\/[a-z\d]+\/?$/i.test(url.pathname)) return external(url, "Shared post");
      if (!hostIs(url.hostname, "reddit.com")) return;
      if (/^\/(?:r\/[\w-]+\/|user\/[\w-]+\/)?comments\/[a-z\d]+(?:\/.*)?$/i.test(url.pathname)) return external(url, "Post");
      if (/^\/r\/[\w-]+\/s\/[\w-]+\/?$/.test(url.pathname)) return external(url, "Shared post");
    },
  },
  {
    name: "Vimeo",
    domains: ["vimeo.com", "vimeocdn.com"],
    directDomains: ["player.vimeo.com", "vimeocdn.com"],
    linkHint: "Use a Vimeo video page or player link.",
    instructions: "Open the Vimeo video page and use its Download menu if the owner has enabled it. Sign in to Vimeo if the selected file requires an account.",
    downloadShortcut: { label: "Download options on Vimeo", hint: "Look for Download below the video if the owner enabled it." },
    help: { label: "Vimeo download help", url: "https://help.vimeo.com/hc/en-us/articles/12426502581265-How-to-download-a-video-on-Vimeo" },
    preview: "vimeo",
    accountDownload: "vimeo",
    match(url) {
      const path = url.pathname.replace(/\/$/, "");
      const ordinary = /^\/(\d+)(?:\/([\w-]+))?$/.exec(path);
      const player = url.hostname === "player.vimeo.com" ? /^\/video\/(\d+)$/.exec(path) : null;
      if (hostIs(url.hostname, "vimeo.com") && /^\/ondemand\/[\w-]+(?:\/\d+)?$/.test(path)) return external(url, "On Demand video");
      const collection = /^\/(?:channels\/[\w-]+|groups\/[\w-]+\/videos|album\/\d+\/video|showcase\/\d+\/video)\/(\d+)$/.exec(path);
      const id = ordinary?.[1] ?? player?.[1] ?? collection?.[1];
      if (!id || !videoNumber.test(id) || !hostIs(url.hostname, "vimeo.com")) return;
      const hash = ordinary?.[2] ?? url.searchParams.get("h");
      const target = player && (!hash || /^[a-z\d]{1,64}$/i.test(hash))
        ? "https://vimeo.com/" + id + (hash ? "/" + hash : "") : url.href;
      return { label: "Video", url: target, publicVideoId: hash == null ? id : undefined, vimeoVideoId: id };
    },
  },
  {
    name: "Twitch",
    domains: ["twitch.tv"],
    directDomains: ["clips-media-assets2.twitch.tv"],
    linkHint: "Use a Twitch clip or a saved video link.",
    instructions: "For videos you manage, use Twitch Video Producer. For clips you manage, check the download option in Clips Manager.",
    downloadShortcut: { label: "Download in Twitch Creator Dashboard", hint: "For videos and clips you manage.", url: "https://dashboard.twitch.tv/" },
    help: { label: "Twitch video help", url: "https://help.twitch.tv/s/article/video-on-demand?language=en_US" },
    match(url) {
      const host = url.hostname;
      if (host === "clips.twitch.tv") {
        const slug = url.pathname === "/embed" ? url.searchParams.get("clip") : /^\/([\w-]+)\/?$/.exec(url.pathname)?.[1];
        if (slug && /^[\w-]{1,128}$/.test(slug) && !["embed", "create"].includes(slug)) {
          return { label: "Clip", url: "https://clips.twitch.tv/" + slug };
        }
      }
      if (host === "player.twitch.tv") {
        const id = url.searchParams.get("video")?.replace(/^v/, "");
        if (id && videoNumber.test(id)) return { label: "Saved video", url: "https://www.twitch.tv/videos/" + id };
      }
      if (/^\/[\w]+\/clip\/[\w-]+\/?$/.test(url.pathname)) return external(url, "Clip");
      if (/^\/videos\/\d+\/?$/.test(url.pathname)) return external(url, "Saved video");
    },
  },
  {
    name: "Dailymotion",
    domains: ["dailymotion.com", "dai.ly"],
    linkHint: "Use a Dailymotion video, embed, or dai.ly share link.",
    instructions: "For videos in your own Dailymotion catalog, go to Media → Videos in Dailymotion Studio and use Download in the video’s menu.",
    downloadShortcut: { label: "Download in Dailymotion Studio", hint: "For videos in your own catalog.", url: "https://www.dailymotion.com/partner" },
    help: { label: "Download your Dailymotion videos", url: "https://faq.dailymotion.com/hc/en-us/articles/115009096528-Download-videos" },
    match(url) {
      const match = url.hostname === "dai.ly" ? /^\/([a-z\d]+)\/?$/i.exec(url.pathname)
        : /^\/(?:embed\/)?video\/([a-z\d]+)(?:_[\w-]+)?\/?$/i.exec(url.pathname);
      if (match) return { label: "Video", url: "https://www.dailymotion.com/video/" + match[1] };
    },
  },
  {
    name: "Pinterest",
    domains: ["pinterest.com", "pin.it", "pinimg.com"],
    directDomains: ["pinimg.com"],
    linkHint: "Copy the link to an individual Pin or use its pin.it link.",
    instructions: "Open the Pin in Pinterest to see which actions the creator has enabled. You can also use the original file or an authorized link supplied by the creator.",
    downloadShortcut: { label: "Download options on Pinterest", hint: "Check the Pin for a download option." },
    help: { label: "Pinterest video Pin permissions", url: "https://help.pinterest.com/en/article/create-a-pin-from-an-image-or-video" },
    match(url) {
      if (url.hostname === "pin.it" && /^\/[\w-]+\/?$/.test(url.pathname)) return external(url, "Shared Pin");
      if (hostIs(url.hostname, "pinterest.com") && /^\/pin\/(?:[\w-]+--)?\d+\/?$/.test(url.pathname)) return external(url, "Pin");
    },
  },
  {
    name: "Wikimedia Commons",
    domains: ["commons.wikimedia.org", "upload.wikimedia.org"],
    directDomains: ["upload.wikimedia.org"],
    linkHint: "Use a Wikimedia Commons file page for an MP4, WebM, or MOV video.",
    instructions: "Open the original file page for the license and available downloads.",
    help: { label: "Wikimedia Commons reuse guide", url: "https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia" },
    resolvePublicFile: getWikimediaFile,
    match(url) {
      if (url.hostname !== "commons.wikimedia.org") return;
      let title: string;
      try {
        if (url.pathname.startsWith("/wiki/")) title = decodeURIComponent(url.pathname.slice(6));
        else if (url.pathname === "/w/index.php") title = url.searchParams.get("title") ?? "";
        else return;
      } catch { return; }
      const id = commonsFileTitle(title);
      if (id) return {
        label: "Video file", url: "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(id.slice(5).replaceAll(" ", "_")),
        publicFileId: id,
      };
    },
  },
  {
    name: "LinkedIn",
    domains: ["linkedin.com", "licdn.com"],
    directDomains: ["licdn.com"],
    linkHint: "Use the link to an individual LinkedIn post or video update.",
    instructions: "Open the post to see who shared it. Ask the creator for an authorized copy, or use your original media if you published the video.",
    match(url) {
      let path: string;
      try { path = decodeURIComponent(url.pathname); } catch { return; }
      if (!hostIs(url.hostname, "linkedin.com")) return;
      if (/^\/posts\/[\p{L}\p{N}_.%~-]+\/?$/u.test(path)) return external(url, "Post");
      if (/^\/(?:feed\/update|video\/live)\/urn:li:(?:activity|ugcPost|share):\d+\/?$/.test(path)) return external(url, "Post");
    },
  },
];

export function detectSource(input: string): SourceDetection {
  const trimmed = input.trim();
  const value = /^(?:[a-z\d-]+\.)+[a-z\d-]+(?:[/?#]|$)/i.test(trimmed) ? "https://" + trimmed : trimmed;
  const source = validateMediaSource(value);
  const url = new URL(source.url);
  const platform = platformAdapters.find(({ domains }) => domains.some((domain) => hostIs(source.hostname, domain)));
  const looksLikeFile = mediaPath.test(url.pathname.replace(/%2e/gi, "."));
  if (platform) {
    if (looksLikeFile && platform.directDomains?.some((domain) => hostIs(source.hostname, domain))) {
      return { kind: "direct", source, platform };
    }
    return { kind: "platform", source, platform, target: platform.match(url) };
  }
  return { kind: looksLikeFile ? "direct" : "unknown", source };
}
