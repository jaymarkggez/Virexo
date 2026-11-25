import { Zip, ZipPassThrough } from "fflate";

export type BatchOutput = { blob: Blob; name: string };

function archiveName(name: string, used: Set<string>) {
  const leaf = name.split(/[\\/]/).at(-1) ?? "";
  const cleaned = leaf.normalize("NFC").replace(/[:*?"<>|\x00-\x1f\x7f]/g, "_").replace(/^[. ]+|[. ]+$/g, "") || "file";
  const dot = cleaned.lastIndexOf(".");
  const extension = dot > 0 && cleaned.length - dot <= 16 ? cleaned.slice(dot) : "";
  const base = extension ? cleaned.slice(0, dot) : cleaned;
  const reserved = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(cleaned);
  const stem = (reserved ? "_" : "") + Array.from(base).slice(0, 150).join("");
  let candidate = stem + extension;
  for (let number = 2; used.has(candidate.toLowerCase()); number++) candidate = stem + " (" + number + ")" + extension;
  used.add(candidate.toLowerCase());
  return candidate;
}

export async function createBatchArchive(outputs: BatchOutput[], byteLimit: number, signal: AbortSignal, onProgress: (value: number) => void) {
  signal.throwIfAborted();
  if (!outputs.length) throw new Error("There are no completed files to archive.");
  const total = outputs.reduce((bytes, item) => bytes + item.blob.size, 0);
  if (total > byteLimit) throw new Error("These files are too large for one ZIP. Download them individually.");
  const chunks: Blob[] = [];
  const used = new Set<string>();
  let written = 0;
  let percent = 0;
  let failure: Error | undefined;
  let finished = false;
  const zip = new Zip((error, chunk, final) => {
    if (error) failure = error;
    else {
      if (chunk.byteLength) chunks.push(new Blob([chunk]));
      finished = final;
    }
  });

  try {
    for (const output of outputs) {
      signal.throwIfAborted();
      const file = new ZipPassThrough(archiveName(output.name, used));
      zip.add(file);
      const reader = output.blob.stream().getReader();
      const abort = () => { void reader.cancel().catch(() => {}); };
      signal.addEventListener("abort", abort, { once: true });
      try {
        while (true) {
          const { value, done } = await reader.read();
          signal.throwIfAborted();
          if (done) break;
          file.push(value);
          if (failure) throw failure;
          written += value.byteLength;
          const next = Math.min(99, Math.floor(written * 100 / Math.max(1, total)));
          if (next > percent) {
            percent = next;
            onProgress(percent);
          }
        }
        file.push(new Uint8Array(), true);
        if (failure) throw failure;
      } finally {
        signal.removeEventListener("abort", abort);
        reader.releaseLock();
      }
    }
    signal.throwIfAborted();
    zip.end();
    if (failure) throw failure;
    if (!finished) throw new Error("The ZIP archive couldn’t be finished.");
    return new Blob(chunks, { type: "application/zip" });
  } finally {
    if (!finished) zip.terminate();
  }
}

