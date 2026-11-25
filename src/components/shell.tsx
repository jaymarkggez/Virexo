"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Activity, ChevronDown, ChevronRight, Menu, Moon, Search, ShieldCheck, Sun, X } from "lucide-react";
import { advancedImageTools, audioTools, navigation } from "@/lib/catalog";
import { DownloadQueue } from "./download-queue";
import { ProcessingQueue } from "./processing";
import { ToolSearch } from "./tool-catalog";
import { Modal, Tooltip } from "./ui";
import { useWorkspace } from "./workspace";

export function Sidebar({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const inImageWorkspace = advancedImageTools.some(({ href }) => href === pathname);
  const inAudioWorkspace = audioTools.some(({ href }) => href === pathname);
  const groups = [
    { title: "Workspace", items: navigation.slice(0, 1) },
    { title: "Tools", items: navigation.slice(1, 10) },
    { title: "Manage", items: navigation.slice(10) },
  ];
  return <>
    <Link href="/" className="brand" onClick={onNavigate} title="Virexo dashboard">
      <img src="/virexo.svg" width="35" height="35" alt="" />
      <span>virexo<span className="brand-period">.</span><small>MEDIA TOOLBOX</small></span>
    </Link>
    <nav aria-label="Main navigation" className="sidebar-nav">
      {groups.map((group) => <div key={group.title} className="nav-group">
        <p>{group.title}</p>
        {group.items.map(({ label, href, icon: Icon, soon }) => <Link key={href} href={href}
          onClick={onNavigate} className={"nav-link" + (pathname === href || (href === "/image-tools" && inImageWorkspace) || (href === "/audio-tools" && inAudioWorkspace) ? " nav-active" : "")}
          aria-current={pathname === href ? "page" : undefined}>
          <Icon size={17} strokeWidth={1.85} /><span>{label}</span>{soon && <span className="nav-soon">Soon</span>}
        </Link>)}
      </div>)}
    </nav>
    <div className="sidebar-bottom">
      <ShieldCheck size={19} />
      <div><strong>Private by design</strong><span>Files stay on your device.</span></div>
    </div>
  </>;
}

export function Header({ pathname, onSearch, onMenu }: { pathname: string; onSearch: () => void; onMenu: () => void }) {
  const [dialog, setDialog] = useState<"profile" | "activity">();
  const { downloads, jobs, preferences, updatePreferences, ready } = useWorkspace();
  const [effectiveDark, setEffectiveDark] = useState(true);
  useEffect(() => {
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    function sync() {
      setEffectiveDark(preferences.theme === "system" ? scheme.matches : preferences.theme === "dark");
    }
    sync();
    scheme.addEventListener("change", sync);
    return () => scheme.removeEventListener("change", sync);
  }, [preferences.theme]);
  const pending = jobs.filter((job) => job.status === "queued" || job.status === "processing").length
    + downloads.filter((job) => !job.processingId && ["waiting", "analyzing", "downloading", "processing", "ready"].includes(job.status)).length;
  const page = navigation.find((item) => item.href === pathname)?.label
    ?? [...advancedImageTools, ...audioTools].find((item) => item.href === pathname)?.name ?? "Workspace";
  const themeLabel = effectiveDark ? "Switch to light mode" : "Switch to dark mode";
  return <header className="topbar">
    <div className="topbar-inner">
      <button className="icon-button mobile-menu-button" onClick={onMenu} aria-label="Open navigation"><Menu size={22} /></button>
      <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{page}</strong></div>
      <div className="topbar-actions">
        <div className="header-search-wrap">
          <button className="header-search" onClick={onSearch} aria-label="Search tools" aria-keyshortcuts="Control+K Meta+K">
            <Search size={17} aria-hidden="true" /><span>Search tools</span>
          </button>
          <kbd aria-hidden="true">Ctrl K</kbd>
        </div>
        <div className="topbar-divider" />
        <Tooltip label={themeLabel}>
          <button className="icon-button" disabled={!ready} aria-label={themeLabel}
            onClick={() => updatePreferences({ theme: effectiveDark ? "light" : "dark" })}>
            {effectiveDark ? <Sun size={19} /> : <Moon size={19} />}
          </button>
        </Tooltip>
        <Tooltip label="Processing activity">
          <button className="icon-button activity-button" aria-label={pending ? "Processing activity, " + pending + " pending" : "Processing activity"} onClick={() => setDialog("activity")}>
            <Activity size={19} />{pending > 0 && <span />}
          </button>
        </Tooltip>
        <button className="profile-button" onClick={() => setDialog("profile")} aria-label="Local profile">
          <span className="avatar">L</span><ChevronDown size={13} />
        </button>
      </div>
    </div>
    <Modal open={dialog === "activity"} title="Processing activity" onClose={() => setDialog(undefined)}>
      {!!downloads.length && <DownloadQueue />}
      <ProcessingQueue showHistory />
    </Modal>
    <Modal open={dialog === "profile"} title="Local workspace" onClose={() => setDialog(undefined)}>
      <div className="profile-detail"><span className="avatar">L</span><div><strong>Local profile</strong><p>Your files and settings stay on this device.</p></div></div>
      <Link className="button secondary" href="/settings" onClick={() => setDialog(undefined)}>Workspace settings</Link>
    </Modal>
  </header>;
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [search, setSearch] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuPath = useState<string | null>(null);
  const mobileMenu = menu && menuPath[0] === pathname;

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        setSearch(true);
      }
    }
    function preventFileNavigation(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    }
    window.addEventListener("keydown", keyboard);
    window.addEventListener("dragover", preventFileNavigation);
    window.addEventListener("drop", preventFileNavigation);
    return () => {
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("dragover", preventFileNavigation);
      window.removeEventListener("drop", preventFileNavigation);
    };
  }, []);

  return <div className="app-shell">
    <a href="#main" className="skip-link">Skip to content</a>
    <aside className="sidebar"><Sidebar pathname={pathname} /></aside>
    <div className="workspace">
      <Header key={pathname} pathname={pathname} onSearch={() => setSearch(true)} onMenu={() => { menuPath[1](pathname); setMenu(true); }} />
      <main className="main-content" id="main" tabIndex={-1}>{children}</main>
    </div>
    <ToolSearch open={search} onClose={() => setSearch(false)} />
    <Modal open={mobileMenu} title="Navigation" onClose={() => setMenu(false)}>
      <div className="mobile-sidebar"><Sidebar pathname={pathname} onNavigate={() => setMenu(false)} /></div>
    </Modal>
  </div>;
}
