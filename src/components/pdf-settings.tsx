import { useId } from "react";
import { pdfResolutions } from "@/lib/pdf-options";
import { FormatSelector } from "./ui";

export function PdfPageRange({ value, onChange, limit, disabled }: {
  value: string; onChange: (value: string) => void; limit?: number; disabled?: boolean;
}) {
  const hint = useId();
  return <>
    <label className="field-label">Pages
      <input value={value} type="text" placeholder="All pages" maxLength={4000} disabled={disabled}
        onChange={(event) => onChange(event.target.value)} aria-describedby={hint} />
    </label>
    <p className="helper-text" id={hint}>Leave blank for all pages, or enter a range such as 1, 3-5.
      {limit && " Up to " + limit + " pages per PDF."}</p>
  </>;
}

export function PdfSplitMode({ separate, onChange }: { separate: boolean; onChange: (value: boolean) => void }) {
  return <FormatSelector label="Split mode" value={separate ? "separate" : "one"}
    options={[["one", "Selected pages in one PDF"], ["separate", "One PDF per page (ZIP for multiple pages)"]]}
    onChange={(value) => onChange(value === "separate")} />;
}

export function PdfRasterOptions({ format, dpi, onFormat, onDpi }: {
  format: string; dpi: string; onFormat: (value: string) => void; onDpi: (value: string) => void;
}) {
  return <>
    <FormatSelector value={format} options={[["png", "PNG"], ["jpeg", "JPEG"]]} onChange={onFormat} />
    <FormatSelector label="Resolution" value={dpi} options={pdfResolutions.map((value) => [value, value + " DPI"])} onChange={onDpi} />
    <p className="helper-text">Multiple images from one PDF are saved together in a ZIP file.</p>
  </>;
}

