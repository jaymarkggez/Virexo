import assert from "node:assert/strict";
import { test } from "node:test";
import { getPlatformPreview } from "../src/lib/platform-preview.ts";
import { detectSource, platformAdapters } from "../src/lib/platforms.ts";
import { getVimeoDownloads } from "../src/lib/vimeo-download.ts";
import { getWikimediaFile } from "../src/lib/wikimedia-file.ts";
import { sourceRegistry } from "../src/lib/source-registry.ts";

function platform(value: string) {
  const detected = detectSource(value);
  assert.equal(detected.kind, "platform", value);
  return detected;
}

test("recognizes supported link forms for every built-in platform", () => {
  const examples: Record<string, string[]> = {
    YouTube: [
      "www.youtube.com/watch?v=jNQXAC9IVRw",
      "https://m.youtube.com/shorts/jNQXAC9IVRw",
      "https://youtu.be/jNQXAC9IVRw",
      "https://www.youtube-nocookie.com/embed/jNQXAC9IVRw",
      "https://youtube.com/live/jNQXAC9IVRw",
      "https://youtube.com/@example/live",
    ],
    Facebook: [
      "https://www.facebook.com/watch/?v=12345678",
      "https://www.facebook.com/example/videos/987654321/",
      "https://www.facebook.com/reel/987654321",
      "https://fb.watch/example_1/",
      "https://www.facebook.com/share/r/example_1/",
    ],
    Instagram: [
      "https://www.instagram.com/reel/C0Example-1/",
      "https://instagram.com/p/C0Example-1/",
      "https://instagram.com/share/reel/ExampleCode",
    ],
    TikTok: [
      "https://www.tiktok.com/@example/video/12345678901234567",
      "https://vm.tiktok.com/ZExample/",
      "https://www.tiktok.com/player/v1/12345678901234567",
    ],
    "X (Twitter)": [
      "https://x.com/example/status/123456789/video/1",
      "https://twitter.com/i/web/status/123456789",
    ],
    Reddit: [
      "https://www.reddit.com/r/videos/comments/abc123/example_video/",
      "https://redd.it/abc123",
      "https://v.redd.it/abc123",
      "https://www.reddit.com/r/videos/s/abc123",
    ],
    Vimeo: [
      "https://vimeo.com/76979871",
      "https://player.vimeo.com/video/76979871",
      "https://vimeo.com/channels/staffpicks/76979871",
      "https://vimeo.com/ondemand/example/12345",
    ],
    Twitch: [
      "https://clips.twitch.tv/AClip-123",
      "https://www.twitch.tv/example/clip/AClip-123",
      "https://www.twitch.tv/videos/12345",
      "https://player.twitch.tv/?video=v12345",
    ],
    Dailymotion: ["https://www.dailymotion.com/video/x84sh87", "https://dai.ly/x84sh87"],
    Pinterest: ["https://www.pinterest.com/pin/video--123456/", "https://pin.it/ExAmPle"],
    "Wikimedia Commons": ["https://commons.wikimedia.org/wiki/File:Pale_Pink_Petunia.webm",
      "https://commons.wikimedia.org/w/index.php?title=File%3APale+Pink+Petunia.webm"],
    LinkedIn: [
      "https://www.linkedin.com/posts/example_activity-1234567-example",
      "https://linkedin.com/feed/update/urn%3Ali%3Aactivity%3A1234567/",
    ],
  };
  assert.equal(Object.keys(examples).length, platformAdapters.length);
  for (const [name, links] of Object.entries(examples)) {
    for (const url of links) {
      const detected = platform(url);
      assert.equal(detected.platform.name, name, url);
      assert.ok(detected.target, url);
      assert.equal(new URL(detected.target.url).protocol, "https:", url);
    }
  }
});

test("keeps recognition and download capability separate across source profiles", () => {
  assert.equal(sourceRegistry.profiles.length, platformAdapters.length + 1);
  for (const source of sourceRegistry.profiles) {
    assert.equal(source.recognition, true, source.name);
    assert.equal(source.validation, true, source.name);
    assert.ok(source.urlTypes && source.workflow && source.limitations, source.name);
  }
  for (const url of ["https://youtu.be/jNQXAC9IVRw", "https://www.facebook.com/reel/123456",
    "https://www.instagram.com/reel/Example123", "https://www.tiktok.com/@example/video/123456"]) {
    const capabilities = sourceRegistry.capabilities(detectSource(url));
    assert.equal(capabilities.download, "platform");
    assert.deepEqual(capabilities.formats, []);
  }
  assert.equal(sourceRegistry.capabilities(detectSource("https://vimeo.com/76979871")).download, "account");
  assert.equal(sourceRegistry.capabilities(detectSource("https://example.org/asset.mp4")).download, "verified-file");
  assert.equal(sourceRegistry.capabilities(detectSource("https://commons.wikimedia.org/wiki/File:Sample.webm")).metadata, "verified-file");
});

