"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { mediaFilename } from "@/lib/download-source";
import { formatSize } from "@/lib/files";
import { getVimeoDownloads, type VimeoDownloadInfo } from "@/lib/vimeo-download";
import { DownloadAction, type DownloadState } from "./download-action";
import { formatDuration } from "./processing";
import { ErrorState, FormatSelector, ProgressIndicator } from "./ui";
import { useWorkspace } from "./workspace";

export function VimeoDownload({ videoId, showTitle, showDuration }: { videoId: string; showTitle: boolean; showDuration: boolean }) {
  const { browserDownload } = useWorkspace();
  const [local, setLocal] = useState(false);
  const [info, setInfo] = useState<VimeoDownloadInfo>();
  const [quality, setQuality] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [state, setState] = useState<DownloadState>({ status: "available" });
  const tokenField = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const selected = info?.variants[quality];

  useEffect(() => {
    setLocal(["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname));
    return () => {
      const request = pending.current;
      pending.current = null;
      request?.abort();
    };
  }, []);

  useEffect(() => {
    if (!info || !selected) return;
    const soonest = Math.min(...info.variants.map((variant) => variant.expires));
    const timeout = setTimeout(() => {
      const variants = info.variants.filter((variant) => variant.expires > Date.now());
      setInfo({ ...info, variants });
      if (!variants.length) setExpired(true);
      const nextQuality = variants.indexOf(selected);
      setQuality(Math.max(0, nextQuality));
      if (nextQuality < 0) setState({ status: "available" });
    }, Math.min(2_147_483_647, Math.max(0, soonest - Date.now())));
    return () => clearTimeout(timeout);
  }, [info, selected]);

  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!local || pending.current || !tokenField.current) return;
    const token = tokenField.current.value.trim();
    tokenField.current.value = "";
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setInfo(undefined);
    setQuality(0);
    setExpired(false);
    setError("");
    setState({ status: "available" });
    void getVimeoDownloads(videoId, token, request.signal)
      .then((result) => { if (pending.current === request) setInfo(result); })
      .catch((failure: unknown) => {
        if (pending.current !== request) return;
        setError(failure instanceof Error ? failure.message : "Vimeo couldn’t provide download options.");
      })
      .finally(() => {
        if (pending.current !== request) return;
        pending.current = null;
        setBusy(false);
      });
  }

  function download() {
    if (!selected) return;
    if (selected.expires <= Date.now()) {
      setExpired(true);
      setInfo(undefined);
      return;
    }
    const filenameSource = new URL("https://vimeo.com");
    filenameSource.pathname = "/" + (info?.title ?? "vimeo-" + videoId).replaceAll("/", " ") + "-" + selected.height + "p.mp4";
    const filename = mediaFilename({ url: filenameSource.href, hostname: filenameSource.hostname }, null, "MP4") ?? "vimeo-" + videoId + ".mp4";
    const anchor = document.createElement("a");
    anchor.href = selected.link;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    const error = browserDownload(filename, "Vimeo", selected.size, () => {
      document.body.append(anchor);
      try { anchor.click(); }
      finally { anchor.remove(); }
    });
    setState(error ? { status: "failed", message: error } : { status: "handed-off", size: selected.size });
  }

  if (!local) return <DownloadAction state={{ status: "unsupported",
    message: "In-app Vimeo downloads require the local Virexo app and authorized Vimeo access." }} />;

  return <div className="vimeo-download">
    {showTitle && info?.title && <strong>{info.title}</strong>}
    {showDuration && info?.duration !== undefined && <p className="helper-text">Duration · {formatDuration(info.duration)}</p>}
    {selected && info ? <>
      <FormatSelector label="MP4 quality" value={String(quality)}
        options={info.variants.map((variant, index) => [String(index),
          variant.width + " × " + variant.height + (variant.codec ? " · " + variant.codec : "")
          + (variant.size !== undefined ? " · " + formatSize(variant.size) : "")])}
        onChange={(value) => { setQuality(Number(value)); setState({ status: "available" }); }} />
      <DownloadAction label="Download MP4" state={state} onDownload={download} />
    </> : <details open={expired || undefined}>
      <summary>Check authorized Vimeo downloads</summary>
      <form onSubmit={check} autoComplete="off">
        <p className="helper-text">Use your own Vimeo access token with public, private and video_files permissions. Virexo sends it directly to Vimeo for this check and clears it from the form.</p>
        <label className="field-label">Vimeo access token
          <input ref={tokenField} type="password" autoComplete="off" spellCheck={false} maxLength={514} required disabled={busy} />
        </label>
        <div className="downloader-actions">
          <button className="button secondary" disabled={busy}>Check MP4 qualities</button>
          <a className="text-button" href="https://help.vimeo.com/hc/en-us/articles/12427789081745-How-to-generate-a-personal-access-token"
            target="_blank" rel="noopener noreferrer">Vimeo token help</a>
        </div>
        {busy && <ProgressIndicator label="Checking Vimeo download options…" />}
        {error && <ErrorState>{error}</ErrorState>}
        {expired && !busy && !error && <p className="helper-text" role="status">The Vimeo download options expired. Check again to refresh them.</p>}
        {info && !expired && <p className="helper-text" role="status">Vimeo returned no downloadable MP4 qualities for this video and account.</p>}
      </form>
    </details>}
  </div>;
}

