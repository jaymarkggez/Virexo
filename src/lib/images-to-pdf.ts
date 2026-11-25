import { PDFDocument } from "@cantoo/pdf-lib";
import type { FileEntry } from "./files";
import { drawImageResult, encodeImage, openImage } from "./image";
import { maxPdfOutputBytes, pdfPageSizes } from "./pdf-options";

type Update = (message: string, progress?: number) => void;

export async function imagesToPdf(entries: FileEntry[], pageSize: string | undefined, update: Update, signal: AbortSignal) {
  const size = pageSize ?? "a4";
  if (!pdfPageSizes.some((item) => item === size)) throw new Error("Choose a supported page size.");
  const [short, long] = size === "letter" ? [612, 792] : [595.28, 841.89];
  const margin = 24;
  const documentPdf = await PDFDocument.create();
  const canvas = document.createElement("canvas");
  let imageBytes = 0;
  try {
    for (const [index, entry] of entries.entries()) {
      signal.throwIfAborted();
      if (entry.kind !== "image") throw new Error("Choose PNG, JPEG, or WebP images.");
      update("Adding image " + (index + 1) + " of " + entries.length + "…", Math.floor(index * 100 / entries.length));
      try {
        const { bitmap } = await openImage(entry);
        try {
          signal.throwIfAborted();
          const format = entry.format === "JPEG" || entry.format === "JPG" ? "jpeg" : "png";
          const [width, height] = bitmap.width > bitmap.height ? [long, short] : [short, long];
          drawImageResult(canvas, bitmap, undefined, format, Math.round((long - margin * 2) * 300 / 72));
          const image = await encodeImage(canvas, "image/" + format, 0.94);
          imageBytes += image.size;
          if (imageBytes > maxPdfOutputBytes) throw new Error("The images exceed the output limit. Select fewer or smaller images.");
          const buffer = await image.arrayBuffer();
          signal.throwIfAborted();
          const embedded = await (format === "jpeg" ? documentPdf.embedJpg(buffer) : documentPdf.embedPng(buffer));
          const page = documentPdf.addPage([width, height]);
          const drawing = embedded.scaleToFit(width - margin * 2, height - margin * 2);
          page.drawImage(embedded, { x: (width - drawing.width) / 2, y: (height - drawing.height) / 2, ...drawing });
        } finally {
          bitmap.close();
          canvas.width = canvas.height = 0;
        }
      } catch (error) {
        signal.throwIfAborted();
        throw new Error(entry.file.name + " — " + (error instanceof Error ? error.message : "The image couldn’t be added."));
      }
    }
    signal.throwIfAborted();
    update("Saving PDF…");
    const data = await documentPdf.save();
    signal.throwIfAborted();
    if (data.byteLength > maxPdfOutputBytes) throw new Error("The result exceeds 128 MB. Select fewer or smaller images.");
    return { blob: new Blob([new Uint8Array(data)], { type: "application/pdf" }), name: "images.pdf" };
  } finally {
    canvas.width = canvas.height = 0;
  }
}

