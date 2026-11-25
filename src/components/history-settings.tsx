"use client";

import Link from "next/link";
import { useState } from "react";
import { Moon, ShieldCheck, Trash2 } from "lucide-react";
import type { Theme } from "@/lib/storage";
import { PageHeading } from "./tool-page";
import { ErrorState, FormatSelector, Modal } from "./ui";
import { useWorkspace } from "./workspace";

export function ClearHistory({ disabled = false }: { disabled?: boolean }) {
  const { clearHistory } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function clear() {
    setSaving(true);
    setError("");
    try { await clearHistory(); setOpen(false); }
    catch { setError("Saved history couldn’t be erased in this browser."); }
    finally { setSaving(false); }
  }
  return <>
    <button className="button secondary" disabled={disabled} onClick={() => setOpen(true)}><Trash2 size={16} /> Clear history</button>
    <Modal title="Clear processing history?" open={open} onClose={() => { if (!saving) { setOpen(false); setError(""); } }}>
      <p className="dialog-description">This removes saved task details from this browser.</p>
      {error && <ErrorState>{error}</ErrorState>}
      <div className="dialog-actions">
        <button className="button secondary" disabled={saving} onClick={() => setOpen(false)}>Cancel</button>
        <button className="button danger" disabled={saving} onClick={() => void clear()}>{saving ? "Clearing…" : "Clear history"}</button>
      </div>
    </Modal>
  </>;
}

export function SettingsPage() {
  const { preferences, updatePreferences, ready, storageNotice } = useWorkspace();
  return <div className="inner-page settings-page">
    <PageHeading title="Settings" description="Choose how Virexo looks and what activity is saved on this device." />
    {storageNotice && <ErrorState>{storageNotice}</ErrorState>}
    <section className="panel preference-panel">
      <div className="panel-heading"><div className="heading-with-icon"><Moon size={19} /><h2>Appearance</h2></div></div>
      <div className="setting-row"><div><strong>Workspace theme</strong><p>Choose a theme or follow your device setting.</p></div>
        <FormatSelector label="Theme" value={preferences.theme} disabled={!ready} options={[["dark", "Dark"], ["light", "Light"], ["system", "System"]]}
          onChange={(theme) => updatePreferences({ theme: theme as Theme })} />
      </div>
    </section>
    <section className="panel preference-panel">
      <div className="panel-heading"><div className="heading-with-icon"><ShieldCheck size={19} /><h2>Privacy & storage</h2></div></div>
      <div className="setting-row"><div><strong>Save processing history</strong><p>Keep filenames, outcomes, and processing settings in this browser. Turning this off stops new entries.</p></div>
        <label className="switch"><input type="checkbox" checked={preferences.saveHistory} disabled={!ready}
          aria-label="Save processing history" onChange={(event) => updatePreferences({ saveHistory: event.target.checked })} /><span /></label>
      </div>
      <div className="setting-row"><div><strong>Clear saved activity</strong><p>Remove metadata for previous jobs.</p></div><ClearHistory disabled={!ready} /></div>
    </section>
    <Link className="quiet-link" href="/history">View processing history</Link>
  </div>;
}