test("distinguishes a supported link form, a non-video route and direct-media hints", () => {
  for (const url of ["https://youtube.com/@example", "https://youtube.com/watch?v=bad", "https://instagram.com/example/",
    "https://www.twitch.tv/example", "https://video.twimg.com/path/master.m3u8", "https://rr.example.googlevideo.com/videoplayback"]) {
    assert.equal(platform(url).target, undefined);
  }
  assert.equal(detectSource("https://media.example.org/movie.MP4?sig=1").kind, "direct");
  assert.equal(detectSource("https://media.example.org/movie%2ewebm").kind, "direct");
  assert.equal(detectSource("https://v.redd.it/abc123/DASH_720.mp4").platform?.name, "Reddit");
  assert.equal(detectSource("https://v.redd.it/abc123/DASH_720.mp4").kind, "direct");
  assert.equal(detectSource("https://website.example.org/watch?file=movie.mp4").kind, "unknown");
  assert.equal(detectSource("https://media.example.org/signed/asset").kind, "unknown");
});

test("accepts only validated HTTPS sources and rejects deceptive domain matches", () => {
  for (const url of ["not a link", "https:youtube.com/watch?v=jNQXAC9IVRw", "http://youtube.com/watch?v=jNQXAC9IVRw",
    "https://youtube.com@other.example/watch?v=jNQXAC9IVRw", "https://127.1/clip.mp4",
    "https://[::1]/clip.mp4", "https://169.254.169.254/clip.mp4", "https://storage.corp/clip.mp4",
    "https://youtube.com\\@other.example/watch?v=jNQXAC9IVRw"]) {
    assert.throws(() => detectSource(url), url);
  }
  for (const url of ["https://youtube.com.other.example/watch?v=jNQXAC9IVRw", "https://notyoutube.com/watch?v=jNQXAC9IVRw"]) {
    assert.equal(detectSource(url).kind, "unknown");
  }
});

test("canonicalizes YouTube without tracking data and leaves Vimeo unlisted URLs for manual navigation", () => {
  const youtube = platform("https://youtu.be/jNQXAC9IVRw?t=30&si=tracking");
  assert.equal(youtube.target?.url, "https://www.youtube.com/watch?v=jNQXAC9IVRw&t=30");
  assert.equal(youtube.target?.publicVideoId, "jNQXAC9IVRw");

  const unlisted = platform("https://player.vimeo.com/video/76979871?h=abc123");
  assert.equal(unlisted.target?.url, "https://vimeo.com/76979871/abc123");
  assert.equal(unlisted.target?.publicVideoId, undefined);
  assert.equal(unlisted.target?.vimeoVideoId, "76979871");
  assert.equal(platform("https://vimeo.com/76979871/abc123").target?.publicVideoId, undefined);
  assert.equal(platform("https://vimeo.com/ondemand/example/12345").target?.publicVideoId, undefined);
  assert.equal(platform("https://vimeo.com/ondemand/example/12345").target?.vimeoVideoId, undefined);
});

test("fetches only the configured public endpoint and thumbnail host with bounded, credential-free requests", async (t) => {
  const calls: URL[] = [];
  const fetch = t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    calls.push(url);
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.referrerPolicy, "no-referrer");
    if (url.hostname === "i.vimeocdn.com") {
      return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { "Content-Type": "image/jpeg" } });
    }
    return Response.json({
      provider_name: "Vimeo", type: "video", title: "Example video", author_name: "Test author", duration: 35,
      width: 800, height: 500, thumbnail_url: "https://i.vimeocdn.com/video/example.jpg", html: "unused",
    });
  });
  const preview = await getPlatformPreview("vimeo", "76979871", new AbortController().signal);
  assert.equal(preview?.title, "Example video");
  assert.equal(preview?.duration, 35);
  assert.equal(preview?.thumbnail?.type, "image/jpeg");
  assert.equal(calls[0].pathname, "/api/oembed.json");
  assert.equal(calls[0].searchParams.get("url"), "https://vimeo.com/76979871");
  assert.equal(fetch.mock.callCount(), 2);
  assert.ok(preview && !("width" in preview) && !("height" in preview) && !("html" in preview));
});

test("keeps public metadata without fetching an untrusted thumbnail and rejects oversized metadata", async (t) => {
  const mocked = t.mock.method(globalThis, "fetch", async () => Response.json({
    provider_name: "YouTube", type: "video", title: "Public video",
    thumbnail_url: "https://i.ytimg.com.other.example/vi/thumbnail.jpg",
  }));
  const signal = new AbortController().signal;
  const result = await getPlatformPreview("youtube", "jNQXAC9IVRw", signal);
  assert.equal(result?.title, "Public video");
  assert.equal(result?.thumbnail, undefined);
  assert.equal(mocked.mock.callCount(), 1);

  mocked.mock.mockImplementation(async () => Response.json({ title: "x".repeat(65 * 1024) }));
  assert.equal(await getPlatformPreview("youtube", "jNQXAC9IVRw", signal), undefined);
  assert.equal(await getPlatformPreview("youtube", "not-a-valid-id", signal), undefined);
  assert.equal(mocked.mock.callCount(), 2);
});

