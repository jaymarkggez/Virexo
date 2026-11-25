export const maxDocumentBytes = 100 * 1024 * 1024;
export const maxPdfOutputBytes = 128 * 1024 * 1024;
export const maxRasterPages = 50;
export const maxTextPages = 250;
export const maxPdfPages = 1000;

export const pdfResolutions = ["96", "150", "200"] as const;
export const pdfPageSizes = ["a4", "letter"] as const;
export type PdfSettings = { pages?: string; separate?: boolean; dpi?: string; pageSize?: string };

export function hasPdfHeader(bytes: Uint8Array) {
  const header = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return /%PDF-[12]\.\d(?:\r|\n|$)/.test(header);
}

export function pdfPages(selection: string, total: number, limit: number) {
  if (!Number.isInteger(total) || total < 1) throw new Error("This PDF has no readable pages.");
  if (!selection.trim()) {
    if (total > limit) throw new Error("Select " + limit + " pages or fewer for one job.");
    return Array.from({ length: total }, (_, index) => index);
  }
  const pages = new Set<number>();
  for (const part of selection.split(",")) {
    const match = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
    if (!match) throw new Error("Enter page numbers or ranges such as 1, 3-5.");
    const first = Number(match[1]);
    const last = Number(match[2] ?? first);
    if (first < 1 || last < first || last > total) throw new Error("Choose pages between 1 and " + total + " in ascending ranges.");
    if (last - first + 1 > limit) throw new Error("Select " + limit + " pages or fewer for one job.");
    for (let page = first; page <= last; page++) {
      pages.add(page - 1);
      if (pages.size > limit) throw new Error("Select " + limit + " pages or fewer for one job.");
    }
  }
  return [...pages].sort((a, b) => a - b);
}

export function pdfPageFilename(stem: string, index: number, extension: string) {
  const safe = stem.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 150).replace(/[ .]+$/, "") || "document";
  return safe + "-page-" + String(index + 1).padStart(3, "0") + "." + extension;
}

