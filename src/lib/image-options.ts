export const maxImageSide = 8192;
export const maxImagePixels = 40_000_000;
export const imageFormats = [["webp", "WebP"], ["jpeg", "JPEG (.jpg)"], ["png", "PNG"]] as const;

export type ImageSize = { width: number; height: number };
export type ImageArea = ImageSize & { x: number; y: number };
export type Rotation = 0 | 90 | 180 | 270;
export const imageAdjustments = {
  brightness: ["Brightness", -100, 100],
  contrast: ["Contrast", -100, 100],
  saturation: ["Saturation", -100, 100],
  blur: ["Blur", 0, 16],
  grayscale: ["Grayscale", 0, 100],
  sepia: ["Sepia", 0, 100],
} as const;
export type Adjustments = Record<keyof typeof imageAdjustments, number>;

export const defaultAdjustments: Adjustments = { brightness: 0, contrast: 0, saturation: 0, blur: 0, grayscale: 0, sepia: 0 };
export type ImageOperation =
  | ({ kind: "resize" } & ImageSize)
  | ({ kind: "crop"; rotation: Rotation } & ImageArea)
  | { kind: "rotate"; rotation: Rotation }
  | { kind: "flip"; horizontal: boolean; vertical: boolean }
  | { kind: "edit"; adjustments: Adjustments }
  | { kind: "background"; color: string | null };

export function validateImageSize({ width, height }: ImageSize) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error("Enter positive whole-number dimensions.");
  }
  if (width > maxImageSide || height > maxImageSide || width * height > maxImagePixels) {
    throw new Error("Images can be up to 8,192 pixels per side and 40 megapixels.");
  }
}

export function rotatedSize(size: ImageSize, rotation: Rotation) {
  if (![0, 90, 180, 270].includes(rotation)) throw new Error("Choose a supported rotation.");
  return rotation === 90 || rotation === 270 ? { width: size.height, height: size.width } : size;
}

export function imageOutputSize(source: ImageSize, operation?: ImageOperation): ImageSize {
  validateImageSize(source);
  if (!operation) return source;
  switch (operation.kind) {
    case "resize":
      validateImageSize(operation);
      return { width: operation.width, height: operation.height };
    case "rotate":
      return rotatedSize(source, operation.rotation);
    case "crop": {
      const frame = rotatedSize(source, operation.rotation);
      const { width, height, x, y } = operation;
      validateImageSize(operation);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || width + x > frame.width || height + y > frame.height) {
        throw new Error("Keep the crop inside the image.");
      }
      return { width, height };
    }
    case "edit":
      for (const key of Object.keys(imageAdjustments) as (keyof Adjustments)[]) {
        const [, minimum, maximum] = imageAdjustments[key];
        const value = operation.adjustments[key];
        if (!Number.isFinite(value) || value < minimum || value > maximum) throw new Error("Choose valid adjustment values.");
      }
      return source;
    case "background":
      if (operation.color !== null && !/^#[a-f\d]{6}$/i.test(operation.color)) throw new Error("Choose a valid background color.");
      return source;
    case "flip":
      return source;
  }
}

export function cropPixels(area: ImageArea, source: ImageSize): ImageArea | undefined {
  if (area.width <= 0 || area.height <= 0) return;
  const x = Math.max(0, Math.min(source.width - 1, Math.round(area.x / 100 * source.width)));
  const y = Math.max(0, Math.min(source.height - 1, Math.round(area.y / 100 * source.height)));
  const right = Math.min(source.width, Math.round((area.x + area.width) / 100 * source.width));
  const bottom = Math.min(source.height, Math.round((area.y + area.height) / 100 * source.height));
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

export function imageAspectRatio(width: number, height: number) {
  let a = width;
  let b = height;
  while (b) [a, b] = [b, a % b];
  return width / a + ":" + height / a;
}

