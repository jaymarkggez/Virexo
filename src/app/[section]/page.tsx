import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BatchProcessing } from "@/components/batch-processing";
import { AudioEditor } from "@/components/audio-editor";
import { DocumentTools } from "@/components/document-tools";
import { Downloader } from "@/components/downloader";
import { HelpPage } from "@/components/help";
import { SettingsPage } from "@/components/history-settings";
import { HistoryPage } from "@/components/processing-history";
import { SupportedSources } from "@/components/supported-sources";
import { VideoToGif } from "@/components/video-to-gif";
import { AudioConverter, ToolPage, type ToolSection } from "@/components/tool-page";
import { ImageWorkspacePage } from "@/components/image-workspace";
import { advancedImageTools, audioTools, navigation, tools } from "@/lib/catalog";
import { siteMetadata } from "@/lib/site";

export const dynamicParams = false;
export function generateStaticParams() {
  const paths = new Set([...navigation.slice(1), ...advancedImageTools, ...audioTools].map(({ href }) => href));
  return Array.from(paths, (href) => ({ section: href.slice(1) }));
}
export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  const { section } = await params;
  const path = "/" + section;
  const tool = tools.find(({ href }) => href === path);
  const title = navigation.find(({ href }) => href === path)?.label ?? tool?.name ?? "Workspace";
  return siteMetadata(path, title, tool?.description);
}

export default async function Section({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (section === "batch-processing") return <BatchProcessing />;
  if (section === "video-downloader") return <Downloader />;
  if (section === "video-to-gif") return <VideoToGif />;
  if (section === "audio-editor") return <AudioEditor />;
  if (section === "audio-converter") return <AudioConverter />;
  if (section === "supported-sources") return <SupportedSources />;
  if (section === "history") return <Suspense fallback={<div className="page-heading"><div><h1>Processing History</h1><p>Loading history…</p></div></div>}>
    <HistoryPage />
  </Suspense>;
  if (section === "settings") return <SettingsPage />;
  if (section === "help") return <HelpPage />;
  const imageTool = advancedImageTools.find(({ href }) => href === "/" + section);
  if (imageTool) return <ImageWorkspacePage key={imageTool.id} tool={imageTool.id} />;
  const item = navigation.find(({ href }) => href === "/" + section && href !== "/");
  if (!item) notFound();
  return <Suspense fallback={<div className="page-heading"><div><h1>{item.label}</h1><p>Loading tool…</p></div></div>}>
    {section === "document-tools" ? <DocumentTools /> : <ToolPage section={section as ToolSection} />}
  </Suspense>;
}
