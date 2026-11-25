import type { Metadata } from "next";

export const siteTitle = "Virexo — Media & File Toolbox";
export const siteDescription = "Convert, compress, and edit images, video, audio, and PDFs in your browser.";
export const privatePages = ["/history", "/settings"];

export function publicSiteOrigin(value?: string) {
  if (!value?.trim()) return undefined;
  const url = URL.parse(value.trim());
  if (!url || url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
    throw new Error("VIREXO_SITE_URL must be an HTTPS origin without a path, query, or credentials.");
  }
  return url;
}

export const siteOrigin = publicSiteOrigin(process.env.VIREXO_SITE_URL);

export function siteMetadata(path: string, title: string, description = siteDescription): Metadata {
  const url = siteOrigin ? new URL(path, siteOrigin).href : undefined;
  const image = siteOrigin ? new URL("/share-card", siteOrigin).href : undefined;
  return {
    title,
    description,
    alternates: url ? { canonical: url } : undefined,
    robots: !siteOrigin || privatePages.includes(path) ? { index: false } : undefined,
    openGraph: {
      title, description, url, siteName: "Virexo", type: "website",
      images: image ? [{ url: image, width: 1200, height: 630, alt: "Virexo Media & File Toolbox" }] : undefined,
    },
    twitter: { card: "summary_large_image", title, description, images: image ? [image] : undefined },
  };
}

export function ffmpegSourceLocation(value?: string) {
  const configured = value?.trim();
  if (!configured) return undefined;
  if (/^\/[a-zA-Z0-9._/-]+$/.test(configured) && !configured.startsWith("//")) return configured;
  const url = URL.parse(configured);
  if (!url || url.protocol !== "https:" || url.username || url.password) {
    throw new Error("VIREXO_FFMPEG_SOURCE_URL must be a site path or an HTTPS URL without credentials.");
  }
  return url.href;
}

