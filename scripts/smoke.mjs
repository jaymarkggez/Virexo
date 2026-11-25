import assert from "node:assert/strict";
import { advancedImageTools, audioTools, navigation } from "../src/lib/catalog.ts";

const base = new URL(process.argv[2] ?? "http://127.0.0.1:3000").origin;
const publicOrigin = process.argv[3] ? new URL(process.argv[3]).origin : undefined;
const paths = new Set([...navigation, ...advancedImageTools, ...audioTools].map(({ href }) => href));
const sessionRoutes = new Set(["/history", "/settings"]);

async function request(path, init) {
  return fetch(new URL(path, base), { ...init, redirect: "manual", signal: AbortSignal.timeout(15000) });
}

async function textAt(path, status = 200) {
  const response = await request(path);
  assert.equal(response.status, status, path);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff", path);
  assert.equal(response.headers.get("referrer-policy"), "no-referrer", path);
  return response.text();
}

async function prefixAt(path, length, mime) {
  const response = await request(path, { headers: { Range: "bytes=0-" + (length - 1) } });
  assert.ok([200, 206].includes(response.status), path + " returned " + response.status);
  assert.match(response.headers.get("content-type") ?? "", mime, path);
  const reader = response.body.getReader();
  const prefix = Buffer.alloc(length);
  let received = 0;
  try {
    while (received < length) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, length - received);
      prefix.set(chunk, received);
      received += chunk.length;
    }
    assert.equal(received, length, path);
    return prefix;
  } finally {
    await reader.cancel();
  }
}

for (const path of paths) {
  const html = await textAt(path);
  assert.match(html, /<title>[^<]*Virexo[^<]*<\/title>/, path);
  if (publicOrigin) {
    assert.ok(html.includes('rel="canonical" href="' + new URL(path, publicOrigin).href + '"'), path);
    assert.ok(html.includes('property="og:image" content="' + publicOrigin + '/share-card"'), path);
    if (!sessionRoutes.has(path)) assert.doesNotMatch(html, /<meta name="robots" content="[^"]*noindex/, path);
  }
  if (!publicOrigin || sessionRoutes.has(path)) assert.match(html, /<meta name="robots" content="[^"]*noindex/, path);
}
assert.match(await textAt("/missing-virexo-tool", 404), /Page not found/);
assert.match(await textAt("/engines/notices.txt"), /@ffmpeg\/core.+GPL-2\.0-or-later/);
const robots = await textAt("/robots.txt");
const sitemap = await textAt("/sitemap.xml");
if (publicOrigin) {
  assert.match(robots, /Allow: \//);
  assert.ok(robots.includes("Sitemap: " + publicOrigin + "/sitemap.xml"));
  assert.ok(sitemap.includes("<loc>" + publicOrigin + "/</loc>"));
  for (const path of sessionRoutes) assert.ok(!sitemap.includes("<loc>" + publicOrigin + path + "</loc>"));
} else {
  assert.match(robots, /Disallow: \//);
  assert.doesNotMatch(sitemap, /<loc>/);
}

const wasm = /^application\/wasm\b/i;
for (const path of ["/engines/ffmpeg/ffmpeg-core.wasm", "/engines/mediainfo/MediaInfoModule.wasm", "/engines/pdfjs/wasm/openjpeg.wasm"]) {
  assert.deepEqual(await prefixAt(path, 4, wasm), Buffer.from([0, 97, 115, 109]), path);
}
for (const path of ["/engines/ffmpeg/worker/worker.js", "/engines/pdfjs/pdf.worker.min.mjs"]) {
  await prefixAt(path, 4, /^(?:text|application)\/javascript\b/i);
}
const png = await prefixAt("/share-card", 24, /^image\/png\b/i);
assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
console.log("Virexo smoke passed for", paths.size, "pages, recovery, indexing, engine files, and the social preview at", base);

