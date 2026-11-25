"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { trackDownloadProgress, type DownloadJob } from "@/lib/download-job";
import { bufferedDownloadLimit, DownloaderError, type RemoteFile } from "@/lib/download-source";
import { chooseDownloadDestination, downloadOriginal, downloaderMessage, fetchForConversion, type MediaAnalysis } from "@/lib/downloader";
import { createId, type FileEntry } from "@/lib/files";
import type { DownloadOutcome, HistoryItem, Job, JobOptions, ToolId } from "@/lib/job";
import { downloadBlob } from "./ui";

type Request = { kind: "original" } | { kind: "process"; tool: ToolId; options: JobOptions } | { kind: "stage"; tool: ToolId };
type Plan = { analysis: MediaAnalysis; request: Request; choosing?: boolean; destination?: FileSystemFileHandle };
type Processing = {
  jobs: Job[];
  enqueue: (tool: ToolId, options: JobOptions, files: FileEntry[]) => { ids: string[]; error?: string };
  stage: (entry: FileEntry, media: RemoteFile) => string | undefined;
  cancel: (id: string) => void;
  retry: (id: string) => void;
};

const jobLimit = 24;
const bufferedQueueLimit = 2 * bufferedDownloadLimit;
const fullMessage = "The download queue is full. Clear finished downloads or dismiss a saved result to make room.";
const terminal = new Set(["completed", "handed-off", "failed", "canceled"]);

function historyEntry(job: DownloadJob, status: DownloadOutcome, size?: number, error?: string): HistoryItem {
  return {
    id: job.id, filename: job.filename, createdAt: job.createdAt, finishedAt: Date.now(),
    tool: "download-original", status, originalSize: job.size ?? size,
    outputSize: size, outputName: status === "completed" ? job.filename : undefined, error,
  };
}

function newJob(filename: string, source: string, size?: number): DownloadJob {
  return { id: createId(), filename, source, size, createdAt: Date.now(), status: "waiting", canCancel: true, canRetry: false };
}

