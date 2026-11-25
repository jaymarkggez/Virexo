"use client";

import { RotateCcw, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import ReactCrop, { centerCrop, makeAspectCrop, type PercentCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { drawImageResult } from "@/lib/image";
import {
  cropPixels, defaultAdjustments, imageAdjustments, maxImageSide, rotatedSize,
  type Adjustments, type ImageOperation, type ImageSize, type Rotation,
} from "@/lib/image-options";
import { usePreviewURL } from "./files";
import { FormatSelector, QualitySelector } from "./ui";

const presets = [
  ["1920x1080", "1920 × 1080"], ["1280x720", "1280 × 720"], ["1080x1080", "1080 × 1080"],
  ["1080x1350", "1080 × 1350"], ["1080x1920", "1080 × 1920"], ["800x800", "800 × 800"], ["custom", "Custom"],
] as const;

export function ResizeControls({ source, onChange }: { source: ImageSize; onChange: (value: ImageOperation) => void }) {
  const [width, setWidth] = useState(String(source.width));
  const [height, setHeight] = useState(String(source.height));
  const [percentage, setPercentage] = useState("100");
  const [preset, setPreset] = useState("custom");
  const [locked, setLocked] = useState(true);
  const ratio = source.width / source.height;

  useEffect(() => { onChange({ kind: "resize", width: Number(width), height: Number(height) }); }, [height, onChange, width]);

  function sizeInput(axis: "width" | "height", value: string) {
    setPreset("custom");
    const size = Number(value);
    if (axis === "width") {
      setWidth(value);
      if (locked) setHeight(String(Math.round(size / ratio)));
      setPercentage(value ? String(Math.round(size / source.width * 1000) / 10) : "");
    } else {
      setHeight(value);
      if (locked) setWidth(String(Math.round(size * ratio)));
      setPercentage(value ? String(Math.round(size / source.height * 1000) / 10) : "");
    }
  }

  function choosePreset(value: string) {
    setPreset(value);
    if (value === "custom") return;
    const [w, h] = value.split("x").map(Number);
    setWidth(String(w));
    setHeight(String(h));
    setPercentage(String(Math.round(w / source.width * 1000) / 10));
    if (w * source.height !== h * source.width) setLocked(false);
  }

  return <>
    <FormatSelector label="Preset dimensions" value={preset} options={presets} onChange={choosePreset} />
    <div className="gif-fields">
      <label className="field-label">Width (px)<input type="number" min={1} max={maxImageSide} step={1} value={width}
        onChange={(event) => sizeInput("width", event.target.value)} /></label>
      <label className="field-label">Height (px)<input type="number" min={1} max={maxImageSide} step={1} value={height}
        onChange={(event) => sizeInput("height", event.target.value)} /></label>
    </div>
    <label className="gif-loop"><input type="checkbox" checked={locked} onChange={(event) => {
      setLocked(event.target.checked);
      if (event.target.checked) {
        setHeight(String(Math.round(Number(width) / ratio)));
        setPreset("custom");
      }
    }} /> Lock aspect ratio</label>
    <label className="field-label">Resize percentage<input type="number" min="0.01" step="0.1" value={percentage} onChange={(event) => {
      const value = event.target.value;
      setPercentage(value);
      setPreset("custom");
      setWidth(String(Math.round(source.width * Number(value) / 100)));
      setHeight(String(Math.round(source.height * Number(value) / 100)));
    }} /></label>
    <p className="helper-text">Preset dimensions apply exactly. A preset with a different shape unlocks the aspect ratio.</p>
  </>;
}

export function RotateControls({ rotation, onChange }: { rotation: Rotation; onChange: (value: Rotation) => void }) {
  const add = (angle: number) => onChange((rotation + angle) % 360 as Rotation);
  return <div className="image-button-row">
    <button type="button" className="button secondary" onClick={() => add(90)}><RotateCw size={16} /> 90° clockwise</button>
    <button type="button" className="button secondary" onClick={() => add(270)}><RotateCcw size={16} /> 90° counterclockwise</button>
    <button type="button" className="button secondary" onClick={() => add(180)}>180°</button>
  </div>;
}

const filterPresets = {
  original: defaultAdjustments,
  vivid: { ...defaultAdjustments, brightness: 8, contrast: 14, saturation: 32 },
  monochrome: { ...defaultAdjustments, grayscale: 100 },
  sepia: { ...defaultAdjustments, sepia: 100 },
};
const filterOptions = [["original", "Original"], ["vivid", "Vivid"], ["monochrome", "Monochrome"], ["sepia", "Sepia"], ["custom", "Custom"]] as const;

export function EditControls({ values, onChange }: { values: Adjustments; onChange: (value: Adjustments) => void }) {
  const [preset, setPreset] = useState("original");
  return <>
    <FormatSelector label="Filter preset" value={preset} options={filterOptions} onChange={(value) => {
      setPreset(value);
      if (value !== "custom") onChange(filterPresets[value as keyof typeof filterPresets]);
    }} />
    <div className="gif-fields">
      {(Object.keys(imageAdjustments) as (keyof Adjustments)[]).map((key) => {
        const [label, min, max] = imageAdjustments[key];
        return <QualitySelector key={key} label={label} min={min} max={max} value={values[key]}
          onChange={(value) => { setPreset("custom"); onChange({ ...values, [key]: value }); }} />;
      })}
    </div>
    <button type="button" className="button secondary" onClick={() => { setPreset("original"); onChange(defaultAdjustments); }}>Reset adjustments</button>
  </>;
}

const cropRatios = [["free", "Free crop"], ["1:1", "Square (1:1)"], ["4:3", "4:3"], ["16:9", "16:9"], ["3:2", "3:2"], ["9:16", "9:16"], ["custom", "Custom aspect ratio"]] as const;
const freeCrop: PercentCrop = { unit: "%", x: 10, y: 10, width: 80, height: 80 };

function centeredCrop(frame: ImageSize, ratio: number | undefined) {
  return ratio ? centerCrop(makeAspectCrop({ unit: "%", width: 80 }, ratio, frame.width, frame.height), frame.width, frame.height) : freeCrop;
}

export function CropControls({ bitmap, onChange }: { bitmap: ImageBitmap; onChange: (value: ImageOperation | undefined) => void }) {
  const [image, setImage] = useState<Blob>();
  const [error, setError] = useState("");
  const [crop, setCrop] = useState<PercentCrop>(freeCrop);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [ratioOption, setRatioOption] = useState("free");
  const [customWidth, setCustomWidth] = useState("1");
  const [customHeight, setCustomHeight] = useState("1");
  const url = usePreviewURL(image);
  const frame = rotatedSize(bitmap, rotation);

  function ratioFor(value: string, width = customWidth, height = customHeight) {
    if (value === "free") return;
    const [w, h] = value === "custom" ? [Number(width), Number(height)] : value.split(":").map(Number);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 && Number.isFinite(w / h) && w / h > 0) return w / h;
  }

  const aspect = ratioFor(ratioOption);
  const valid = ratioOption !== "custom" || aspect !== undefined;

  useEffect(() => {
    let active = true;
    const canvas = document.createElement("canvas");
    function release() {
      canvas.width = 1;
      canvas.height = 1;
    }
    try {
      drawImageResult(canvas, bitmap, undefined, "png", 680);
      canvas.toBlob((blob) => {
        release();
        if (!active) return;
        if (blob) setImage(blob);
        else setError("The crop preview couldn’t be created.");
      }, "image/png");
    } catch {
      release();
      setError("The crop preview couldn’t be created.");
    }
    return () => { active = false; };
  }, [bitmap]);

  useEffect(() => {
    const region = valid && url ? cropPixels(crop, rotatedSize(bitmap, rotation)) : undefined;
    onChange(region ? { kind: "crop", rotation, ...region } : undefined);
  }, [bitmap, crop, onChange, rotation, url, valid]);

  function changeCustom(axis: "width" | "height", value: string) {
    if (axis === "width") setCustomWidth(value);
    else setCustomHeight(value);
    const ratio = ratioFor("custom", axis === "width" ? value : customWidth, axis === "height" ? value : customHeight);
    if (ratio) setCrop(centeredCrop(frame, ratio));
  }

  const displayWidth = Math.max(1, Math.floor(Math.min(520, 380 * frame.width / frame.height)));
  return <div className="image-crop-workspace">
    <div className="image-crop-stage">
      {!url && <p className="helper-text" role="status">{error || "Preparing crop preview…"}</p>}
      {url && <ReactCrop crop={crop} aspect={aspect} onChange={(_, percent) => setCrop(percent)}
        style={{ width: "min(100%, " + displayWidth + "px)" }}>
        <div className="image-crop-picture" style={{ aspectRatio: frame.width + " / " + frame.height }}>
          <img src={url} alt="Source image for cropping" draggable={false}
            style={{ width: bitmap.width / frame.width * 100 + "%", transform: "translate(-50%, -50%) rotate(" + rotation + "deg)" }} />
        </div>
      </ReactCrop>}
    </div>
    <p className="helper-text">Drag the selection to move it. Drag a handle to resize it.</p>
    <FormatSelector label="Crop aspect ratio" value={ratioOption} options={cropRatios} onChange={(value) => {
      setRatioOption(value);
      setCrop(centeredCrop(frame, ratioFor(value)));
    }} />
    {ratioOption === "custom" && <div className="gif-fields">
      <label className="field-label">Aspect width<input type="number" min="0.01" step="any" value={customWidth}
        onChange={(event) => changeCustom("width", event.target.value)} /></label>
      <label className="field-label">Aspect height<input type="number" min="0.01" step="any" value={customHeight}
        onChange={(event) => changeCustom("height", event.target.value)} /></label>
    </div>}
    {!valid && <p role="status" className="helper-text">Enter positive values for both sides of the aspect ratio.</p>}
    <RotateControls rotation={rotation} onChange={(value) => {
      setRotation(value);
      setCrop(centeredCrop(rotatedSize(bitmap, value), aspect));
    }} />
  </div>;
}

