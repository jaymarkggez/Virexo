import assert from "node:assert/strict";
import test from "node:test";
import { ffmpegSourceLocation, publicSiteOrigin } from "../src/lib/site.ts";

test("public metadata uses an explicitly configured HTTPS origin", () => {
  assert.equal(publicSiteOrigin(), undefined);
  assert.equal(publicSiteOrigin(" https://virexo.example ")?.href, "https://virexo.example/");
  for (const url of ["http://virexo.example", "virexo.example", "https://virexo.example/tools",
    "https://virexo.example/?token=value", "https://name:pass@virexo.example", "https://virexo.example/#home"]) {
    assert.throws(() => publicSiteOrigin(url), /VIREXO_SITE_URL/);
  }
});

test("source notices can link to a hosted archive or a local path", () => {
  assert.equal(ffmpegSourceLocation(), undefined);
  assert.equal(ffmpegSourceLocation("/downloads/ffmpeg-core-source.tar.gz"), "/downloads/ffmpeg-core-source.tar.gz");
  assert.equal(ffmpegSourceLocation("https://virexo.example/downloads/source.tar.gz"), "https://virexo.example/downloads/source.tar.gz");
  for (const value of ["//virexo.example/source", "javascript:alert(1)", "https://token@virexo.example/source"]) {
    assert.throws(() => ffmpegSourceLocation(value), /VIREXO_FFMPEG_SOURCE_URL/);
  }
});

