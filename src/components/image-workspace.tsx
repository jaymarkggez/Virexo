"use client";

import Link from "next/link";
import { ArrowLeft, Image as ImageIcon, LockKeyhole, Settings2, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { allowedKinds, toolById, type AdvancedImageToolId } from "@/lib/catalog";
import type { FileEntry } from "@/lib/files";
import { drawImageResult, openImage } from "@/lib/image";
import { defaultAdjustments, imageAspectRatio, imageFormats, imageOutputSize, type ImageOperation } from "@/lib/image-options";
import { FileUploader } from "./files";
import { CropControls, EditControls, ResizeControls, RotateControls } from "./image-controls";
import { FileInformation, ProcessingQueue } from "./processing";
import { PageHeading } from "./tool-page";
import { EmptyState, ErrorState, FormatSelector, QualitySelector } from "./ui";
import { useWorkspace } from "./workspace";

type LoadedImage = Awaited<ReturnType<typeof openImage>>;

const actions: Record<AdvancedImageToolId, string> = {
  "image-resize": "Resize image", "image-crop": "Crop image", "image-rotate": "Rotate image",
  "image-flip": "Flip image", "image-edit": "Apply edits", "image-background": "Apply background", "image-inspect": "Inspect metadata",
};

function initialOperation(tool: AdvancedImageToolId, bitmap: ImageBitmap): ImageOperation | undefined {
  switch (tool) {
    case "image-resize": return { kind: "resize", width: bitmap.width, height: bitmap.height };
    case "image-rotate": return { kind: "rotate", rotation: 0 };
    case "image-flip": return { kind: "flip", horizontal: false, vertical: false };
    case "image-edit": return { kind: "edit", adjustments: defaultAdjustments };
    case "image-background": return { kind: "background", color: "#ffffff" };
    default: return;
  }
}

function CanvasPreview({ bitmap, operation, format, label }: { bitmap: ImageBitmap; operation?: ImageOperation; format?: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!canvas.current) return;
      try {
        drawImageResult(canvas.current, bitmap, operation, format, 640);
        setError("");
      } catch {
        setError("This browser couldn’t render the selected preview.");
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [bitmap, format, operation]);
  return <div className="image-preview-frame">
    <canvas ref={canvas} hidden={Boolean(error)} role="img" aria-label={label} />
    {error && <p className="helper-text" role="status">{error}</p>}
  </div>;
}

function LoadedEditor({ tool, entry, loaded, onRemove, uploads }: {
  tool: AdvancedImageToolId; entry: FileEntry; loaded: LoadedImage; onRemove: () => void; uploads: ReactNode;
}) {
  const { enqueue, jobs, ready } = useWorkspace();
  const { bitmap, header } = loaded;
  const [operation, setOperation] = useState<ImageOperation | undefined>(() => initialOperation(tool, bitmap));
  const [format, setFormat] = useState("png");
  const [quality, setQuality] = useState(82);
  const [color, setColor] = useState("#ffffff");
  const [queueError, setQueueError] = useState("");
  const inspect = tool === "image-inspect";
  const pending = jobs.some((job) => job.entry?.id === entry.id && job.tool === tool && (job.status === "queued" || job.status === "processing"));
  let size: ReturnType<typeof imageOutputSize> | undefined;
  let validation = "";
  if (operation) {
    try { size = imageOutputSize(bitmap, operation); }
    catch (error) { validation = error instanceof Error ? error.message : "Check the image settings."; }
  }

  function enqueueImage() {
    const result = enqueue(tool, inspect ? {} : { format, quality, image: operation }, [entry]);
    setQueueError(result.error ?? "");
  }

  return <>
    <div className="tool-work-grid image-work-grid">
      <div className="tool-upload-column">
        {uploads}
        <section className="panel image-tool-panel" aria-label="Source image">
          <div className="panel-heading">
            <div className="heading-with-icon"><ImageIcon size={19} /><h2>Source image</h2></div>
            <button type="button" className="button secondary" onClick={onRemove}><X size={15} /> Remove image</button>
          </div>
          <div className="image-panel-body">
            {tool === "image-crop" ? <CropControls bitmap={bitmap} onChange={setOperation} />
              : <CanvasPreview bitmap={bitmap} label="Original image" />}
            <FileInformation details={{
              filename: entry.file.name, format: entry.format, size: entry.file.size, kind: "Image",
              width: bitmap.width, height: bitmap.height, aspectRatio: imageAspectRatio(bitmap.width, bitmap.height),
              color: inspect ? header.color : undefined, colorProfile: inspect ? header.profile : undefined,
            }} />
          </div>
        </section>
      </div>
      <section className="panel tool-settings image-tool-panel" aria-label={inspect ? "Image metadata" : "Image settings"}>
        <div className="panel-heading"><div className="heading-with-icon"><Settings2 size={19} /><h2>{inspect ? "Metadata inspection" : "Image settings"}</h2></div></div>
        <div className="field-stack">
          {inspect ? <p className="helper-text">Read available camera and exposure tags from the file. Location, dates, and device serial numbers are excluded.</p> : <>
            {tool === "image-resize" && <ResizeControls source={bitmap} onChange={setOperation} />}
            {operation?.kind === "rotate" && <>
              <RotateControls rotation={operation.rotation} onChange={(rotation) => setOperation({ kind: "rotate", rotation })} />
              <p className="helper-text">Rotation {operation.rotation}°</p>
            </>}
            {operation?.kind === "flip" && <div className="image-button-row">
              <label className="gif-loop"><input type="checkbox" checked={operation.horizontal}
                onChange={(event) => setOperation({ ...operation, horizontal: event.target.checked })} /> Flip horizontally</label>
              <label className="gif-loop"><input type="checkbox" checked={operation.vertical}
                onChange={(event) => setOperation({ ...operation, vertical: event.target.checked })} /> Flip vertically</label>
            </div>}
            {operation?.kind === "edit" && <EditControls values={operation.adjustments}
              onChange={(adjustments) => setOperation({ kind: "edit", adjustments })} />}
            {operation?.kind === "background" && <>
              <div className="image-button-row">
                <label className="image-color-label">Background color
                  <input type="color" value={color} disabled={operation.color === null} onChange={(event) => {
                    setColor(event.target.value);
                    setOperation({ kind: "background", color: event.target.value });
                  }} />
                </label>
                <label className="gif-loop"><input type="checkbox" checked={operation.color === null}
                  onChange={(event) => setOperation({ kind: "background", color: event.target.checked ? null : color })} /> Transparent canvas</label>
              </div>
              <p className="helper-text">The color fills transparent areas. Opaque pixels keep their original colors.</p>
            </>}
            <FormatSelector value={format} options={imageFormats} onChange={setFormat} />
            {format === "png" ? <p className="helper-text">PNG preserves transparency and uses lossless encoding.</p>
              : <QualitySelector value={quality} min={1} max={100} onChange={setQuality} />}
            {format === "jpeg" && <p className="helper-text">JPEG fills any remaining transparency with white.</p>}
            {size && <section className="image-live-output" aria-label="Output preview">
              <div><h3>Output preview</h3><p className="helper-text">{size.width} × {size.height} px</p></div>
              <CanvasPreview bitmap={bitmap} operation={operation} format={format} label="Edited preview" />
            </section>}
          </>}
          {validation && <ErrorState>{validation}</ErrorState>}
          {queueError && <ErrorState>{queueError}</ErrorState>}
        </div>
        <button type="button" className="button primary process-button" onClick={enqueueImage}
          disabled={!ready || pending || (!inspect && !size)}><Sparkles size={16} /> {actions[tool]}</button>
        <p className="local-note"><LockKeyhole size={14} /> Processed on this device</p>
      </section>
    </div>
  </>;
}

function SelectedImage({ tool, entry, onRemove, uploads }: { tool: AdvancedImageToolId; entry: FileEntry; onRemove: () => void; uploads: ReactNode }) {
  const [loaded, setLoaded] = useState<LoadedImage>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let bitmap: ImageBitmap | undefined;
    void openImage(entry).then((image) => {
      if (!active) { image.bitmap.close(); return; }
      bitmap = image.bitmap;
      setLoaded(image);
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : "The image couldn’t be opened.");
    });
    return () => { active = false; bitmap?.close(); };
  }, [entry]);

  if (loaded) return <LoadedEditor tool={tool} entry={entry} loaded={loaded} onRemove={onRemove} uploads={uploads} />;
  return <div className="tool-work-grid">
    <div className="tool-upload-column">{uploads}</div>
    <div className="panel image-load-state">
      {error ? <ErrorState>{error}</ErrorState> : <p role="status" className="helper-text">Reading image information…</p>}
      <button type="button" className="button secondary" onClick={onRemove}>Remove image</button>
    </div>
  </div>;
}

