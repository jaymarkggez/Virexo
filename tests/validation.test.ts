import assert from "node:assert/strict";
import { test } from "node:test";
import { detectFile } from "../src/lib/validation.ts";

function box(type: string, body: Uint8Array) {
  const bytes = new Uint8Array(8 + body.length);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(body, 8);
  return bytes;
}

function ftyp(major: string, compatible: string) {
  return box("ftyp", new TextEncoder().encode(major + "\0\0\0\0" + compatible));
}

test("uses the container signature when filenames or MIME types disagree", async () => {
  const video = new File([box("free", new Uint8Array(8)), ftyp("isom", "mp42")], "clip.m4a", { type: "audio/mp4" });
  assert.deepEqual(await detectFile(video), { kind: "video", format: "MP4" });
  const audio = new File([ftyp("M4A ", "isom")], "recording.mp4");
  assert.deepEqual(await detectFile(audio), { kind: "audio", format: "M4A" });
  const mov = new File([ftyp("qt  ", "qt  ")], "clip");
  assert.deepEqual(await detectFile(mov), { kind: "video", format: "MOV" });
});

test("rejects unsupported image containers disguised as MP4", async () => {
  await assert.rejects(detectFile(new File([ftyp("avif", "isom")], "photo.mp4")), /unsupported/i);
});

test("recognizes audio by its frame header after a large ID3 tag", async () => {
  const tag = new Uint8Array(10 + 4096);
  tag.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 32, 0]);
  const frame = new Uint8Array(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const file = new File([tag, frame], "recording.aac", { type: "audio/aac" });
  assert.deepEqual(await detectFile(file), { kind: "audio", format: "MP3" });
  await assert.rejects(detectFile(new File([tag], "partial.mp3")), /unsupported/i);
});

test("rejects empty files and truncated audio frames", async () => {
  await assert.rejects(detectFile(new File([], "empty.mp3")), /empty/i);
  await assert.rejects(detectFile(new File([new Uint8Array([0xff, 0xfb, 0x90, 0x00])], "partial.mp3")), /unsupported/i);
});
