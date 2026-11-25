"use client";

import { Plus } from "lucide-react";
import { FileQueue } from "./files";
import { useWorkspace } from "./workspace";

export function DashboardAddFiles() {
  return <button className="quick-ready" type="button" onClick={() => document.getElementById("browse-dashboard-files")?.click()}>
    <Plus size={16} /><span>Add files</span>
  </button>;
}

export function DashboardFiles() {
  const { files, clearFiles } = useWorkspace();
  return files.length ? <div className="dashboard-selected"><FileQueue entries={files} onClear={() => clearFiles()} />
    <p className="helper-text">Choose a tool below to process compatible files from this list.</p>
  </div> : null;
}
