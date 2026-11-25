import type { Metadata } from "next";
import "@fontsource-variable/manrope";
import { WorkspaceProvider } from "@/components/workspace";
import { Shell } from "@/components/shell";
import { siteMetadata, siteTitle } from "@/lib/site";
import { earlyThemeScript } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  ...siteMetadata("/", siteTitle),
  title: { default: siteTitle, template: "%s · Virexo" },
  icons: { icon: "/virexo.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: earlyThemeScript }} /></head>
      <body>
        <WorkspaceProvider>
          <Shell>{children}</Shell>
        </WorkspaceProvider>
      </body>
    </html>
  );
}
