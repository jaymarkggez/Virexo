"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowDownToLine, FileClock, ListTodo, Search } from "lucide-react";
import { formatSize } from "@/lib/files";
import { filterHistory, historyCsv, historyHref, historyStatuses, historyToolName, type HistoryFilters } from "@/lib/history";
import type { HistoryItem } from "@/lib/job";
import { DownloadQueue } from "./download-queue";
import { HistoryDetails } from "./history-details";
import { ClearHistory } from "./history-settings";
import { ProcessingQueue } from "./processing";
import { PageHeading } from "./tool-page";
import { downloadBlob, EmptyState, ErrorState, FormatSelector } from "./ui";
import { useWorkspace } from "./workspace";

const defaultFilters: HistoryFilters = { query: "", tool: "all", status: "all", source: "all", order: "newest" };

export function HistoryPage() {
  const { history, jobs, downloads, preferences, ready, storageNotice } = useWorkspace();
  const params = useSearchParams();
  const router = useRouter();
  const batchId = params.get("batch") || undefined;
  const queueView = params.get("view") === "queue";
  const [filters, setFilters] = useState(defaultFilters);
  const [selected, setSelected] = useState<string>();
  const [notice, setNotice] = useState("");
  const [exportError, setExportError] = useState("");
  const records = filterHistory(history, { ...filters, batchId });
  const current = history.find(({ id }) => id === selected);
  const availableTools = new Set(history.map(({ tool }) => tool));
  if (filters.tool !== "all") availableTools.add(filters.tool as HistoryItem["tool"]);
  const toolOptions = Array.from(availableTools, (tool) => [tool, historyToolName(tool)] as const)
    .sort((a, b) => a[1].localeCompare(b[1]));
  const filtered = batchId || Object.entries(defaultFilters).some(([key, value]) => filters[key as keyof HistoryFilters] !== value);

  function clearFilters() {
    setFilters(defaultFilters);
    setExportError("");
    if (batchId) router.replace(historyHref(), { scroll: false });
  }

  function exportCsv() {
    try {
      downloadBlob(new Blob(["\uFEFF", historyCsv(records)], { type: "text/csv;charset=utf-8" }), "virexo-history.csv");
      setExportError("");
    } catch {
      setExportError("The history export couldn’t be downloaded.");
    }
  }

  return <div className="inner-page">
    <PageHeading title="Processing History" description="Find saved runs and manage the files in this tab’s queue." />
    {storageNotice && <ErrorState>{storageNotice}</ErrorState>}
    <nav className="tool-tabs" aria-label="Processing activity">
      <Link href={historyHref(batchId)} aria-current={!queueView ? "page" : undefined} onClick={() => setNotice("")}>Saved activity</Link>
      <Link href={historyHref(batchId, true)} aria-current={queueView ? "page" : undefined}>Current queue</Link>
    </nav>
    {queueView ? <>
      {notice && <p className="history-queue-notice" role="status">{notice}</p>}
      {jobs.length || downloads.length ? <>
        {jobs.length > 0 && <ProcessingQueue />}
        {downloads.length > 0 && <DownloadQueue />}
      </> : <section className="panel"><EmptyState icon={ListTodo} title="Your queue is empty">
        Processing jobs and downloads appear here while this tab is open.
      </EmptyState></section>}
    </> : <section className="panel history-panel">
      <div className="panel-heading history-panel-heading">
        <div className="heading-with-icon"><FileClock size={19} /><h2>Saved activity</h2></div>
        <div className="history-actions">
          <button type="button" className="button secondary" disabled={!records.length} onClick={exportCsv}>
            <ArrowDownToLine size={16} /> Export CSV
          </button>
          <ClearHistory disabled={!ready || !history.length} />
        </div>
      </div>
      {history.length > 0 && <div className="history-filters">
        <label className="field-label">Search history
          <span className="history-search"><Search aria-hidden="true" size={15} />
            <input type="search" value={filters.query} placeholder="Filename or tool" aria-label="Search history"
              onChange={(event) => setFilters({ ...filters, query: event.target.value })} />
          </span>
        </label>
        <FormatSelector label="Tool" value={filters.tool} options={[["all", "All tools"], ...toolOptions]}
          onChange={(tool) => setFilters({ ...filters, tool })} />
        <FormatSelector label="Status" value={filters.status} options={[["all", "All statuses"], ...Object.entries(historyStatuses)]}
          onChange={(status) => setFilters({ ...filters, status })} />
        <FormatSelector label="Run type" value={filters.source} options={[["all", "All runs"], ["batch", "Batch runs"], ["single", "Individual runs"]]}
          onChange={(source) => setFilters({ ...filters, source })} />
        <FormatSelector label="Sort by" value={filters.order} options={[["newest", "Newest first"], ["oldest", "Oldest first"]]}
          onChange={(order) => setFilters({ ...filters, order })} />
      </div>}
      {(history.length > 0 || batchId) && <div className="history-filter-summary">
        <p className="helper-text" role="status">{records.length} of {history.length} saved {history.length === 1 ? "run" : "runs"}{batchId && " · This batch"}</p>
        {filtered && <button className="text-button" type="button" onClick={clearFilters}>Clear filters</button>}
      </div>}
      {exportError && <div className="history-filter-summary"><ErrorState>{exportError}</ErrorState></div>}
      {!history.length ? <EmptyState icon={FileClock} title={ready ? "No processing history" : "Loading history…"}>
        {ready && (preferences.saveHistory ? "Finished jobs will appear here." : "History is turned off in settings.")}
      </EmptyState> : !records.length ? <EmptyState icon={Search} title="No matching runs">Try a different search or clear the filters.</EmptyState>
        : <div className="history-table-wrap">
          <table className="history-table">
            <thead><tr><th scope="col">File</th><th scope="col">Tool</th><th scope="col" className="history-optional">Original size</th>
              <th scope="col" className="history-optional">Output size</th><th scope="col">Status</th><th scope="col" className="history-optional">Finished</th></tr></thead>
            <tbody>{records.map((item) => <tr key={item.id}>
              <th scope="row"><button className="history-file-button" type="button"
                aria-label={"View details for " + item.filename} title={item.filename} onClick={() => setSelected(item.id)}>{item.filename}</button></th>
              <td>{historyToolName(item.tool)}{item.batchId && <small className="batch-history-label">Batch</small>}</td>
              <td className="history-optional">{item.originalSize !== undefined ? formatSize(item.originalSize) : "—"}</td>
              <td className="history-optional">{item.outputSize !== undefined ? formatSize(item.outputSize) : "—"}</td>
              <td><span className={"status-pill status-" + item.status}>{item.status === "handed-off" ? historyStatuses[item.status] : item.status}</span></td>
              <td className="history-optional"><time dateTime={new Date(item.finishedAt).toISOString()} suppressHydrationWarning>
                {new Date(item.finishedAt).toLocaleString()}
              </time></td>
            </tr>)}</tbody>
          </table>
        </div>}
      {history.length > 0 && <p className="helper-text history-note">New runs save settings for reuse. Download any results you want to keep before closing this tab.</p>}
    </section>}
    {current && !queueView && <HistoryDetails key={current.id} item={current} job={jobs.find(({ id }) => id === current.id)}
      onClose={() => setSelected(undefined)} onViewBatch={() => {
        setSelected(undefined);
        setExportError("");
        setFilters(defaultFilters);
      }} onQueued={() => {
        setSelected(undefined);
        setNotice("Run added to the processing queue.");
        router.push(historyHref(batchId, true), { scroll: false });
      }} />}
  </div>;
}

