"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LockKeyhole, Settings2, Sparkles } from "lucide-react";
import { useState } from "react";
import { allowedKinds, documentToolIds, toolById, type DocumentToolId } from "@/lib/catalog";
import { maxDocumentBytes, maxRasterPages, maxTextPages } from "@/lib/pdf-options";
import { FileQueue, FileUploader } from "./files";
import { PdfPageRange, PdfRasterOptions, PdfSplitMode } from "./pdf-settings";
import { ProcessingQueue } from "./processing";
import { PageHeading } from "./tool-page";
import { ErrorState, FormatSelector } from "./ui";
import { useWorkspace } from "./workspace";

function DocumentWorkspace({ tool }: { tool: DocumentToolId }) {
  const { files, clearFiles, enqueue, ready } = useWorkspace();
  const kinds = allowedKinds[tool];
  const [order, setOrder] = useState<string[]>([]);
  const [sourceId, setSourceId] = useState<string>();
  const [pageSelection, setPageSelection] = useState<{ id: string; value: string }>();
  const [separate, setSeparate] = useState(false);
  const [format, setFormat] = useState("png");
  const [dpi, setDpi] = useState("150");
  const [pageSize, setPageSize] = useState("a4");
  const [error, setError] = useState<string>();
  const merge = tool === "pdf-merge";
  const makePdf = tool === "images-to-pdf";
  const split = tool === "pdf-split";
  const render = tool === "pdf-to-images";
  const text = tool === "pdf-to-text";
  const inspect = tool === "pdf-inspect";
  const combine = merge || makePdf;
  const positions = new Map(order.map((id, index) => [id, index]));
  const entries = files.filter((entry) => kinds.includes(entry.kind))
    .sort((a, b) => (positions.get(a.id) ?? order.length) - (positions.get(b.id) ?? order.length));
  const source = entries.find(({ id }) => id === sourceId) ?? entries[0];
  const range = pageSelection?.id === source?.id ? pageSelection?.value ?? "" : "";
  const selected = combine || inspect ? entries : source ? [source] : [];
  const tooLarge = !inspect && selected.reduce((sum, entry) => sum + entry.file.size, 0) > maxDocumentBytes;
  const action = {
    "pdf-merge": "Merge PDFs", "pdf-split": separate ? "Split PDF" : "Extract pages", "pdf-to-images": "Convert to images",
    "images-to-pdf": "Create PDF", "pdf-to-text": "Extract text", "pdf-inspect": "Inspect PDF",
  }[tool];

  function move(index: number, direction: number) {
    const next = entries.map(({ id }) => id);
    const target = index + direction;
    [next[index], next[target]] = [next[target], next[index]];
    setOrder(next);
  }

  function chooseSource(id: string) {
    setSourceId(id);
    setPageSelection(undefined);
    setError(undefined);
  }

  function process() {
    const options = (split ? { pdf: { pages: range, separate } }
      : render ? { format, pdf: { pages: range, dpi } }
      : text ? { pdf: { pages: range } }
      : makePdf ? { pdf: { pageSize } } : {});
    const result = enqueue(tool, options, selected, combine);
    setError(result.error ?? (result.ids.length ? undefined : "These files and settings are already queued."));
  }

  return <div className="tool-page-body">
    <div className="tool-work-grid">
      <div className="tool-upload-column">
        <FileUploader kinds={kinds} onSelect={combine || inspect ? undefined : (entry) => chooseSource(entry.id)}
          sizeHint={makePdf ? "Up to 100 MB combined" : "Up to 100 MB per PDF"} />
        <FileQueue entries={entries} onClear={() => { clearFiles(kinds); setOrder([]); setSourceId(undefined); setPageSelection(undefined); setError(undefined); }}
          onMove={combine ? move : undefined} />
      </div>
      <section className="panel tool-settings">
        <div className="panel-heading"><div className="heading-with-icon"><Settings2 size={19} /><h2>{merge ? "Merge order" : inspect ? "Document details" : "Output settings"}</h2></div></div>
        <div className="field-stack">
          {merge && <p className="helper-text">Add two or more PDFs. Use the arrows to set the order in the merged file. The combined limit is 100 MB.</p>}
          {inspect && <p className="helper-text">See the page count, first-page dimensions, and available document properties.</p>}
          {!combine && !inspect && entries.length > 1 && <FormatSelector label="Source PDF" value={source?.id ?? ""}
            options={entries.map(({ id, file }) => [id, file.name])} onChange={chooseSource} />}
          {(split || render || text) && <PdfPageRange value={range} disabled={!source}
            limit={text ? maxTextPages : render || (split && separate) ? maxRasterPages : undefined}
            onChange={(value) => {
              if (source) setPageSelection({ id: source.id, value });
              setError(undefined);
            }} />}
          {split && <PdfSplitMode separate={separate} onChange={setSeparate} />}
          {render && <PdfRasterOptions format={format} dpi={dpi} onFormat={setFormat} onDpi={setDpi} />}
          {makePdf && <>
            <FormatSelector label="Page size" value={pageSize} options={[["a4", "A4"], ["letter", "US Letter"]]} onChange={setPageSize} />
            <p className="helper-text">Each image fits on its own page. Use the arrows to set the page order.</p>
          </>}
          {text && <p className="helper-text">Scanned pages need OCR. Text from columns or tables may read in a different order.</p>}
          {(merge || split) && <p className="helper-text">Keep the original if you need to retain a valid digital signature.</p>}
        </div>
        <button className="button primary process-button" type="button" disabled={!ready || selected.length < (merge ? 2 : 1) || tooLarge}
          onClick={process}><Sparkles size={17} /> {action}</button>
        {(tooLarge || error) && <div className="tool-queue-error"><ErrorState>{tooLarge ? "Select up to 100 MB of files per job." : error}</ErrorState></div>}
        <p className="local-note"><LockKeyhole size={14} /> Processed on this device</p>
      </section>
    </div>
    <ProcessingQueue tool={tool} />
  </div>;
}

export function DocumentTools() {
  const query = useSearchParams().get("tool");
  const active = documentToolIds.find((id) => toolById[id].href.split("?tool=")[1] === query) ?? "pdf-merge";
  return <div className="inner-page">
    <PageHeading title="PDF & Document Tools" description="Work with PDFs and images directly on this device." tool={toolById[active]} />
    <nav className="tool-tabs" aria-label="Document tools">
      {documentToolIds.map((id) => <Link key={id} href={toolById[id].href} aria-current={id === active ? "page" : undefined}>{toolById[id].name}</Link>)}
    </nav>
    <DocumentWorkspace key={active} tool={active} />
  </div>;
}

