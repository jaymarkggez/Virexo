import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";
import { createBatchArchive } from "../src/lib/batch-archive.ts";

test("archives all finished files, preserves their bytes, and gives duplicate names distinct entries", async () => {
  const source = new Uint8Array(205_137).map((_, index) => index % 251);
  const progress: number[] = [];
  const archive = await createBatchArchive([
    { blob: new Blob([source]), name: "Clip.mp4" },
    { blob: new Blob(["second"]), name: "clip.mp4" },
    { blob: new Blob(["third"]), name: "../CON.txt" },
    { blob: new Blob(["fourth"]), name: "テスト.png" },
  ], 300_000, new AbortController().signal, (value) => progress.push(value));
  assert.equal(archive.type, "application/zip");
  const files = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  assert.deepEqual(Object.keys(files), ["Clip.mp4", "clip (2).mp4", "_CON.txt", "テスト.png"]);
  assert.deepEqual(files["Clip.mp4"], source);
  assert.equal(new TextDecoder().decode(files["clip (2).mp4"]), "second");
  assert.equal(progress.at(-1), 99);
  assert.ok(progress.every((value, index) => !index || value > progress[index - 1]));
});

test("rejects oversized ZIP inputs and stops an archive that is canceled during a read", async () => {
  const output = [{ blob: new Blob([new Uint8Array(250_000)]), name: "large.mp4" }];
  await assert.rejects(createBatchArchive(output, 240_000, new AbortController().signal, () => {}), /too large/);
  const controller = new AbortController();
  await assert.rejects(createBatchArchive(output, 300_000, controller.signal, () => controller.abort()), { name: "AbortError" });
});

