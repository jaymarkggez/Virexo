"use client";

import Link from "next/link";
import { ArrowUpRight, Search, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { tools, type Tool } from "@/lib/catalog";
import { EmptyState, Modal } from "./ui";

export function ToolBadge({ icon: Icon, color }: { icon: LucideIcon; color: Tool["color"] }) {
  return <span className={"tool-badge tone-" + color}><Icon size={21} strokeWidth={1.9} /></span>;
}

export function ToolCard({ name }: { name: string }) {
  const tool = tools.find((item) => item.name === name);
  if (!tool) return null;
  return <Link className="tool-card" href={tool.href}>
    <div className="tool-card-top"><ToolBadge icon={tool.icon} color={tool.color} />
      {tool.comingSoon ? <span className="soon-label">Coming soon</span> : <ArrowUpRight className="tool-arrow" size={17} aria-hidden="true" />}
    </div>
    <div><h3>{tool.name}</h3><p>{tool.description}</p></div>
  </Link>;
}

export function ToolSearch({ open, onClose, initial = "" }: { open: boolean; onClose: () => void; initial?: string }) {
  const [query, setQuery] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  const normalized = query.trim().toLowerCase();
  const matching = tools.filter((tool) =>
    normalized.split(/\s+/).every((word) => (tool.name + " " + tool.description + " " + tool.href).toLowerCase().includes(word)));
  function close() {
    setQuery(initial);
    onClose();
  }
  return <Modal open={open} title="Find a tool" onClose={close}>
    <div className="search-field">
      <Search size={19} /><input data-dialog-focus ref={input} aria-label="Search tools" placeholder="Search by tool or format…" value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.parentElement?.nextElementSibling?.querySelector("a")?.click();
          } else if (event.key === "ArrowDown") {
            event.preventDefault();
            event.currentTarget.parentElement?.nextElementSibling?.querySelector("a")?.focus();
          }
        }} />
    </div>
    {matching.length ? <ul className="search-results">
      {matching.map((tool) => <li key={tool.name}><Link href={tool.href} onClick={close}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          const item = event.currentTarget.parentElement;
          const next = event.key === "ArrowDown" ? item?.nextElementSibling : item?.previousElementSibling;
          if (next) next.querySelector("a")?.focus();
          else input.current?.focus();
        }}>
        <ToolBadge icon={tool.icon} color={tool.color} /><span><strong>{tool.name}</strong><small>{tool.description}</small></span>
        {tool.comingSoon && <span className="soon-label">Coming soon</span>}
      </Link></li>)}
    </ul> : <EmptyState icon={Search} title="No matching tools">Try a format or a tool name.</EmptyState>}
  </Modal>;
}
