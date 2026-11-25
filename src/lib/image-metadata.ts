const fields = [
  ["Make", "Camera make"], ["Model", "Camera model"], ["Orientation", "Orientation"],
  ["ExposureTime", "Exposure time"], ["FNumber", "Aperture"], ["ISO", "ISO"],
  ["FocalLength", "Focal length"], ["ColorSpace", "EXIF color space"],
] as const;

export async function readSafeExif(file: File, format: string): Promise<[string, string][]> {
  if (format !== "JPEG" && format !== "JPG" && format !== "PNG") return [];
  try {
    const { parse } = await import("exifr");
    const bytes = new Uint8Array(await file.slice(0, 2 * 1024 * 1024).arrayBuffer());
    const tags = await parse(bytes, {
      pick: fields.map(([key]) => key), gps: false, ifd1: false, interop: false,
      xmp: false, iptc: false, icc: false, jfif: false,
    });
    if (!tags) return [];
    return fields.flatMap(([key, label]) => {
      const value: unknown = tags[key];
      if (typeof value !== "string" && (typeof value !== "number" || !Number.isFinite(value))) return [];
      const text = String(value).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, 100);
      return text ? [[label, text]] : [];
    });
  } catch { return []; }
}

