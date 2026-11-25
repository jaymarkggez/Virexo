import assert from "node:assert/strict";
import { test } from "node:test";
import { directMediaAdapter, mediaFilename, originalDownloadAvailability, validateMediaSource } from "../src/lib/download-source.ts";
import { downloadOutputs, downloadResolutions } from "../src/lib/media-options.ts";
import { maxFileSize } from "../src/lib/validation.ts";
import { trackDownloadProgress, type DownloadJob } from "../src/lib/download-job.ts";

const source = validateMediaSource("https://media.example.org/samples/video.mp4?token=example#fragment");
const mp4 = new Uint8Array([0, 0, 0, 20, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0, 109, 112, 52, 50]);
const type = { "Content-Type": "video/mp4" };

test("accepts a public HTTPS hostname and preserves a signed query without the fragment", () => {
  assert.equal(source.hostname, "media.example.org");
  assert.equal(source.url, "https://media.example.org/samples/video.mp4?token=example");
  for (const url of ["http://example.org/file", "file:///file.mp4", "https://user:pass@example.org/file",
    "https://localhost/file", "https://foo.localhost/file", "https://127.1/file",
    "https://[::ffff:127.0.0.1]/file", "https://169.254.169.254/file", "https://service.internal/file",
    "https://example.org:8443/file"]) {
    assert.throws(() => validateMediaSource(url));
  }
});

test("offers only methods that fit the verified size and browser capabilities", () => {
  const mb = 1024 * 1024;
  assert.deepEqual(originalDownloadAvailability(20 * mb, true), { status: "available", method: "browser" });
  assert.deepEqual(originalDownloadAvailability(undefined, false), { status: "available", method: "browser" });
  assert.deepEqual(originalDownloadAvailability(undefined, true), { status: "available", method: "stream" });
  assert.deepEqual(originalDownloadAvailability(70 * mb, true), { status: "available", method: "stream" });
  assert.equal(originalDownloadAvailability(70 * mb, false).status, "unsupported");
  assert.equal(originalDownloadAvailability(2049 * mb, true).status, "unsupported");
});

test("offers local formats and resolution caps only for supported and verified input tracks", () => {
  const media = { format: "MOV", kind: "video", size: 900 } as const;
  const tracks = { hasVideo: true, hasAudio: true, encrypted: false };
  assert.deepEqual(downloadOutputs(media, tracks, true).map(({ id, tool }) => [id, tool]), [
    ["original", undefined], ["mp4", "video-convert"], ["webm", "video-convert"],
    ["mp3", "audio-extract"], ["wav", "audio-extract"], ["aac", "audio-extract"], ["m4a", "audio-extract"],
  ]);
  assert.deepEqual(downloadOutputs(media, { ...tracks, hasAudio: false }, false).map(({ id }) => id), ["mp4", "webm"]);
  assert.deepEqual(downloadOutputs(media, { ...tracks, encrypted: true }, true).map(({ id }) => id), ["original"]);
  assert.deepEqual(downloadOutputs({ ...media, size: maxFileSize + 1 }, tracks, false), []);
  assert.deepEqual(downloadOutputs(media, undefined, true).map(({ id }) => id), ["original"]);
  assert.equal(downloadOutputs({ ...media, kind: "audio" }, { ...tracks, hasVideo: false }, true)[1].tool, "audio-convert");
  assert.deepEqual(downloadResolutions(540).map(([id]) => id), ["original", "480", "360"]);
  assert.deepEqual(downloadResolutions().map(([id]) => id), ["original"]);
});

test("reports progress and speed only when the transfer supplies measurements", () => {
  let time = 100;
  const states: Partial<DownloadJob>[] = [];
  const receive = trackDownloadProgress((state) => states.push(state), () => time);
  receive(100);
  assert.equal(states[0].progress, undefined);
  assert.equal(states[0].bytesPerSecond, undefined);
  time += 250;
  receive(300, 1000);
  assert.equal(states[1].progress, 30);
  assert.equal(states[1].bytesPerSecond, undefined);
  time += 250;
  receive(600, 1000);
  assert.equal(states[2].progress, 60);
  assert.equal(states[2].bytesPerSecond, 1000);
  time += 50;
  receive(1000, 1000);
  assert.equal(states[3].progress, 99);
});

test("uses a safe filename with an extension matching the detected media", () => {
  assert.equal(mediaFilename(source, "attachment; filename*=UTF-8''summer%20clip.html", "MP4"), "summer clip.mp4");
  assert.equal(mediaFilename(source, 'attachment; filename="..\\CON.exe"', "WebM"), "media-CON.webm");
  assert.equal(mediaFilename(source, null, "MP4"), "video.mp4");
  assert.equal(mediaFilename(validateMediaSource("https://media.example.org/"), null, "MP4"), undefined);
});

test("analyzes a complete partial response without a second media request", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.mode, "cors");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.equal(new Headers(options.headers).get("Range"), "bytes=0-65535");
    return new Response(mp4, { status: 206, headers: { ...type, "Content-Range": "bytes 0-19/20" } });
  });
  const result = await directMediaAdapter.analyze(source, new AbortController().signal);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(result.media.format, "MP4");
  assert.equal(result.media.size, mp4.length);
  assert.deepEqual(new Uint8Array(await result.preview?.arrayBuffer()), mp4);
});

test("does not treat partial Content-Length as total size if Content-Range is unavailable", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(mp4, {
    status: 206, headers: { ...type, "Content-Length": String(mp4.length) },
  }));
  const result = await directMediaAdapter.analyze(source, new AbortController().signal);
  assert.equal(result.media.size, undefined);
  assert.equal(result.preview, undefined);
});

test("checks a small file's full length when the source hides Content-Range", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    const headers = { ...type, "Content-Length": String(mp4.length) };
    if (options.method === "HEAD") {
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      return new Response(null, { headers });
    }
    return new Response(mp4, { status: new Headers(options.headers).has("Range") ? 206 : 200, headers });
  });
  const result = await directMediaAdapter.analyze(source, new AbortController().signal);
  assert.equal(mock.mock.callCount(), 3);
  assert.equal(result.media.size, mp4.length);
  assert.deepEqual(new Uint8Array(await result.preview?.arrayBuffer()), mp4);
});

test("rejects pages and a different media type returned after analysis", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => new Response("<html>Sign in</html>", {
    headers: { "Content-Type": "text/html" },
  }));
  await assert.rejects(directMediaAdapter.analyze(source, new AbortController().signal), /supported media file/);
  mock.mock.mockImplementation(async () => new Response(new Uint8Array([82,73,70,70,36,0,0,0,87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0]), {
    headers: { "Content-Type": "audio/wav" },
  }));
  let written = 0;
  await assert.rejects(directMediaAdapter.transfer({ source, filename: "video.mp4", format: "MP4", kind: "video" },
    100, async (chunk) => { written += chunk.length; }, () => {}, new AbortController().signal), /changed/);
  assert.equal(written, 0);
});

test("stops receiving additional bytes when a size cap is exceeded", async (t) => {
  const block = new Uint8Array(65536);
  block.set(mp4);
  let canceled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) { controller.enqueue(block); },
    cancel() { canceled = true; },
  });
  t.mock.method(globalThis, "fetch", async () => new Response(body, { headers: type }));
  let written = 0;
  await assert.rejects(directMediaAdapter.transfer({ source, filename: "video.mp4", format: "MP4", kind: "video" },
    100000, async (chunk) => { written += chunk.length; }, () => {}, new AbortController().signal), /size limit/);
  assert.ok(written <= 100000);
  assert.ok(canceled);
});
