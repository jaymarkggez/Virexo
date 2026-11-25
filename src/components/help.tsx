import Link from "next/link";
import { CircleHelp, FileArchive, History, Link2, ShieldCheck } from "lucide-react";
import { ffmpegSourceLocation } from "@/lib/site";
import { PageHeading } from "./tool-page";

export function HelpPage() {
  const source = ffmpegSourceLocation(process.env.VIREXO_FFMPEG_SOURCE_URL);
  return <div className="inner-page help-page">
    <PageHeading title="Privacy & help" description="Know what Virexo saves and how to get a file ready to download." />
    <section className="panel help-panel">
      <div className="panel-heading"><div className="heading-with-icon"><ShieldCheck size={18} /><h2>Files you open</h2></div></div>
      <div className="help-copy">
        <p>Files you browse or drop into Virexo are processed in your browser. The app host serves the site and processing engines. Your selected files and generated outputs stay in the current tab.</p>
        <p>Save any results you need before reloading or closing the tab.</p>
      </div>
    </section>
    <section className="panel help-panel">
      <div className="panel-heading"><div className="heading-with-icon"><Link2 size={18} /><h2>Links you analyze</h2></div></div>
      <div className="help-copy">
        <p>Your browser contacts the media source or the platform’s official service to check the link. Virexo can retrieve compatible files when the source allows browser access. Other links show the platform’s available options.</p>
        <p>If you choose Vimeo’s authorized download check, your access token goes directly to Vimeo for that request.</p>
        <Link href="/supported-sources" className="text-button">See supported sources</Link>
      </div>
    </section>
    <section className="panel help-panel">
      <div className="panel-heading"><div className="heading-with-icon"><History size={18} /><h2>History and settings</h2></div></div>
      <div className="help-copy">
        <p>This browser saves your theme and history preference. When history is enabled, it saves details such as filenames, processing settings, and outcomes.</p>
        <Link href="/settings" className="text-button">Manage saved activity in Settings</Link>
      </div>
    </section>
    <section className="panel help-panel">
      <div className="panel-heading"><div className="heading-with-icon"><CircleHelp size={18} /><h2>When a file won’t process</h2></div></div>
      <div className="help-copy">
        <ul>
          <li>Check that the tool supports the file’s format. Video support also depends on the codec inside the file.</li>
          <li>If processing pauses, save the results you want to keep and clear finished jobs to make room.</li>
          <li>For a scanned PDF, text extraction requires a copy with selectable text.</li>
        </ul>
      </div>
    </section>
    <section className="panel help-panel">
      <div className="panel-heading"><div className="heading-with-icon"><FileArchive size={18} /><h2>Processing engines and licenses</h2></div></div>
      <div className="help-copy">
        <a className="text-button" href="/engines/notices.txt">View engine and font notices</a>
        {source && <a className="text-button" href={source}>Get the corresponding FFmpeg source</a>}
      </div>
    </section>
  </div>;
}

