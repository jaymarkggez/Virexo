"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { AlertCircle, Check, ChevronDown, X, type LucideIcon } from "lucide-react";

export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return <span className="tip-wrap">{children}<span aria-hidden="true" className="tip">{label}</span></span>;
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return <div className="empty-state">
    <span className="empty-icon"><Icon size={20} /></span>
    <strong>{title}</strong>
    {children && <p>{children}</p>}
  </div>;
}

export function ErrorState({ children }: { children: ReactNode }) {
  return <div className="state-message state-error" role="alert"><AlertCircle size={17} /><div>{children}</div></div>;
}

export function SuccessState({ children }: { children: ReactNode }) {
  return <div className="state-message state-success" role="status"><Check size={17} /><div>{children}</div></div>;
}

export function Modal({ open, title, children, onClose }: { open: boolean; title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (open && dialog && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>("[data-dialog-focus]")?.focus();
    }
    else if (!open && dialog?.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} className="modal" aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal-content">
      <div className="panel-heading"><h2 id={id}>{title}</h2><button className="icon-button" aria-label="Close" onClick={onClose}><X size={19} /></button></div>
      {children}
    </div>
  </dialog>;
}

export function FormatSelector({ label = "Output format", value, options, onChange, disabled }: {
  label?: string; value: string; options: readonly (readonly [string, string])[]; onChange: (value: string) => void; disabled?: boolean;
}) {
  return <label className="field-label">{label}
    <span className="select-wrap">
      <select aria-label={label} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      <ChevronDown size={16} aria-hidden="true" />
    </span>
  </label>;
}

export function QualitySelector({ label = "Quality", value, min, max, onChange, hint }: {
  label?: string; value: number; min: number; max: number; onChange: (value: number) => void; hint?: string;
}) {
  return <label className="field-label quality-field">
    <span><span>{label}</span><output>{value}</output></span>
    <input aria-label={label} type="range" min={min} max={max} value={value} onChange={(event) => onChange(event.target.valueAsNumber)} />
    {hint && <small>{hint}</small>}
  </label>;
}

export function ProgressIndicator({ value, label }: { value?: number; label: string }) {
  return <div className="progress" role="status">
    <div><span>{label}</span>{value !== undefined && <b>{value}%</b>}</div>
    <progress aria-label={label} value={value} max={100} />
  </div>;
}

const downloadUrls = new WeakMap<Blob, { url: string; timer: number }>();

export function downloadBlob(blob: Blob, name: string) {
  const previous = downloadUrls.get(blob);
  const url = previous?.url ?? URL.createObjectURL(blob);
  window.clearTimeout(previous?.timer);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.hidden = true;

  try {
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      downloadUrls.delete(blob);
    }, 15_000);
    downloadUrls.set(blob, { url, timer });
  }
}
