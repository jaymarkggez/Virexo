import Link from "next/link";
import { FileVideo, Globe2, Link2, ShieldCheck } from "lucide-react";
import { sourceRegistry } from "@/lib/source-registry";
import { PageHeading } from "./tool-page";

export function SupportedSources() {
  return <div className="inner-page">
    <PageHeading title="Supported Sources" description="See which links Virexo recognizes and what you can do with each source." />
    <div className="source-guide-toolbar">
      <Link className="button primary" href="/video-downloader"><Link2 size={17} /> Open Video Downloader</Link>
      <p className="helper-text"><ShieldCheck size={16} /> Download availability is checked for each link.</p>
    </div>
    <div className="source-guide-grid">
      {sourceRegistry.profiles.map((source) => {
        const Icon = source.download === "verified-file" ? FileVideo : Globe2;
        return <section className="panel source-guide-card" key={source.name}>
          <div className="panel-heading"><div className="heading-with-icon"><Icon size={19} /><h2>{source.name}</h2></div></div>
          <div className="source-guide-body">
            <div className="source-guide-tags">
              <span className="source-indicator">URL recognition</span>
              {source.preview !== "unavailable" && <span className="source-indicator platform-download-status">Preview supported</span>}
              {source.metadata !== "unavailable" && <span className="source-indicator platform-download-status">Metadata supported</span>}
              <span className={"source-indicator" + (source.download === "verified-file" ? "" : " platform-download-status")}>
                {source.download === "verified-file" ? "Download supported" : "Limited support"}
              </span>
            </div>
            <dl>
              <div><dt>Link types</dt><dd>{source.urlTypes}</dd></div>
              <div><dt>Workflow</dt><dd>{source.workflow}</dd></div>
              {!!source.formats.length && <div><dt>Original formats</dt><dd>{source.formats.join(", ")}</dd></div>}
              {!!source.formats.length && <div><dt>Resolutions</dt><dd>{source.resolutions}</dd></div>}
              {source.conversion === "verified-track" && <div><dt>Local tools</dt><dd>Conversion and audio extraction for compatible verified tracks.</dd></div>}
              <div><dt>Limitations</dt><dd>{source.limitations}</dd></div>
            </dl>
            {source.help && <a className="text-button" href={source.help.url} target="_blank" rel="noopener noreferrer">{source.help.label}</a>}
          </div>
        </section>;
      })}
    </div>
  </div>;
}

