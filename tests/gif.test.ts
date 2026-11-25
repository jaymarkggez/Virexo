import assert from "node:assert/strict";
import { test } from "node:test";
import { canUseOriginalGifSize, gifArguments, gifSettingsKey, validateGifSettings, type GifSettings } from "../src/lib/gif.ts";

const settings: GifSettings = { start: 1.25, duration: 2, resolution: "320", frameRate: 15, quality: "balanced", loop: true };
const size = { width: 1280, height: 720 };

test("validates the clip against the source and local GIF processing limits", () => {
  assert.equal(validateGifSettings(settings, 3.25, size), undefined);
  assert.match(validateGifSettings({ ...settings, duration: 11 }, 20, size)!, /0\.1 to 10/);
  assert.match(validateGifSettings({ ...settings, start: NaN }, 20, size)!, /start time/);
  assert.match(validateGifSettings(settings, 3, size)!, /past the end/);
  assert.equal(canUseOriginalGifSize(size), true);
  assert.equal(canUseOriginalGifSize({ width: 1920, height: 1080 }), false);
  assert.match(validateGifSettings({ ...settings, resolution: "original", duration: 7 }, 12, size)!, /shorten the clip/);
});

test("shares trim settings between both passes and uses the selected palette, size, fps, and loop", () => {
  const input = ["-protocol_whitelist", "file", "-f", "mov", "-i", "input.mp4"];
  const args = gifArguments(input, settings, "palette.png");
  assert.deepEqual(args.palette.slice(0, 10), ["-ss", "1.250", "-t", "2.000", ...input]);
  assert.deepEqual(args.encode.slice(0, 10), args.palette.slice(0, 10));
  assert.ok(args.palette.some((argument) => argument.includes("fps=15") && argument.includes("max_colors=128")));
  assert.ok(args.encode.some((argument) => argument.includes("min(ih,320)") && argument.includes("paletteuse")));
  assert.equal(args.encode[args.encode.indexOf("-frames:v") + 1], "30");
  assert.equal(args.encode[args.encode.indexOf("-loop") + 1], "0");
  const playOnce = gifArguments(input, { ...settings, loop: false }, "palette.png").encode;
  assert.equal(playOnce[playOnce.indexOf("-loop") + 1], "-1");
  assert.notEqual(gifSettingsKey(settings), gifSettingsKey({ ...settings, loop: false }));
});

