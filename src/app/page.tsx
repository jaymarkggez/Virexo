import Link from "next/link";
import { ArrowUpRight, ChevronRight, FileType, Layers3, LockKeyhole, Sparkles } from "lucide-react";
import { tools } from "@/lib/catalog";
import { FileUploader } from "@/components/files";
import { ProcessingQueue, RecentFiles } from "@/components/processing";
import { ToolCard } from "@/components/tool-catalog";
import { DashboardAddFiles, DashboardFiles } from "@/components/dashboard-files";

const quickTools = tools.filter(({ href }) => ["/video-downloader", "/video-to-gif", "/image-resizer", "/audio-converter", "/document-tools", "/batch-processing"].includes(href));

export default function Dashboard() {
  return <div className="dashboard">
    <div className="dashboard-heading">
      <div><h1>Dashboard</h1><p>Your all-in-one media and file toolbox.</p></div>
      <span className="privacy-chip"><span /> Local processing</span>
    </div>
    <section className="hero" aria-label="Welcome to Virexo">
      <div className="hero-art" aria-hidden="true"><i /><i /><i /><i /></div>
      <div className="hero-copy">
        <p className="hero-kicker"><Sparkles size={16} /> Welcome to Virexo</p>
        <h2>Transform anything.<br /><em>Simplify everything.</em></h2>
        <p className="hero-description">Convert, compress, and inspect media in one place. Right in your browser.</p>
        <span className="hero-private"><LockKeyhole size={14} /> Your files stay on your device</span>
      </div>
      <FileUploader compact kinds={["image", "video", "audio", "pdf"]} />
    </section>
    <DashboardFiles />
    <div className="dashboard-grid">
      <div className="dashboard-tools">
        <section>
          <div className="section-heading">
            <div><h2>Popular tools</h2><p>Choose what you want to do with your files.</p></div>
            <a className="quiet-link all-tools" href="#quick-actions">More tools <ChevronRight size={15} /></a>
          </div>
          <div className="tools-grid">{tools.slice(0, 6).map((tool) => <ToolCard key={tool.name} name={tool.name} />)}</div>
        </section>
        <section className="quick-section" id="quick-actions">
          <div className="section-heading"><h2>Quick actions</h2></div>
          <div className="quick-list">
            <DashboardAddFiles />
            {quickTools.map((tool) => <Link key={tool.name} href={tool.href}><tool.icon size={16} /><span>{tool.name}</span>{tool.comingSoon && <span className="soon-label">Coming soon</span>}</Link>)}
          </div>
        </section>
      </div>
      <aside className="dashboard-aside" aria-label="Workspace activity">
        <ProcessingQueue compact />
        <RecentFiles />
        <section className="panel formats-panel">
          <div className="panel-heading"><div className="heading-with-icon"><Layers3 size={18} /><h2>Supported formats</h2></div></div>
          <div className="format-groups">
            <div><strong>Video</strong><p><span>MP4</span><span>WebM</span><span>MOV</span></p></div>
            <div><strong>Image</strong><p><span>PNG</span><span>JPEG / JPG</span><span>WebP</span></p></div>
            <div><strong>Audio</strong><p><span>MP3</span><span>WAV</span><span>AAC</span><span>M4A</span></p></div>
            <div><strong>Files</strong><p><span>PDF</span></p></div>
          </div>
          <Link href="/file-utilities" className="panel-footer-link"><FileType size={16} /> Inspect a file <ArrowUpRight size={14} /></Link>
        </section>
      </aside>
    </div>
  </div>;
}
