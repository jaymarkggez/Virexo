# Virexo launch checklist

## Verify the release build

Use Node.js 24 LTS and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm audit --prod
pnpm build
pnpm start --hostname 127.0.0.1 --port 3000
```

Run `pnpm smoke` in another terminal. It checks every published app route, the 404 page, preview image, indexing metadata, response headers, and representative processing assets. Browser workflows need a separate check because conversion and storage run on the device.

| Area | Browser check |
| --- | --- |
| Images | Convert a transparent PNG, resize or crop it, and open the downloaded file. |
| Video and audio | Convert an MP4, make a short GIF, trim a WAV, and play the results. |
| PDFs | Merge or split a sample, export pages as images, and open the PDF and ZIP downloads. |
| Batches | Run several files, pause between files, resume, and verify the ZIP contents. |
| History | Filter saved runs, export CSV, reload, and reuse a saved run with a compatible file. |
| Link downloads | Try an authorized HTTPS media file and a platform link with limited availability. Verify the actual download or platform action shown. |
| Layout and keyboard | Check a narrow mobile view and a desktop view in both themes. Open and close search and navigation with the keyboard. |

## Configure the public host

- Set `VIREXO_SITE_URL` at build time to the final HTTPS origin. Virexo uses it in canonical URLs, social cards, and the sitemap. Preview builds leave the origin unset and request that search engines avoid indexing them.
- Deploy the production build with the generated `public/engines` assets. The browser loads JavaScript workers and WebAssembly from the app’s own origin. Serve them with their JavaScript or WebAssembly media types and preserve the response headers.
- Keep the prior build available for rollback. Run the smoke check against the deployed origin before announcing the release. Pass that origin twice so the check also verifies the public metadata. [Next.js self-hosting guide](https://nextjs.org/docs/app/guides/self-hosting)

```sh
pnpm smoke https://virexo.example https://virexo.example
```

The example domain is a placeholder. Use the origin selected for the release.

## Prepare the third-party source distribution

The build generates `/engines/notices.txt` and links to it from **Privacy & help**. The pinned browser bundle includes `@ffmpeg/core@0.12.10`, marked GPL-2.0-or-later. Before public distribution, verify the corresponding source for the exact core binary and linked components, including the build scripts and license texts. Make that source available alongside the binary and set `VIREXO_FFMPEG_SOURCE_URL` to the verified download location. The build accepts an HTTPS URL or a path on the same host. [FFmpeg.wasm release](https://github.com/ffmpegwasm/ffmpeg.wasm/releases/tag/v12.15) · [GNU GPL v2 FAQ](https://www.gnu.org/licenses/old-licenses/gpl-2.0-faq.html)

Check hosting settings and any services you add against the app’s privacy copy. The current app bundles its fonts and processing engines locally. Link analysis still makes browser requests to supported sources.

