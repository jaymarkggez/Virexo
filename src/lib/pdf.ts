import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { DocumentToolId } from "./catalog";
import type { FileEntry } from "./files";
import type { JobOptions, JobResult } from "./job";
import { maxDocumentBytes, maxPdfOutputBytes, maxPdfPages, maxRasterPages, maxTextPages, pdfPageFilename, pdfPages, pdfResolutions } from "./pdf-options";

type PdfEngine = typeof import("pdfjs-dist");
type Update = (message: string, progress?: number) => void;
const pdfType = "application/pdf";

async function withPdf<T>(file: Blob, signal: AbortSignal, action: (pdf: PDFDocumentProxy) => Promise<T>) {
  const base = window.location.origin + "/engines/pdfjs/";
  const url = base + "pdf.min.mjs";
  const engine = await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ url) as PdfEngine;
  signal.throwIfAborted();
  engine.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const task = engine.getDocument({
    data, cMapUrl: base + "cmaps/", iccUrl: base + "iccs/",
    standardFontDataUrl: base + "standard_fonts/", wasmUrl: base + "wasm/",
    useWorkerFetch: true, stopAtErrors: true, canvasMaxAreaInBytes: 64 * 1024 * 1024,
  });
  let closing: Promise<void> | undefined;
  const close = () => closing ??= task.destroy().catch(() => {});
  const abort = () => { void close(); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    const pdf = await task.promise;
    signal.throwIfAborted();
    if (!pdf.numPages) throw new Error("This PDF has no readable pages.");
    if (pdf.isPureXfa) throw new Error("This PDF uses an XFA form, which this tool can’t read.");
    if (await pdf.getPermissions()) throw new Error("Protected PDFs aren’t supported.");
    signal.throwIfAborted();
    return await action(pdf);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof engine.PasswordException) throw new Error("This PDF is password-protected.");
    if (error instanceof engine.InvalidPDFException) throw new Error("This PDF couldn’t be read. It may be damaged.");
    throw error;
  } finally {
    signal.removeEventListener("abort", abort);
    await close();
  }
}

