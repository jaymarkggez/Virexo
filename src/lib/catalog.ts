import {
  Layers3, CircleHelp, AudioLines, Download, FileArchive, FileSearch, FileText, Film, ImageDown,
  Images, LayoutDashboard, Maximize, Minimize2, ScanLine, Settings2, Video,
  History, Globe2, Crop, RotateCw, FlipHorizontal2, SlidersHorizontal, Palette, Scissors, Combine, type LucideIcon,
} from "lucide-react";

export const advancedImageIds = ["image-resize", "image-crop", "image-rotate", "image-flip", "image-edit", "image-background", "image-inspect"] as const;
export type AdvancedImageToolId = typeof advancedImageIds[number];

export const documentToolIds = ["pdf-merge", "pdf-split", "pdf-to-images", "images-to-pdf", "pdf-to-text", "pdf-inspect"] as const;
export type DocumentToolId = typeof documentToolIds[number];

export type ToolId = AdvancedImageToolId | DocumentToolId | "image-convert" | "image-compress" | "video-convert" | "video-compress" | "video-gif" | "audio-extract" | "audio-convert" | "audio-edit" | "inspect";
export type FileKind = "image" | "video" | "audio" | "pdf";
export type Tool = {
  name: string;
  description: string;
  href: string;
  icon: LucideIcon;
  color: "mint" | "violet" | "sky" | "amber" | "rose";
  id?: ToolId;
  comingSoon?: boolean;
};

export const tools: Tool[] = [
  { name: "Video Converter", description: "Convert video between MP4 and WebM.", href: "/video-converter", icon: Video, color: "violet", id: "video-convert" },
  { name: "Video Compressor", description: "Shrink video files with quality and resolution controls.", href: "/video-compressor", icon: Minimize2, color: "sky", id: "video-compress" },
  { name: "Image Converter", description: "Convert images to PNG, JPEG, or WebP.", href: "/image-tools?tool=convert", icon: Images, color: "mint", id: "image-convert" },
  { name: "Image Compressor", description: "Make images lighter with adjustable quality.", href: "/image-tools?tool=compress", icon: ImageDown, color: "amber", id: "image-compress" },
  { name: "Audio Extractor", description: "Save the audio track from a video.", href: "/audio-tools", icon: AudioLines, color: "rose", id: "audio-extract" },
  { name: "Media Inspector", description: "Check dimensions, duration, and other file details.", href: "/file-utilities", icon: FileSearch, color: "sky", id: "inspect" },
  { name: "Video Downloader", description: "Identify platform links and download authorized direct media.", href: "/video-downloader", icon: Download, color: "mint" },
  { name: "Video to GIF", description: "Turn video clips into animated GIFs.", href: "/video-to-gif", icon: Film, color: "violet", id: "video-gif" },
  { name: "Image Resizer", description: "Set custom dimensions for your images.", href: "/image-resizer", icon: Maximize, color: "sky", id: "image-resize" },
  { name: "Audio Converter", description: "Convert audio from one format to another.", href: "/audio-converter", icon: ScanLine, color: "rose", id: "audio-convert" },
  { name: "Audio Editor", description: "Trim audio, adjust volume, and add fades.", href: "/audio-editor", icon: Scissors, color: "rose", id: "audio-edit" },
  { name: "Batch Processing", description: "Apply one operation to multiple files and download the results together.", href: "/batch-processing", icon: Layers3, color: "mint" },
  { name: "PDF & Document Tools", description: "Merge, split, convert, and inspect PDFs.", href: "/document-tools", icon: FileText, color: "amber" },
  { name: "Merge PDFs", description: "Combine PDF files in the order you choose.", href: "/document-tools?tool=merge", icon: Combine, color: "amber", id: "pdf-merge" },
  { name: "Split PDF", description: "Extract selected pages or save each page as its own PDF.", href: "/document-tools?tool=split", icon: Scissors, color: "amber", id: "pdf-split" },
  { name: "PDF to Images", description: "Render PDF pages as PNG or JPEG images.", href: "/document-tools?tool=pdf-to-images", icon: ImageDown, color: "amber", id: "pdf-to-images" },
  { name: "Images to PDF", description: "Combine PNG, JPEG, or WebP images into one PDF.", href: "/document-tools?tool=images-to-pdf", icon: Images, color: "amber", id: "images-to-pdf" },
  { name: "PDF to Text", description: "Extract selectable text from PDF pages.", href: "/document-tools?tool=pdf-to-text", icon: FileText, color: "amber", id: "pdf-to-text" },
  { name: "Inspect PDF", description: "Check page count, page size, and document properties.", href: "/document-tools?tool=inspect", icon: FileSearch, color: "amber", id: "pdf-inspect" },
  { name: "Image Cropper", description: "Crop freely or match a fixed aspect ratio.", href: "/image-cropper", icon: Crop, color: "mint", id: "image-crop" },
  { name: "Image Rotator", description: "Turn an image by 90 or 180 degrees.", href: "/image-rotator", icon: RotateCw, color: "violet", id: "image-rotate" },
  { name: "Image Flipper", description: "Mirror an image horizontally or vertically.", href: "/image-flipper", icon: FlipHorizontal2, color: "sky", id: "image-flip" },
  { name: "Image Editor", description: "Adjust color, brightness, contrast, and blur.", href: "/image-editor", icon: SlidersHorizontal, color: "rose", id: "image-edit" },
  { name: "Background Color Tool", description: "Add a canvas color behind transparent pixels.", href: "/image-background", icon: Palette, color: "amber", id: "image-background" },
  { name: "Image Metadata Inspector", description: "Read dimensions, color information, and selected EXIF tags.", href: "/image-inspector", icon: FileSearch, color: "sky", id: "image-inspect" },
];

