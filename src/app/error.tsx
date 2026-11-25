"use client";

import Link from "next/link";
import { CircleAlert, RotateCcw } from "lucide-react";

export default function WorkspaceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <section className="panel coming-panel">
    <CircleAlert size={28} aria-hidden="true" />
    <h1>This page couldn’t load</h1>
    <p>Try opening the page again or return to the dashboard.</p>
    <div className="recovery-actions">
      <button className="button primary" type="button" onClick={reset}><RotateCcw size={16} /> Try again</button>
      <Link className="button secondary" href="/">Back to dashboard</Link>
    </div>
  </section>;
}

