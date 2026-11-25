"use client";

import { Images, Search } from "lucide-react";
import { useState } from "react";
import { imageTools } from "@/lib/catalog";
import { ToolCard } from "./tool-catalog";
import { EmptyState } from "./ui";

export function ImageToolsHub() {
  const [query, setQuery] = useState("");
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matching = imageTools.filter((tool) => terms.every((term) => (tool.name + " " + tool.description).toLowerCase().includes(term)));
  return <div className="inner-page">
    <div className="page-heading"><span className="tool-badge tone-mint"><Images size={21} /></span>
      <div><h1>Image Tools</h1><p>Convert, resize, edit, and inspect images on this device.</p></div>
    </div>
    <div className="search-field image-tool-search">
      <Search size={18} /><input type="search" aria-label="Search image tools" placeholder="Search image tools…" value={query}
        onChange={(event) => setQuery(event.target.value)} />
    </div>
    {matching.length ? <section className="tools-grid image-tool-grid" aria-label="Image tools">
      {matching.map(({ name }) => <ToolCard key={name} name={name} />)}
    </section> : <section className="panel"><EmptyState icon={Search} title="No matching image tools">Try a tool name or adjustment.</EmptyState></section>}
  </div>;
}

