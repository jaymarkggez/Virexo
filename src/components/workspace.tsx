"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { allowedKinds, type FileKind, type ToolId } from "@/lib/catalog";
import type { RemoteFile } from "@/lib/download-source";
import { createId, maxFiles, validateFile, type FileEntry } from "@/lib/files";
import { gifSettingsKey } from "@/lib/gif";
import { maxHistoryItems, maxQueueJobs, maxRetainedOutputBytes, retainedOutputBytes, type HistoryItem, type Job, type JobOptions, type JobOutcome, type JobResult } from "@/lib/job";
import { Processor } from "@/lib/processor";
import { themeCacheKey } from "@/lib/theme";
import { clearSavedHistory, defaultPreferences, deleteSavedHistoryItem, readWorkspace, saveHistoryItem, savePreferences, type Preferences } from "@/lib/storage";
import { useDownloadManager } from "./download-manager";

function useWorkspaceState() {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const historyRef = useRef<HistoryItem[]>([]);
  const staged = useRef<FileEntry[]>([]);
  const stagedSources = useRef(new Map<string, string>());
  const queue = useRef<Job[]>([]);
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [ready, setReady] = useState(false);
  const [storageNotice, setStorageNotice] = useState("");
  const prefs = useRef(preferences);
  const processor = useRef<Processor | null>(null);
  const running = useRef<{ id: string; controller: AbortController } | null>(null);
  const fileEpoch = useRef(0);
  const preferenceWrites = useRef(Promise.resolve());
  const historyWrites = useRef(Promise.resolve());
  const queuePaused = retainedOutputBytes(jobs) >= maxRetainedOutputBytes;

  const replaceFiles = useCallback((next: FileEntry[]) => {
    staged.current = next;
    const remaining = new Set(next.map(({ id }) => id));
    for (const id of stagedSources.current.keys()) {
      if (!remaining.has(id)) stagedSources.current.delete(id);
    }
    setFiles(next);
  }, []);

  const changeJobs = useCallback((change: (current: Job[]) => Job[]) => {
    queue.current = change(queue.current);
    setJobs(queue.current);
  }, []);

  const changeHistory = useCallback((change: (current: HistoryItem[]) => HistoryItem[]) => {
    historyRef.current = change(historyRef.current);
    setHistory(historyRef.current);
  }, []);

  useEffect(() => {
    let alive = true;
    readWorkspace().then((data) => {
      if (!alive) return;
      changeHistory((current) => {
        const currentIds = new Set(current.map((item) => item.id));
        return [...current, ...data.history.filter((item) => !currentIds.has(item.id))].slice(0, maxHistoryItems);
      });
      prefs.current = data.preferences;
      setPreferences(data.preferences);
    }).catch(() => {
      if (!alive) return;
      try {
        const theme = localStorage.getItem(themeCacheKey);
        if (theme === "dark" || theme === "light" || theme === "system") {
          prefs.current = { ...defaultPreferences, theme };
          setPreferences(prefs.current);
        }
      } catch {}
      setStorageNotice("Browser storage is unavailable. History and settings may be limited to this session.");
    }).finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [changeHistory]);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(themeCacheKey, preferences.theme); } catch {}
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      document.documentElement.dataset.theme = preferences.theme === "system"
        ? (media.matches ? "dark" : "light")
        : preferences.theme;
    }
    apply();
    if (preferences.theme === "system") media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [preferences.theme, ready]);

  const updatePreferences = useCallback((change: Partial<Preferences>) => {
    const value = { ...prefs.current, ...change };
    prefs.current = value;
    setPreferences(value);
    preferenceWrites.current = preferenceWrites.current.then(() => savePreferences(value)).catch(() => {
      setStorageNotice("Your browser couldn’t save the settings. They still apply to this session.");
    });
  }, []);

  const addFiles = useCallback(async (incoming: File[], kinds: FileKind[], onAdded?: (entries: FileEntry[]) => void) => {
    const epoch = fileEpoch.current;
    const results = await Promise.allSettled(incoming.slice(0, maxFiles).map((file) => validateFile(file, kinds)));
    const valid: FileEntry[] = [];
    const errors = results.flatMap((result, index) => {
      if (result.status === "fulfilled") {
        valid.push(result.value);
        return [];
      }
      return [incoming[index].name + " — " + (result.reason instanceof Error ? result.reason.message : "Could not read the file.")];
    });
    if (epoch !== fileEpoch.current) return [];
    const remaining = maxFiles - staged.current.length;
    if (valid.length > remaining || incoming.length > maxFiles) {
      errors.unshift("You can select up to 30 files at a time. Remove some files to add more.");
    }
    if (remaining > 0 && valid.length > 0) {
      const added = valid.slice(0, remaining);
      replaceFiles([...staged.current, ...added]);
      onAdded?.(added);
    }
    return errors;
  }, [replaceFiles]);

  const stageDownloaded = useCallback((entry: FileEntry, media: RemoteFile) => {
    // Reuse a source only when its strong HTTP validator identifies the same version.
    const version = media.etag && /^"[^"]*"$/.test(media.etag)
      ? JSON.stringify([media.source.url, media.etag, entry.file.size]) : undefined;
    if (staged.current.some(({ id }) => id === entry.id || (version && stagedSources.current.get(id) === version))) return;
    if (staged.current.length >= maxFiles) return "The file selection is full. Remove a selected file and retry.";
    if (version) stagedSources.current.set(entry.id, version);
    replaceFiles([...staged.current, entry]);
  }, [replaceFiles]);

  const removeFile = useCallback((id: string) => replaceFiles(staged.current.filter((entry) => entry.id !== id)), [replaceFiles]);
  const clearFiles = useCallback((kinds?: FileKind[]) => {
    fileEpoch.current++;
    replaceFiles(kinds ? staged.current.filter((entry) => !kinds.includes(entry.kind)) : []);
  }, [replaceFiles]);

  const enqueue = useCallback((tool: ToolId, options: JobOptions, entries: FileEntry[], combine = false, batchId?: string) => {
    const pending = queue.current.filter((job) => job.tool === tool && (job.status === "queued" || job.status === "processing")
      && job.options.format === options.format && job.options.quality === options.quality && job.options.resolution === options.resolution
      && gifSettingsKey(job.options.gif) === gifSettingsKey(options.gif)
      && JSON.stringify(job.options.image) === JSON.stringify(options.image)
      && job.options.audioBitrate === options.audioBitrate
      && JSON.stringify(job.options.audioEdit) === JSON.stringify(options.audioEdit)
      && JSON.stringify(job.options.pdf) === JSON.stringify(options.pdf));
    const compatible = entries.filter((entry) => allowedKinds[tool].includes(entry.kind));
    if (!compatible.length) return { ids: [] };
    const batches = combine ? [compatible] : compatible.map((entry) => [entry]);
    const available = batches.filter(([entry, ...rest]) => !pending.some((job) =>
      job.entry?.id === entry.id && (job.additionalEntries?.length ?? 0) === rest.length
      && rest.every((item, index) => job.additionalEntries?.[index].id === item.id)));
    if (batchId && available.length !== batches.length) {
      return { ids: [], error: "Some selected files already have this operation queued with the same settings." };
    }
    if (!available.length) return { ids: [] };
    if (queue.current.length + available.length > maxQueueJobs) {
      return { ids: [], error: "The queue is full. Save any results you need and clear finished jobs before adding this batch." };
    }
    const additions: Job[] = available.map(([entry, ...rest]) => ({
      id: createId(), batchId, entry, additionalEntries: rest.length ? rest : undefined,
      filename: entry.file.name + (rest.length ? " + " + rest.length + (rest.length === 1 ? " file" : " files") : ""),
      originalSize: rest.reduce((size, item) => size + item.file.size, entry.file.size), tool, options,
      status: "queued", createdAt: Date.now(),
    }));
    changeJobs((current) => [...current, ...additions]);
    return { ids: additions.map((job) => job.id) };
  }, [changeJobs]);

  const recordHistory = useCallback((item: HistoryItem) => {
    if (!prefs.current.saveHistory) return;
    changeHistory((current) => [item, ...current.filter((entry) => entry.id !== item.id)].slice(0, maxHistoryItems));
    historyWrites.current = historyWrites.current.then(() => saveHistoryItem(item)).catch(() => {
      setStorageNotice("Your browser couldn’t save processing history. It is still available for this session.");
    });
  }, [changeHistory]);

  const record = useCallback((job: Job, status: JobOutcome, result?: JobResult, error?: string) => {
    recordHistory({
      id: job.id, batchId: job.batchId, tool: job.tool, filename: job.filename, originalSize: job.originalSize,
      status, createdAt: job.createdAt, finishedAt: Date.now(), error, options: job.options,
      inputIds: job.entry ? [job.entry.id, ...(job.additionalEntries ?? []).map(({ id }) => id)] : undefined,
      ...result && ("blob" in result
        ? { outputSize: result.blob.size, outputName: result.name }
        : { details: { ...result.details, exif: undefined } }),
    });
  }, [recordHistory]);

  const clearHistory = useCallback(async (id?: string) => {
    const removed = new Set(historyRef.current.filter((item) => id === undefined || item.id === id));
    const deletion = historyWrites.current.then(() => id === undefined ? clearSavedHistory() : deleteSavedHistoryItem(id));
    historyWrites.current = deletion.catch(() => {});
    await deletion;
    changeHistory((current) => current.filter((item) => !removed.has(item)));
  }, [changeHistory]);

  const cancelJobs = useCallback((matches: (job: Job) => boolean) => {
    const queued = queue.current.filter((job) => job.status === "queued" && matches(job));
    if (queued.length) {
      const ids = new Set(queued.map(({ id }) => id));
      changeJobs((current) => current.map((job) => ids.has(job.id)
        ? { ...job, entry: undefined, additionalEntries: undefined, paused: undefined, status: "canceled" } : job));
      queued.forEach((job) => record(job, "canceled"));
    }
    const active = running.current;
    if (active && queue.current.some((job) => job.id === active.id && matches(job))) active.controller.abort();
  }, [changeJobs, record]);

  const cancel = useCallback((id: string) => cancelJobs((job) => job.id === id), [cancelJobs]);
  const cancelBatch = useCallback((id: string) => cancelJobs((job) => job.batchId === id), [cancelJobs]);

  const retryJobs = useCallback((matches: (job: Job) => boolean) => {
    changeJobs((current) => {
      const paused = new Set(current.filter((job) => job.status === "queued" && job.paused).map((job) => job.batchId));
      return current.map((job) => job.status === "failed" && job.entry && matches(job)
        ? { ...job, status: "queued", paused: paused.has(job.batchId), error: undefined, progress: undefined, message: undefined }
        : job);
    });
  }, [changeJobs]);

  const retry = useCallback((id: string) => retryJobs((job) => job.id === id), [retryJobs]);
  const retryBatch = useCallback((id: string) => retryJobs((job) => job.batchId === id), [retryJobs]);

  const pauseBatch = useCallback((id: string, paused: boolean) => {
    changeJobs((current) => current.map((job) => job.batchId === id && job.status === "queued" ? { ...job, paused } : job));
  }, [changeJobs]);

  const clearFinished = useCallback((tool?: ToolId, batchId?: string) => {
    changeJobs((current) => current.filter((job) => (tool !== undefined && job.tool !== tool)
      || (batchId !== undefined && job.batchId !== batchId) || job.status === "queued" || job.status === "processing"));
  }, [changeJobs]);

  const removeJob = useCallback((id: string) => {
    changeJobs((current) => current.filter((job) => job.id !== id || job.status === "queued" || job.status === "processing"));
  }, [changeJobs]);

  useEffect(() => {
    return () => {
      const active = running.current;
      running.current = null;
      active?.controller.abort();
      processor.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (running.current || !ready || retainedOutputBytes(queue.current) >= maxRetainedOutputBytes) return;
    const job = queue.current.find((item) => item.status === "queued" && !item.paused);
    if (!job?.entry) return;
    const controller = new AbortController();
    const { signal } = controller;
    running.current = { id: job.id, controller };
    processor.current ??= new Processor();
    function update(change: Partial<Job>) {
      changeJobs((current) => current.map((item) => item.id === job!.id ? { ...item, ...change } : item));
    }
    function finish(status: JobOutcome, result?: JobResult, error?: string) {
      if (running.current?.id !== job!.id) return;
      running.current = null;
      update({
        status, result, error, progress: undefined, message: undefined,
        entry: status === "failed" ? job!.entry : undefined,
        additionalEntries: status === "failed" ? job!.additionalEntries : undefined,
      });
      record(job!, status, result, error);
    }
    update({ status: "processing" });
    processor.current.run(job.entry, job.tool, job.options, (message, progress) => {
      if (!signal.aborted) update({ message, progress });
    }, signal, job.additionalEntries).then((result) => {
      if (signal.aborted) finish("canceled");
      else finish("completed", result);
    }).catch((error) => {
      if (signal.aborted) finish("canceled");
      else finish("failed", undefined, error instanceof Error ? error.message : "Processing failed.");
    });
  }, [jobs, ready, changeJobs, record]);

  const downloadManager = useDownloadManager({ jobs, enqueue, stage: stageDownloaded, cancel, retry }, recordHistory, ready);
  return { files, jobs, history, preferences, ready, storageNotice, queuePaused, addFiles, removeFile, clearFiles,
    enqueue, cancel, cancelBatch, retry, retryBatch, pauseBatch, clearFinished, removeJob, clearHistory, updatePreferences, ...downloadManager };
}

const Workspace = createContext<ReturnType<typeof useWorkspaceState> | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  return <Workspace.Provider value={useWorkspaceState()}>{children}</Workspace.Provider>;
}

export function useWorkspace() {
  const context = useContext(Workspace);
  if (!context) throw new Error("Virexo workspace is unavailable.");
  return context;
}
