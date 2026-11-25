import type { MetadataRoute } from "next";
import { advancedImageTools, audioTools, navigation } from "@/lib/catalog";
import { privatePages, siteOrigin } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!siteOrigin) return [];
  const paths = new Set([...navigation, ...advancedImageTools, ...audioTools].map(({ href }) => href));
  return [...paths].filter((href) => !privatePages.includes(href)).map((href) => ({ url: new URL(href, siteOrigin).href }));
}