export const toolById = Object.fromEntries(tools.filter((tool) => tool.id).map((tool) => [tool.id, tool])) as Record<ToolId, Tool>;

export const advancedImageTools = advancedImageIds.map((id) => ({ ...toolById[id], id }));
export const imageTools = [toolById["image-convert"], toolById["image-compress"], ...advancedImageTools];
export const audioTools = [toolById["audio-extract"], toolById["audio-convert"], toolById["audio-edit"]];

export const navigation = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Video Downloader", href: "/video-downloader", icon: Download, soon: false },
  { label: "Video Converter", href: "/video-converter", icon: Video },
  { label: "Video Compressor", href: "/video-compressor", icon: Minimize2 },
  { label: "Video to GIF", href: "/video-to-gif", icon: Film },
  { label: "Image Tools", href: "/image-tools", icon: Images },
  { label: "Audio Tools", href: "/audio-tools", icon: AudioLines },
  { label: "PDF & Document Tools", href: "/document-tools", icon: FileText },
  { label: "File Utilities", href: "/file-utilities", icon: FileArchive },
  { label: "Batch Processing", href: "/batch-processing", icon: Layers3 },
  { label: "Supported Sources", href: "/supported-sources", icon: Globe2 },
  { label: "Processing History", href: "/history", icon: History },
  { label: "Settings", href: "/settings", icon: Settings2 },
  { label: "Privacy & help", href: "/help", icon: CircleHelp },
];

export const allowedKinds: Record<ToolId, FileKind[]> = {
  "image-convert": ["image"], "image-compress": ["image"],
  "image-resize": ["image"], "image-crop": ["image"], "image-rotate": ["image"], "image-flip": ["image"],
  "image-edit": ["image"], "image-background": ["image"], "image-inspect": ["image"],
  "video-convert": ["video"], "video-compress": ["video"], "video-gif": ["video"], "audio-extract": ["video"], "audio-convert": ["audio"], "audio-edit": ["audio"],
  "pdf-merge": ["pdf"], "pdf-split": ["pdf"], "pdf-to-images": ["pdf"],
  "images-to-pdf": ["image"], "pdf-to-text": ["pdf"], "pdf-inspect": ["pdf"],
  inspect: ["image", "video", "audio"],
};

export const formatsByKind: Record<FileKind, string[]> = {
  image: ["PNG", "JPEG", "JPG", "WebP"],
  video: ["MP4", "WebM", "MOV"],
  audio: ["MP3", "WAV", "AAC", "M4A"],
  pdf: ["PDF"],
};
