import type { FileEntry } from "./files";
import type { JobOptions, JobResult, ToolId } from "./job";
import { readImageHeader } from "./image-header";
import { readSafeExif } from "./image-metadata";
import { defaultAdjustments, imageAspectRatio, imageOutputSize, validateImageSize, type ImageOperation, type ImageSize } from "./image-options";

type Canvas = OffscreenCanvas | HTMLCanvasElement;
type CanvasContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
type MakeCanvas = (width: number, height: number) => Canvas;

function fit(size: ImageSize, maximum: number) {
  const scale = Math.min(1, maximum / Math.max(size.width, size.height));
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

export async function openImage(entry: FileEntry) {
  const header = await readImageHeader(entry.file, entry.format);
  if (typeof createImageBitmap === "undefined") throw new Error("This browser doesn’t support local image processing.");
  const bitmap = await createImageBitmap(entry.file).catch(() => {
    throw new Error("The browser couldn’t decode this image. The file may be damaged.");
  });
  try {
    validateImageSize(bitmap);
    return { bitmap, header };
  } catch (error) {
    bitmap.close();
    throw error;
  }
}

export function drawImageResult(canvas: Canvas, bitmap: ImageBitmap, operation?: ImageOperation, format = "png", previewLimit?: number) {
  const output = imageOutputSize(bitmap, operation);
  const size = previewLimit ? fit(output, previewLimit) : output;
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d") as CanvasContext | null;
  if (!ctx) throw new Error("This browser couldn’t create an image canvas.");
  const background = operation?.kind === "background" ? operation.color : null;
  if (background || format === "jpeg") {
    ctx.fillStyle = background ?? "#ffffff";
    ctx.fillRect(0, 0, size.width, size.height);
  }

  ctx.imageSmoothingQuality = "high";
  const scale = size.width / output.width;
  ctx.scale(scale, size.height / output.height);
  if (operation?.kind === "edit") {
    const { adjustments } = operation;
    if (Object.keys(defaultAdjustments).some((key) => adjustments[key as keyof typeof adjustments] !== 0)) {
      if (typeof ctx.filter !== "string") throw new Error("CANVAS_FILTER_UNAVAILABLE");
      const { brightness, contrast, saturation, blur, grayscale, sepia } = adjustments;
      ctx.filter = "brightness(" + (100 + brightness) + "%) contrast(" + (100 + contrast) + "%) saturate("
        + (100 + saturation) + "%) blur(" + blur * scale + "px) grayscale(" + grayscale + "%) sepia(" + sepia + "%)";
    }
  }
  if (operation?.kind === "crop") ctx.translate(-operation.x, -operation.y);
  if (operation?.kind === "rotate" || operation?.kind === "crop") {
    switch (operation.rotation) {
      case 90:
        ctx.translate(bitmap.height, 0);
        ctx.rotate(Math.PI / 2);
        break;
      case 180:
        ctx.translate(bitmap.width, bitmap.height);
        ctx.rotate(Math.PI);
        break;
      case 270:
        ctx.translate(0, bitmap.width);
        ctx.rotate(-Math.PI / 2);
        break;
    }
  }
  if (operation?.kind === "flip") {
    ctx.translate(operation.horizontal ? bitmap.width : 0, operation.vertical ? bitmap.height : 0);
    ctx.scale(operation.horizontal ? -1 : 1, operation.vertical ? -1 : 1);
  }
  if (operation?.kind === "resize") ctx.drawImage(bitmap, 0, 0, output.width, output.height);
  else ctx.drawImage(bitmap, 0, 0);
}

export async function encodeImage(canvas: Canvas, type: string, quality?: number) {
  const blob = "convertToBlob" in canvas
    ? await canvas.convertToBlob({ type, quality })
    : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  if (!blob?.size || blob.type !== type) throw new Error("This browser couldn’t encode the selected image format.");
  return blob;
}

async function comparisonPreview(bitmap: ImageBitmap, blob: Blob, canvas: Canvas) {
  const size = fit(bitmap, 440);
  let result: ImageBitmap | undefined;
  try {
    drawImageResult(canvas, bitmap, undefined, "png", 440);
    const originalPreview = await encodeImage(canvas, "image/png");
    result = await createImageBitmap(blob, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: "high" });
    drawImageResult(canvas, result);
    return { originalPreview, outputPreview: await encodeImage(canvas, "image/png") };
  } catch {
    return {};
  } finally {
    result?.close();
  }
}

const suffixes: Record<ImageOperation["kind"], string> = {
  resize: "-resized", crop: "-cropped", rotate: "-rotated", flip: "-flipped", edit: "-edited", background: "-background",
};

export async function imageTask(entry: FileEntry, tool: ToolId, options: JobOptions, createCanvas: MakeCanvas): Promise<JobResult> {
  const { bitmap, header } = await openImage(entry);
  try {
    const { width, height } = bitmap;
    if (tool === "inspect" || tool === "image-inspect") {
      const exif = tool === "image-inspect" ? await readSafeExif(entry.file, entry.format) : undefined;
      return { details: {
        filename: entry.file.name, format: entry.format, size: entry.file.size, kind: "Image", width, height,
        aspectRatio: imageAspectRatio(width, height), color: header.color, colorProfile: header.profile, exif,
      } };
    }
    const format = options.format === "original" || !options.format
      ? entry.format.toLowerCase().replace(/^jpg$/, "jpeg") : options.format;
    if (!["png", "jpeg", "webp"].includes(format)) throw new Error("Choose a supported image format.");
    const quality = options.quality ?? 82;
    if (!Number.isFinite(quality) || quality < 1 || quality > 100) throw new Error("Choose image quality from 1 to 100.");
    const canvas = createCanvas(1, 1);
    try {
      drawImageResult(canvas, bitmap, options.image, format);
      const blob = await encodeImage(canvas, "image/" + format, quality / 100);
      const stem = entry.file.name.replace(/\.[^.]+$/, "") || "image";
      const suffix = options.image ? suffixes[options.image.kind] : tool === "image-compress" ? "-compressed" : "-converted";
      const previews = tool === "image-convert" || tool === "image-compress" ? await comparisonPreview(bitmap, blob, canvas) : {};
      return { blob, name: stem + suffix + "." + (format === "jpeg" ? "jpg" : format), ...previews };
    } finally {
      canvas.width = 1;
      canvas.height = 1;
    }
  } finally {
    bitmap.close();
  }
}