test("recognizes a Commons file page without fetching, and validates official downloadable file metadata separately", async (t) => {
  const title = "File:Pale Pink Petunia.webm";
  const mediaUrl = "https://upload.wikimedia.org/wikipedia/commons/e/e9/Pale_Pink_Petunia.webm";
  const thumbnailUrl = "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/Pale_Pink_Petunia.webm/500px--Pale_Pink_Petunia.webm.jpg";
  const file = {
    url: mediaUrl, mime: "video/webm", size: 452952, width: 1920, height: 1080, duration: 13.007,
    thumburl: thumbnailUrl,
    extmetadata: {
      LicenseShortName: { value: "CC0" }, LicenseUrl: { value: "http://creativecommons.org/publicdomain/zero/1.0/deed.en" },
      Artist: { value: "<a href='https://tracking.example.org/test'>Named author</a>" },
    },
  };
  const fetch = t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.referrerPolicy, "no-referrer");
    if (url.hostname === "thumb.wikimedia.org") {
      assert.equal(url.href, thumbnailUrl);
      return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { "Content-Type": "image/jpeg" } });
    }
    assert.equal(url.origin + url.pathname, "https://commons.wikimedia.org/w/api.php");
    assert.equal(url.searchParams.get("titles"), title);
    assert.equal(url.searchParams.get("origin"), "*");
    return Response.json({ query: { pages: [{ title, ns: 6, imagerepository: "local", imageinfo: [file] }] } });
  });

  const detected = platform("https://commons.wikimedia.org/wiki/File%3APale_Pink_Petunia.webm?tracking=ignored");
  assert.equal(detected.target?.publicFileId, title);
  assert.equal(detected.target?.url, "https://commons.wikimedia.org/wiki/File:Pale_Pink_Petunia.webm");
  assert.equal(platform("https://commons.wikimedia.org/wiki/File:Video.webm%7CFile:Other.webm").target, undefined);
  assert.equal(platform("https://commons.wikimedia.org/wiki/File:Photo.jpg").target, undefined);
  assert.equal(detectSource(mediaUrl).kind, "direct");
  assert.equal(fetch.mock.callCount(), 0);

  const signal = new AbortController().signal;
  const result = await getWikimediaFile(title, signal);
  assert.equal(result?.source.url, mediaUrl);
  assert.equal(result?.format, "WebM");
  assert.equal(result?.duration, 13.007);
  assert.equal(result?.thumbnail?.type, "image/jpeg");
  assert.equal(result?.creator, undefined);
  assert.deepEqual(result?.license, { label: "CC0", url: "https://creativecommons.org/publicdomain/zero/1.0/deed.en" });

  file.extmetadata.LicenseShortName.value = "CC BY-NC 4.0";
  assert.equal(await getWikimediaFile(title, signal), undefined);
  file.extmetadata.LicenseShortName.value = "CC0";
  file.url = "https://upload.wikimedia.org.example.org/wikipedia/commons/untrusted.webm";
  assert.equal(await getWikimediaFile(title, signal), undefined);
  assert.equal(fetch.mock.callCount(), 4);
});

test("uses only authorized, unexpired Vimeo MP4 download links and preserves signed queries", async (t) => {
  const high = "https://player.vimeo.com/progressive_redirect/download/76979871/rendition/1080p/file.mp4?signature=A%2FB";
  const low = "https://cdn.vimeocdn.com/video/720.mp4?signature=XYZ";
  const f = { type: "video/mp4", width: 1280, height: 720, expires: new Date(Date.now() + 60_000).toISOString(), size: 900 };
  const fetch = t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    assert.equal(url.origin + url.pathname, "https://api.vimeo.com/videos/76979871");
    assert.equal(url.searchParams.get("fields"), "name,duration,download");
    assert.equal(new Headers(options.headers).get("Authorization"), "Bearer test-token");
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    assert.equal(options.cache, "no-store");
    return Response.json({
      name: "Example video", duration: 35,
      play: { progressive: [{ ...f, link: "https://player.vimeo.com/stream.mp4" }] },
      download: [
        { ...f, link: low },
        { ...f, link: high, height: 1080, width: 1920 },
        { ...f, link: low },
        { ...f, link: "https://player.vimeo.com.evil.example/video.mp4" },
        { ...f, link: "https://player.vimeo.com/expired.mp4", expires: "2000-01-01" },
        { ...f, link: "https://player.vimeo.com/video.mov", type: "video/quicktime" },
      ],
    });
  });
  const signal = new AbortController().signal;
  const result = await getVimeoDownloads("76979871", "test-token", signal);
  assert.deepEqual(result.variants.map(({ height, link }) => [height, link]), [[1080, high], [720, low]]);
  assert.equal(result.title, "Example video");
  assert.equal(result.duration, 35);

  await assert.rejects(getVimeoDownloads("not-a-video", "test-token", signal), /unsupported/);
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementation(async () => new Response(null, { status: 401 }));
  await assert.rejects(getVimeoDownloads("76979871", "test-token", signal), /rejected the access token/);
});