async function rasterPage(page: PDFPageProxy, scale: number, format: "png" | "jpeg", signal: AbortSignal) {
  const viewport = page.getViewport({ scale });
  // Keep whole-pixel page dimensions from gaining a pixel through floating-point rounding.
  const width = Math.ceil(viewport.width - 1e-7);
  const height = Math.ceil(viewport.height - 1e-7);
  if (!(width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 18_000_000)) {
    throw new Error("This page is too large to render at the selected resolution. Try a lower DPI.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const type = "image/" + format;
  signal.throwIfAborted();
  const render = page.render({ canvas, viewport, background: "#ffffff" });
  const cancel = () => render.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    await render.promise;
    signal.throwIfAborted();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
    signal.throwIfAborted();
    if (!blob?.size || blob.type !== type) throw new Error("The browser couldn’t encode this page as an image.");
    return blob;
  } finally {
    signal.removeEventListener("abort", cancel);
    canvas.width = canvas.height = 0;
    page.cleanup();
  }
}

export function previewPdf(file: Blob, signal: AbortSignal) {
  return withPdf(file, signal, async (pdf) => {
    const page = await pdf.getPage(1);
    const { width, height } = page.getViewport({ scale: 1 });
    const blob = await rasterPage(page, Math.min(1.75, 1200 / Math.max(width, height)), "png", signal);
    return { blob, pages: pdf.numPages };
  });
}

async function archive(files: Record<string, Uint8Array>, name: string, update: Update, signal: AbortSignal) {
  update("Preparing ZIP download…");
  const { zip } = await import("fflate");
  signal.throwIfAborted();
  const bytes = await new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    const stop = zip(files, { level: 0 }, (error, data) => {
      signal.removeEventListener("abort", cancel);
      if (error) reject(error);
      else resolve(data);
    });
    function cancel() {
      stop();
      signal.removeEventListener("abort", cancel);
      reject(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
  });
  requireOutput(bytes.byteLength);
  return { blob: new Blob([bytes], { type: "application/zip" }), name };
}

function requireOutput(bytes: number) {
  if (!bytes) throw new Error("No output was generated.");
  if (bytes > maxPdfOutputBytes) throw new Error("The result exceeds 128 MB. Select fewer pages or a lower resolution.");
}

function pdfBlob(bytes: Uint8Array) {
  requireOutput(bytes?.byteLength ?? 0);
  const data = bytes.buffer instanceof ArrayBuffer ? bytes as Uint8Array<ArrayBuffer> : new Uint8Array(bytes);
  return new Blob([data], { type: pdfType });
}

function metadataText(info: object, key: string) {
  const value: unknown = Reflect.get(info, key);
  return typeof value === "string" ? value.replace(/[\x00-\x1f]/g, " ").trim().slice(0, 256) || undefined : undefined;
}

export async function processPdf(tool: DocumentToolId, entries: FileEntry[], options: JobOptions, update: Update, signal: AbortSignal): Promise<JobResult> {
  const [entry, ...others] = entries;
  if (!entry) throw new Error("Choose a file to get started.");
  if (entries.reduce((size, item) => size + item.file.size, 0) > maxDocumentBytes) {
    throw new Error("A document job can use up to 100 MB of input files.");
  }
  if (tool === "images-to-pdf") {
    const { imagesToPdf } = await import("./images-to-pdf");
    signal.throwIfAborted();
    return imagesToPdf(entries, options.pdf?.pageSize, update, signal);
  }
  if (entries.some(({ kind }) => kind !== "pdf")) throw new Error("Choose a PDF file.");
  const stem = entry.file.name.replace(/\.[^.]+$/, "") || "document";
  const selection = options.pdf?.pages ?? "";
  update("Reading PDF…");
  return withPdf(entry.file, signal, async (pdf) => {
    if (tool === "pdf-inspect") {
      const { info } = await pdf.getMetadata();
      const page = await pdf.getPage(1);
      const { width, height } = page.getViewport({ scale: 1 });
      return { details: {
        filename: entry.file.name, format: "PDF", size: entry.file.size, kind: "Document", pageCount: pdf.numPages,
        firstPageSize: Math.round(width) + " × " + Math.round(height) + " pt",
        documentTitle: metadataText(info, "Title"), pdfVersion: metadataText(info, "PDFFormatVersion"),
      } };
    }

    if (tool === "pdf-merge") {
      if (!others.length) throw new Error("Choose at least two PDFs to merge.");
      let expected = pdf.numPages;
      const sources: Parameters<PDFDocumentProxy["extractPages"]>[0] = [{ document: null }];
      for (const [index, donor] of others.entries()) {
        update("Checking PDF " + (index + 2) + " of " + entries.length + "…");
        try {
          expected += await withPdf(donor.file, signal, async (donorPdf) => donorPdf.numPages);
        } catch (error) {
          signal.throwIfAborted();
          throw new Error(donor.file.name + " — " + (error instanceof Error ? error.message : "This PDF couldn’t be read."));
        }
        if (expected > maxPdfPages) throw new Error("A merged PDF can contain up to " + maxPdfPages + " pages.");
        sources.push({ document: new Uint8Array(await donor.file.arrayBuffer()) });
        signal.throwIfAborted();
      }
      update("Merging " + expected + " pages…");
      const blob = pdfBlob(await pdf.extractPages(sources));
      const actual = await withPdf(blob, signal, async (merged) => merged.numPages);
      if (actual !== expected) throw new Error("Some source pages couldn’t be merged.");
      return { blob, name: "merged.pdf" };
    }

    if (tool === "pdf-split" && !options.pdf?.separate) {
      const pages = pdfPages(selection, pdf.numPages, maxPdfPages);
      update("Extracting " + pages.length + (pages.length === 1 ? " page…" : " pages…"));
      const blob = pdfBlob(await pdf.extractPages([{ document: null, includePages: pages }]));
      return { blob, name: pages.length === 1 ? pdfPageFilename(stem, pages[0], "pdf") : stem + "-pages.pdf" };
    }

    if (tool === "pdf-to-text") {
      const pages = pdfPages(selection, pdf.numPages, maxTextPages);
      const sections: string[] = [];
      let characters = 0;
      for (const [index, pageIndex] of pages.entries()) {
        signal.throwIfAborted();
        const page = await pdf.getPage(pageIndex + 1);
        const { items } = await page.getTextContent();
        const text = items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("").trim();
        characters += text.length;
        if (characters > 8_000_000) throw new Error("The extracted text is too large. Select fewer pages.");
        sections.push(text);
        page.cleanup();
        update("Reading text on page " + (index + 1) + " of " + pages.length + "…", Math.min(99, Math.floor((index + 1) * 100 / pages.length)));
      }
      if (!characters) throw new Error("No selectable text was found. Scanned pages need OCR.");
      return { blob: new Blob([sections.join("\n\n") + "\n"], { type: "text/plain;charset=utf-8" }), name: stem + ".txt" };
    }

    const splitting = tool === "pdf-split";
    const format = options.format ?? "png";
    const dpi = options.pdf?.dpi ?? "150";
    if (!splitting && (format !== "png" && format !== "jpeg" || !pdfResolutions.some((value) => value === dpi))) {
      throw new Error("Choose a supported image format and resolution.");
    }
    const pages = pdfPages(selection, pdf.numPages, maxRasterPages);
    const files: Record<string, Uint8Array> = Object.create(null);
    let size = 0;
    for (const [index, pageIndex] of pages.entries()) {
      signal.throwIfAborted();
      const message = (splitting ? "Splitting page " : "Rendering page ") + (index + 1) + " of " + pages.length + "…";
      update(message, Math.floor(index * 100 / pages.length));
      const name = pdfPageFilename(stem, pageIndex, splitting ? "pdf" : format === "jpeg" ? "jpg" : "png");
      const blob = splitting
        ? pdfBlob(await pdf.extractPages([{ document: null, includePages: [pageIndex] }]))
        : await rasterPage(await pdf.getPage(pageIndex + 1), Number(dpi) / 72, format as "png" | "jpeg", signal);
      size += blob.size;
      requireOutput(size);
      signal.throwIfAborted();
      if (pages.length === 1) return { blob, name };
      files[name] = new Uint8Array(await blob.arrayBuffer());
    }
    return archive(files, stem + (splitting ? "-split.zip" : "-images.zip"), update, signal);
  });
}

