import { toolById } from "./catalog.ts";
import type { DownloadOutcome, HistoryItem, JobOptions, ToolId } from "./job";

export const historyStatuses: Record<DownloadOutcome, string> = {
  completed: "Completed", failed: "Failed", canceled: "Canceled", "handed-off": "Sent to browser",
};

export type HistoryFilters = {
  query: string;
  tool: string;
  status: string;
  source: string;
  order: string;
  batchId?: string;
};

export function historyToolName(tool: HistoryItem["tool"]) {
  return tool === "download-original" ? "Original download" : toolById[tool]?.name ?? "Processing job";
}

export function historyHref(batchId?: string, queue = false) {
  const params = new URLSearchParams();
  if (batchId) params.set("batch", batchId);
  if (queue) params.set("view", "queue");
  return "/history" + (params.size ? "?" + params.toString() : "");
}

export function filterHistory(items: HistoryItem[], filters: HistoryFilters) {
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase();
  const terms = normalize(filters.query).trim().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (filters.batchId && item.batchId !== filters.batchId) return false;
    if (filters.tool !== "all" && item.tool !== filters.tool) return false;
    if (filters.status !== "all" && item.status !== filters.status) return false;
    if (filters.source === "batch" && !item.batchId || filters.source === "single" && item.batchId) return false;
    if (!terms.length) return true;
    const searchable = normalize([item.filename, item.outputName, historyToolName(item.tool)].join(" "));
    return terms.every((term) => searchable.includes(term));
  }).sort((a, b) => filters.order === "oldest" ? a.finishedAt - b.finishedAt : b.finishedAt - a.finishedAt);
}

function csvCell(value?: string | number) {
  const text = String(value ?? "");
  const protectedText = /^(?:[\t\r\n]|[\s\u200b]*[=+@\-＝＋＠－])/.test(text) ? "'" + text : text;
  return '"' + protectedText.replace(/"/g, '""') + '"';
}

export function historyCsv(items: HistoryItem[]) {
  const columns = ["Filename", "Tool", "Run type", "Status", "Output filename", "Input bytes", "Output bytes", "Started (UTC)", "Finished (UTC)"];
  return [columns, ...items.map((item) => [
    item.filename, historyToolName(item.tool), item.batchId ? "Batch" : "Individual", historyStatuses[item.status],
    item.outputName, item.originalSize, item.outputSize,
    new Date(item.createdAt).toISOString(), new Date(item.finishedAt).toISOString(),
  ])].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function savedSettings(tool: ToolId, options: JobOptions) {
  const fields: [string, string][] = [];
  const add = (label: string, value: string | number | undefined) => {
    if (value !== undefined) fields.push([label, String(value)]);
  };
  const { format, quality, resolution, preset, audioBitrate, gif, audioEdit, image, pdf } = options;
  if (tool !== "inspect" && tool !== "image-inspect" && tool !== "pdf-inspect" && format) {
    add("Output format", format === "original" ? "Source format" : format.toUpperCase());
  }
  if (tool.startsWith("image-") && format !== "png") add("Quality", quality);
  if (tool === "video-convert" || tool === "video-compress") {
    add("Quality (CRF)", quality);
    if (tool === "video-compress") add("Compression preset", preset);
    add("Resolution", resolution === "original" ? "Source resolution" : resolution && "Up to " + resolution + "p");
  }
  if (audioBitrate) add("Bitrate", audioBitrate + " kbps");
  if (gif) {
    add("Clip", gif.start + " s start · " + gif.duration + " s duration");
    add("GIF options", [gif.resolution === "original" ? "Source resolution" : gif.resolution + "p",
      gif.frameRate + " fps", gif.quality, gif.loop ? "loop" : "play once"].join(" · "));
  }
  if (audioEdit) {
    add("Trim", audioEdit.start + "–" + audioEdit.end + " s");
    add("Volume", audioEdit.volume + "%");
    add("Fades", audioEdit.fadeIn + " s in · " + audioEdit.fadeOut + " s out");
  }
  if (image?.kind === "resize" || image?.kind === "crop") add("Size", image.width + " × " + image.height + " px");
  if (image?.kind === "crop") add("Crop origin", image.x + ", " + image.y);
  if (image?.kind === "rotate" || image?.kind === "crop") add("Rotation", image.rotation + "°");
  if (image?.kind === "flip") add("Axes", [image.horizontal && "Horizontal", image.vertical && "Vertical"].filter(Boolean).join(" · "));
  if (image?.kind === "background") add("Background", image.color ?? "Transparent");
  if (image?.kind === "edit") {
    for (const [label, value] of Object.entries(image.adjustments)) if (value) add(label[0].toUpperCase() + label.slice(1), value);
  }
  if (pdf?.pages !== undefined) add("Pages", pdf.pages || "All pages");
  if (pdf?.separate !== undefined) add("Split mode", pdf.separate ? "One PDF per page" : "Selected pages in one PDF");
  if (pdf?.dpi) add("Resolution", pdf.dpi + " DPI");
  if (pdf?.pageSize) add("Page size", pdf.pageSize === "letter" ? "US Letter" : pdf.pageSize.toUpperCase());
  return fields;
}