export function useDownloadManager(processing: Processing, record: (item: HistoryItem) => void, ready: boolean) {
  const [downloads, setDownloads] = useState<DownloadJob[]>([]);
  const rows = useRef<DownloadJob[]>([]);
  const plans = useRef(new Map<string, Plan>());
  const buffered = useRef(new Map<string, Blob>());
  const running = useRef<{ id: string; controller: AbortController; committing: boolean } | null>(null);
  const pickerBusy = useRef(false);
  const { enqueue, stage, jobs, cancel: cancelProcessing, retry: retryProcessing } = processing;

  const update = useCallback((id: string, change: Partial<DownloadJob>) => {
    rows.current = rows.current.map((row) => row.id === id ? { ...row, ...change } : row);
    setDownloads(rows.current);
  }, []);

  function add(job: DownloadJob) {
    rows.current = [...rows.current, job];
    setDownloads(rows.current);
  }

  const finish = useCallback((job: DownloadJob, status: "failed" | "completed" | "canceled" | "handed-off", error?: string, outputSize?: number, retryable = true) => {
    const plan = plans.current.get(job.id);
    const canRetry = status === "failed" && retryable && Boolean(plan);
    if (canRetry && plan) {
      plans.current.set(job.id, { ...plan, destination: undefined, choosing: false, analysis: { ...plan.analysis, preview: undefined } });
    } else {
      plans.current.delete(job.id);
    }
    update(job.id, { status, error, size: outputSize ?? job.size, activity: undefined, progress: undefined, bytesPerSecond: undefined,
      received: undefined, canCancel: false, canRetry });
    if (plan?.request.kind === "original") record(historyEntry(job, status, outputSize, error));
  }, [record, update]);

  const handOff = useCallback((job: DownloadJob, file: Blob) => {
    try {
      downloadBlob(file, job.filename);
      buffered.current.delete(job.id);
      finish(job, "handed-off", undefined, file.size);
    } catch {
      const error = "Download couldn’t start in your browser. Try again.";
      buffered.current.set(job.id, file);
      update(job.id, { status: "failed", size: file.size, error, activity: undefined, canRetry: true, canCancel: false,
        received: undefined, bytesPerSecond: undefined, progress: undefined });
      record(historyEntry(job, "failed", undefined, error));
    }
  }, [finish, record, update]);

  function armOriginal(job: DownloadJob, plan: Plan) {
    plan.choosing = true;
    const check = chooseDownloadDestination(plan.analysis);
    pickerBusy.current = true;
    update(job.id, { activity: "Preparing download…" });
    void check.then((destination) => {
      if (plans.current.get(job.id) !== plan) return;
      plan.destination = destination;
      plan.choosing = false;
      update(job.id, { activity: undefined });
    }).catch((error: unknown) => {
      if (plans.current.get(job.id) !== plan) return;
      if (error instanceof DOMException && error.name === "AbortError") finish(job, "canceled");
      else finish(job, "failed", downloaderMessage(error), undefined, !(error instanceof DownloaderError && error.reason === "download-unsupported"));
    }).finally(() => { pickerBusy.current = false; });
  }

  function queueDownload(analysis: MediaAnalysis, source: string, request: Request) {
    if (rows.current.length >= jobLimit) return { error: fullMessage };
    if (request.kind === "original" && !analysis.preview && pickerBusy.current) {
      return { error: "Finish choosing a save location for the previous download and try again." };
    }
    const job = { ...newJob(analysis.media.filename, source, analysis.media.size),
      tool: request.kind === "original" ? undefined : request.tool };
    const plan = { analysis, request };
    plans.current.set(job.id, plan);
    add(job);
    if (request.kind === "original") {
      if (analysis.preview) handOff(job, analysis.preview.file);
      else armOriginal(job, plan);
    }
    return { id: job.id };
  }

  function browserDownload(filename: string, source: string, size: number | undefined, open: () => void) {
    if (rows.current.length >= jobLimit) return fullMessage;
    const job = newJob(filename, source, size);
    try {
      open();
      add({ ...job, canCancel: false, status: "handed-off" });
      record(historyEntry(job, "handed-off", size));
    } catch {
      const error = "The download couldn’t start. Try again.";
      add({ ...job, canCancel: false, status: "failed", error });
      record(historyEntry(job, "failed", undefined, error));
      return error;
    }
  }

  function save(id: string) {
    const job = rows.current.find((row) => row.id === id);
    const file = buffered.current.get(id);
    if (job && file) handOff(job, file);
  }

  function retry(id: string) {
    const job = rows.current.find((row) => row.id === id);
    if (!job?.canRetry) return;
    if (job.processingId) {
      retryProcessing(job.processingId);
      return;
    }
    if (buffered.current.has(id)) {
      save(id);
      return;
    }
    const plan = plans.current.get(id);
    if (!plan || (plan.request.kind === "original" && pickerBusy.current)) return;
    update(id, { status: "waiting", canCancel: true, canRetry: false, error: undefined });
    if (plan.request.kind === "original") armOriginal(job, plan);
  }

  function cancel(id: string) {
    const job = rows.current.find((row) => row.id === id);
    if (!job?.canCancel) return;
    if (job.processingId) cancelProcessing(job.processingId);
    else if (running.current?.id === id && !running.current.committing) running.current.controller.abort();
    else if (job.status === "waiting") finish(job, "canceled");
  }

  function dismiss(id?: string) {
    rows.current = rows.current.filter((job) => {
      const remove = (id === undefined || job.id === id) && (terminal.has(job.status) || (id !== undefined && job.status === "ready"));
      if (remove) {
        plans.current.delete(job.id);
        buffered.current.delete(job.id);
      }
      return !remove;
    });
    setDownloads(rows.current);
  }

  useEffect(() => () => {
    running.current?.controller.abort();
    running.current = null;
  }, []);

  useEffect(() => {
    if (!ready || running.current) return;
    const job = rows.current.find((row) => row.status === "waiting");
    if (!job) return;
    const plan = plans.current.get(job.id);
    if (!plan || plan.choosing) return;
    const controller = new AbortController();
    const task = { id: job.id, controller, committing: false };
    running.current = task;
    const { signal } = controller;
    const progress = trackDownloadProgress((change) => {
      if (running.current === task && !signal.aborted) update(job.id, { ...change, size: change.size ?? job.size });
    });

    async function execute(job: DownloadJob, plan: Plan) {
      const { request, analysis } = plan;
      if (request.kind === "original") {
        if (!plan.destination) {
          const bufferedBytes = [...buffered.current.values()].reduce((sum, file) => sum + file.size, 0);
          if (bufferedBytes + (job.size ?? bufferedDownloadLimit) > bufferedQueueLimit) {
            throw new DownloaderError("Save or dismiss a prepared download to make room, then retry.");
          }
        }
        const result = await downloadOriginal(analysis, plan.destination, progress, () => {
          task.committing = true;
          update(job.id, { status: "processing", activity: "Saving the file…", canCancel: false, bytesPerSecond: undefined });
        }, signal);
        if (running.current !== task) return;
        if (result.saved) finish(job, "completed", undefined, result.size);
        else if (navigator.userActivation?.isActive) handOff(job, result.file);
        else {
          buffered.current.set(job.id, result.file);
          plans.current.set(job.id, { ...plan, analysis: { ...plan.analysis, preview: undefined } });
          update(job.id, { status: "ready", size: result.file.size, received: undefined, progress: undefined, bytesPerSecond: undefined, canCancel: false });
        }
        return;
      }

      const entry = await fetchForConversion(analysis, progress, signal);
      signal.throwIfAborted();
      if (running.current !== task) return;
      if (request.kind === "stage") {
        const error = stage(entry, analysis.media);
        if (error) throw new DownloaderError(error);
        finish(job, "completed", undefined, entry.file.size);
        update(job.id, { staged: true });
      } else {
        const result = enqueue(request.tool, request.options, [entry]);
        if (!result.ids.length) throw new DownloaderError(result.error ?? "This file and output are already queued.");
        plans.current.delete(job.id);
        update(job.id, { status: "processing", activity: "Waiting in the processing queue…", size: entry.file.size,
          received: undefined, bytesPerSecond: undefined, progress: undefined, processingId: result.ids[0] });
      }
    }
    update(job.id, { status: "analyzing", activity: "Verifying the media…", canCancel: true });
    void execute(job, plan).catch((error: unknown) => {
      if (running.current !== task) return;
      if (signal.aborted) finish(job, "canceled");
      else finish(job, "failed", downloaderMessage(error), undefined, !(error instanceof DownloaderError && error.reason === "download-unsupported"));
    }).finally(() => {
      if (running.current !== task) return;
      running.current = null;
      setDownloads([...rows.current]);
    });
  }, [downloads, enqueue, finish, handOff, ready, stage, update]);

  useEffect(() => {
    let changed = false;
    const next = rows.current.map((row) => {
      if (!row.processingId) return row;
      const job = jobs.find(({ id }) => id === row.processingId);
      if (!job) {
        if (!row.canCancel && !row.canRetry) return row;
        changed = true;
        return { ...row, canCancel: false, canRetry: false };
      }
      const pending = job.status === "queued" || job.status === "processing";
      const status = job.status === "queued" ? "processing" : job.status;
      const activity = pending ? job.message ?? "Waiting in the processing queue…" : undefined;
      const canRetry = job.status === "failed" && Boolean(job.entry);
      if (row.status === status && row.activity === activity && row.canCancel === pending && row.canRetry === canRetry
        && row.error === job.error && row.progress === job.progress) return row;
      changed = true;
      return { ...row, status, activity, progress: job.progress, error: job.error, canCancel: pending, canRetry };
    });
    if (changed) {
      rows.current = next;
      setDownloads(next);
    }
  }, [jobs]);

  return { downloads, queueDownload, browserDownload, saveDownload: save, retryDownload: retry, cancelDownload: cancel, dismissDownload: dismiss };
}

