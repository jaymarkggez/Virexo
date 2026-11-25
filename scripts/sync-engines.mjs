import { copyFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

async function copyAssets(source, destination, names) {
  await mkdir(destination, { recursive: true });
  for (const name of names ?? await readdir(source)) {
    const input = join(source, name);
    if (!(await stat(input)).isFile()) continue;
    await copyFile(input, join(destination, name));
  }
}

await Promise.all([
  copyAssets("node_modules/@ffmpeg/ffmpeg/dist/esm", "public/engines/ffmpeg/worker",
    ["index.js", "classes.js", "worker.js", "const.js", "errors.js", "types.js", "utils.js"]),
  copyAssets("node_modules/@ffmpeg/core/dist/esm", "public/engines/ffmpeg",
    ["ffmpeg-core.js", "ffmpeg-core.wasm"]),
  copyAssets("node_modules/mediainfo.js/dist/esm-bundle", "public/engines/mediainfo", ["index.js"]),
  copyAssets("node_modules/mediainfo.js/dist", "public/engines/mediainfo", ["MediaInfoModule.wasm"]),
  copyAssets("node_modules/pdfjs-dist/legacy/build", "public/engines/pdfjs", ["pdf.min.mjs", "pdf.worker.min.mjs"]),
  copyAssets("node_modules/pdfjs-dist", "public/engines/pdfjs", ["LICENSE"]),
  ...["cmaps", "iccs", "standard_fonts", "wasm"].map((directory) =>
    copyAssets("node_modules/pdfjs-dist/" + directory, "public/engines/pdfjs/" + directory)),
]);

const noticeSources = [
  ["@ffmpeg/core", undefined, "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html"],
  ["@ffmpeg/ffmpeg", undefined, "https://github.com/ffmpegwasm/ffmpeg.wasm/blob/main/LICENSE"],
  ["mediainfo.js", "LICENSE.txt"],
  ["pdfjs-dist", "LICENSE"],
  ["@cantoo/pdf-lib", "LICENSE.md"],
  ["fflate", "LICENSE"],
  ["exifr", "LICENSE"],
  ["@fontsource-variable/manrope", "LICENSE"],
];
const notices = await Promise.all(noticeSources.map(async ([name, filename, reference]) => {
  const folder = join("node_modules", name);
  const info = JSON.parse(await readFile(join(folder, "package.json"), "utf8"));
  const license = filename ? (await readFile(join(folder, filename), "utf8")).trim() : reference;
  return `${info.name} ${info.version} (${info.license})\n${license}`;
}));
await writeFile("public/engines/notices.txt", ["Virexo processing engines and font notices", ...notices].join("\n\n") + "\n");
