<img width="785" height="331" alt="image" src="https://github.com/user-attachments/assets/f18f438b-81af-4a4f-ad75-ff226510fd1a" />


# Virexo

**Transform anything. Simplify everything.**

Virexo is a browser-based media and file toolbox. Virexo runs without an account and processes media on your device.

## Run locally

Use Node.js 24 LTS and pnpm 11. From the project folder:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [Virexo at localhost:3000](http://localhost:3000). For a production build, run `pnpm build` and then `pnpm start`. Run `pnpm check` to check TypeScript and `pnpm test` for the regression tests. With the production server running, `pnpm smoke` checks routes, headers, and engine files. See the [launch checklist](docs/LAUNCH.md) for deployment settings and browser checks.

## Local tools

| Tool | Input | Output or result |
| --- | --- | --- |
| Image Converter | PNG, JPEG, JPG, WebP | PNG, JPEG, WebP |
| Image Compressor | PNG, JPEG, JPG, WebP | PNG, JPEG, WebP with before-and-after previews and size |
| Advanced Image Tools | PNG, JPEG, JPG, WebP | Resize, crop, rotate, flip, edit, apply a canvas color, or inspect selected metadata |
| Video Converter | MP4, WebM, compatible MOV | H.264/AAC MP4 or VP8/Opus WebM |
| Video Compressor | MP4, WebM, compatible MOV | MP4 or WebM with quality and resolution controls |
| Video to GIF | MP4, WebM, compatible MOV | Animated GIF with clip, resolution, frame rate, palette, and loop controls |
| Audio Extractor | MP4, WebM, compatible MOV with an audio track | MP3, WAV, AAC, M4A |
| Audio Converter | MP3, WAV, AAC, M4A | MP3, WAV, AAC, M4A |
| Audio Editor | MP3, WAV, AAC, M4A | Trimmed audio with volume and fades |
| Media Inspector | Supported image, video, and audio files | File type, size, and available dimensions, duration, frame rate, and codec |
| PDF & Document Tools | PDF, PNG, JPEG, JPG, WebP | Merge or split PDF pages, render pages as images, make a PDF from images, extract selectable text, or inspect document properties |

Select or drop up to 30 files. Media files can be up to 250 MB each and PDFs up to 100 MB each. Files selected on the dashboard carry over to compatible tools. Batch tools queue each file as a separate job, and merge tools combine files in the order you choose. Use the processing queue to cancel, retry, download, or dismiss jobs. The queue holds up to 60 jobs and pauses at 256 MB of retained outputs. Download results you want to keep and clear finished jobs to make room. Compression savings depend on the source and settings. Video compatibility and processing capacity depend on the source codec and available browser memory. The image encoder operates on a single frame and fills transparency with white for JPEG. PNG uses lossless encoding.

Video to GIF accepts clips from 0.1 to 10 seconds. The original-resolution option depends on the source dimensions and the number of frames requested. Compatible files can still convert when the browser’s video player cannot preview their codec.

Open `/image-tools` to browse the image tools. Images must fit within 8,192 pixels per side and 40 megapixels. The background tool fills transparent areas. Metadata inspection reads selected EXIF fields from JPEG and PNG and leaves location and device identifiers out of the results.

Open `/document-tools` for PDF workflows. PDF files and combined document jobs support up to 100 MB of input. Use a page range such as `1, 3-5` to select pages. Multiple page images or individual PDFs download together in a ZIP file. Protected PDFs and XFA-only forms are unsupported. PDF to Text reads selectable text. Scanned pages require OCR.

## Batch processing

Open `/batch-processing` to select files and apply shared image, video, audio, or PDF settings. A batch adds one job for each selected compatible file. Pause between files, resume, cancel, or retry failed jobs. You can save completed files individually or prepare one ZIP when the batch finishes or pauses. ZIPs contain up to 256 MB of completed files. Files and results stay in the current tab. The existing history records each outcome with a Batch label.

## Local storage and processing

- Next.js serves the dashboard and same-origin WebAssembly assets. The browser downloads app and engine assets from the app host. File bytes never go to the app host. The build and development commands copy the pinned engine files from installed dependencies into `public/engines`.
- Canvas and OffscreenCanvas encode images. A Web Worker runs image tasks and probes media with MediaInfo. FFmpeg WebAssembly runs video and audio jobs in its own worker. The queue runs one job at a time and reports encoding progress when media duration and timing are available.
- IndexedDB stores theme preferences and up to 150 finished run records. Processing History supports search, filters, and CSV export of the matching runs. Open a run to download an output still in the current tab or queue a new run with its saved settings. Records saved before settings were introduced can still be browsed and exported. Selected files and generated outputs live in the current tab’s memory. Download results before closing or reloading the tab. You can stop recording new history or remove saved records.

## Video Downloader

Open `/video-downloader` and paste a link to start analysis, or type the link and choose **Analyze URL**. Virexo recognizes YouTube, Facebook, Instagram, TikTok, X, Reddit, Vimeo, Twitch, Dailymotion, Pinterest, LinkedIn, and Wikimedia Commons. Recognition identifies the source. Download availability comes from a verified media response or an official download integration.

- YouTube, Facebook, and Instagram posts offer the platform’s official options for your own uploads. In YouTube Studio, open Content and choose Download from your video’s menu. Public YouTube and Vimeo videos can show official oEmbed previews.
- For eligible Wikimedia Commons video file pages, Virexo uses the official Action API to obtain the original and its license. It verifies the media from Wikimedia’s CDN before enabling a download. The file page has the full attribution and reuse terms.
- Open `/supported-sources` for recognized link types, available capabilities, and the limitations for each source.
- In local Virexo, **Check authorized Vimeo downloads** checks the official Vimeo API using an access token you provide. Virexo clears the token after submission and sends it directly to Vimeo. Only MP4 qualities Vimeo returns as downloadable appear. Your browser handles saving those files.

For an in-app download, paste an authorized direct HTTPS link to an MP4, WebM, MOV, MP3, WAV, M4A, or AAC file. The source must allow browser requests through CORS and return the media directly. The adapter uses a bounded range request to verify the file type. Exposed `Content-Range`, `Content-Disposition`, and `ETag` headers improve size reporting, filenames, and consistency checks. Sources with range support can provide metadata for larger files. Previews are available for compatible files up to 8 MB when the source exposes their size.

The **Original** format preserves the source bytes and uses the verified filename when available. A file already loaded for preview is sent to the browser’s download manager on the first click. Browsers with direct-to-disk saving can stream files up to 2 GB. The buffered fallback supports files up to 64 MB and offers a Save file action if the browser needs a new click. You can cancel an in-app transfer before the file write is committed. A browser handoff and a confirmed file save have separate statuses.

The download queue runs one file transfer at a time. It shows measured progress and transfer speed when available. Downloads and prepared files stay in the current tab through navigation. Reloading empties the active queue. Save or dismiss prepared files to free memory, and use **Clear finished** to remove completed rows. Download outcomes use the existing history preference.

When Virexo verifies readable tracks, the **Download format** menu offers MP4 and WebM video conversion and supported audio formats. A video conversion can use the original resolution or a lower cap if the source dimensions support it. Choose **Prepare** to process the selected format locally and **Download** when it’s ready. The **Compress video** controls use the same processing queue. Use **Send to a Virexo tool** to place a compatible file in the Video Converter, Video Compressor, Audio Extractor, or Media Inspector without an upload. Local processing supports inputs up to 250 MB.

The browser contacts the media host directly without cookies or a referrer. Platform link checks are local. Analysis can request public metadata or a thumbnail from the provider’s official endpoint and approved image host. Preview requests omit tracking parameters and Vimeo privacy hashes. The direct-file adapter rejects redirects, raw IP addresses, local hostnames, unsupported content, and non-HTTPS URLs. The app has no server fetching or proxy endpoint. Where supported, the browser also rejects hostnames that resolve to non-public addresses. Entered URLs stay in memory for the current page. Original downloads and local conversions can record filenames, sizes, and outcomes under the existing history setting. Platform pages open in the provider’s own interface. Authenticated sessions and DRM-protected conversion are outside the direct-file adapter’s scope.


