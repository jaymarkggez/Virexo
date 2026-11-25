import test from "node:test";
import assert from "node:assert/strict";
import { filterHistory, historyCsv, historyHref, savedSettings, type HistoryFilters } from "../src/lib/history.ts";
import type { HistoryItem } from "../src/lib/job.ts";

const filters: HistoryFilters = { query: "", tool: "all", status: "all", source: "all", order: "newest" };
const legacy: HistoryItem = { id: "legacy", filename: "Older.PNG", tool: "image-convert", status: "completed", originalSize: 10,
  createdAt: 1, finishedAt: 2, outputName: "older-converted.webp", outputSize: 20 };
const failed: HistoryItem = { id: "failed", filename: "Protected.pdf", tool: "pdf-to-images", status: "failed", originalSize: 50,
  createdAt: 5, finishedAt: 6, batchId: "one" };
const downloaded: HistoryItem = { id: "download", filename: "CLIP.mp4", tool: "download-original", status: "handed-off", createdAt: 2, finishedAt: 3 };

test("search matches input and output metadata, and combines with tool, status and batch filters", () => {
  const items = [legacy, failed, downloaded];
  assert.deepEqual(filterHistory(items, filters).map(({ id }) => id), ["failed", "download", "legacy"]);
  assert.deepEqual(filterHistory(items, { ...filters, order: "oldest" }).map(({ id }) => id), ["legacy", "download", "failed"]);
  assert.deepEqual(filterHistory(items, { ...filters, query: "ＯＬＤＥＲ ＷＥＢＰ" }), [legacy]);
  assert.deepEqual(filterHistory(items, { ...filters, query: "PDF protected", batchId: "one", status: "failed", tool: "pdf-to-images" }), [failed]);
  assert.deepEqual(filterHistory(items, { ...filters, source: "single", status: "handed-off" }), [downloaded]);
  assert.deepEqual(filterHistory(items, { ...filters, batchId: "different" }), []);
  assert.equal(historyHref("one", true), "/history?batch=one&view=queue");
});

test("CSV escapes risky filenames and omits saved settings, identifiers and error details", () => {
  const item: HistoryItem = { ...failed, filename: '  =HYPERLINK("x","y")', outputName: "\t@formula.txt",
    options: { pdf: { pages: "1-3" } }, inputIds: ["private-file-id"], error: "private error information" };
  const csv = historyCsv([item, legacy]);
  assert.match(csv, /"'  =HYPERLINK\(""x"",""y""\)"/);
  assert.ok(csv.includes('"\'\t@formula.txt"'));
  assert.match(csv, /"PDF to Images","Batch","Failed"/);
  assert.match(csv, /1970-01-01T00:00:00\.006Z/);
  assert.doesNotMatch(csv, /private|1-3/);
});

test("saved settings present values appropriate to each tool", () => {
  assert.deepEqual(savedSettings("audio-convert", { format: "mp3", quality: 23, audioBitrate: "128" }), [
    ["Output format", "MP3"], ["Bitrate", "128 kbps"],
  ]);
  assert.deepEqual(savedSettings("pdf-to-images", { format: "jpeg", pdf: { pages: "", dpi: "96" } }), [
    ["Output format", "JPEG"], ["Pages", "All pages"], ["Resolution", "96 DPI"],
  ]);
  assert.deepEqual(savedSettings("image-convert", { format: "png", quality: 82 }), [["Output format", "PNG"]]);
});

