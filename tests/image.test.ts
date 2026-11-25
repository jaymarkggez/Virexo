import assert from "node:assert/strict";
import { test } from "node:test";
import { readImageHeader } from "../src/lib/image-header.ts";
import { cropPixels, defaultAdjustments, imageAspectRatio, imageOutputSize } from "../src/lib/image-options.ts";

const size = { width: 120, height: 80 };

test("validates image geometry and composes rotated crop coordinates", () => {
  assert.deepEqual(imageOutputSize(size, { kind: "rotate", rotation: 90 }), { width: 80, height: 120 });
  assert.deepEqual(cropPixels({ x: 10, y: 10, width: 80, height: 80 }, size), { x: 12, y: 8, width: 96, height: 64 });
  assert.deepEqual(imageOutputSize(size, { kind: "crop", rotation: 90, x: 10, y: 20, width: 70, height: 100 }), { width: 70, height: 100 });
  assert.throws(() => imageOutputSize(size, { kind: "crop", rotation: 90, x: 11, y: 20, width: 70, height: 100 }), /inside the image/);
  assert.throws(() => imageOutputSize(size, { kind: "resize", width: 8192, height: 8192 }), /40 megapixels/);
  assert.throws(() => imageOutputSize(size, { kind: "resize", width: 0, height: 50 }), /whole-number/);
  assert.equal(imageAspectRatio(size.width, size.height), "3:2");
});

test("validates output adjustments and matte colors before rendering", () => {
  assert.deepEqual(imageOutputSize(size, { kind: "edit", adjustments: { ...defaultAdjustments, grayscale: 100 } }), size);
  assert.throws(() => imageOutputSize(size, { kind: "edit", adjustments: { ...defaultAdjustments, brightness: Infinity } }), /valid adjustment/);
  assert.throws(() => imageOutputSize(size, { kind: "background", color: "url(https://example.org)" }), /valid background/);
});

test("reads image dimensions and rejects excessive or truncated headers before decode", async () => {
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
    0, 0, 0, 120, 0, 0, 0, 80, 8, 6, 0, 0, 0, 0, 0, 0, 0]);
  const header = await readImageHeader(new Blob([png]), "PNG");
  assert.equal(header.color, "8-bit RGBA");
  assert.equal(header.width, 120);
  new DataView(png.buffer).setUint32(16, 10_000);
  await assert.rejects(readImageHeader(new Blob([png]), "PNG"), /8,192 pixels/);
  await assert.rejects(readImageHeader(new Blob([png.subarray(0, 16)]), "PNG"), /dimensions/);
});