export function ImageWorkspacePage({ tool }: { tool: AdvancedImageToolId }) {
  const { files, removeFile } = useWorkspace();
  const [selectedId, setSelectedId] = useState<string | null>();
  const images = files.filter(({ kind }) => kind === "image");
  const selected = selectedId === undefined ? images[0] : images.find(({ id }) => id === selectedId);
  const config = toolById[tool];
  const uploads = <>
      <FileUploader kinds={allowedKinds[tool]} onSelect={({ id }) => setSelectedId(id)} />
      {images.length > (selected ? 1 : 0) ? <section className="panel image-source-picker">
        <FormatSelector label="Image from workspace" value={selected?.id ?? ""} options={[
          ...(!selected ? [["", "Choose an image"] as const] : []),
          ...images.map(({ id, file }) => [id, file.name] as const),
        ]} onChange={setSelectedId} />
      </section> : null}
  </>;

  return <div className="inner-page">
    <PageHeading title={config.name} description={config.description} tool={config} />
    <Link className="text-button" href="/image-tools"><ArrowLeft size={15} /> All image tools</Link>
    {selected ? <SelectedImage key={selected.id} tool={tool} entry={selected} uploads={uploads}
      onRemove={() => { removeFile(selected.id); setSelectedId(null); }} /> : <div className="tool-work-grid">
      <div className="tool-upload-column">{uploads}</div>
      <section className="panel"><EmptyState icon={ImageIcon} title="Choose an image">PNG, JPEG, and WebP are supported.</EmptyState></section>
    </div>}
    <ProcessingQueue tool={tool} />
  </div>;
}

